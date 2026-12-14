'use strict';
const { E } = require('../../../packages/kit');
const O = require('../domain/order');
const permissions = require('../domain/role-permissions');
const { DescuentoStrategy, PropinaStrategy } = require('../domain/pricing-strategies');
const { createComprobanteFactory } = require('../domain/comprobante-factory');
const { PaymentState } = require('../domain/states');
const { CashShift, Payment } = require('../domain/cash-aggregates');

class CashierService {
  constructor({ catalog, orders, cash, orderService, events, clock = () => new Date() }) { Object.assign(this, { catalog, orders, cash, orderService, events, clock }); }
  now() { return this.clock().toISOString(); }

  async queue(t, branchId) {
    const rows = await this.orders.list(t, { statuses: ['POR_COBRAR'], branchId });
    return Promise.all(rows.map((o) => this.orderService.view(t, o.id, branchId)));
  }

  async pay(user, ent, orderId, { payments, customerName, discount, tip, comprobanteKind, idempotencyKey, requestId }) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const at = this.now();
    if (idempotencyKey) {
      const repeated = await this.orders.idempotency(t, 'payment', idempotencyKey);
      if (repeated) {
        if (repeated.order?.id && !(await this.orders.order(t, repeated.order.id, branchId))) throw E.conflict('La clave idempotente pertenece a otro ámbito de sucursal.');
        return repeated;
      }
    }
    await this.orders.db.tx(async () => {
      const order = await this.orders.order(t, Number(orderId), branchId);
      if (!order) throw E.notFound('No se encontró ese pedido.');
      if (order.status !== 'POR_COBRAR') throw E.conflict('Solo se cobran cuentas que el mesero ya solicitó (estado "Por cobrar").');
      const subtotalCents = O.cents(order.total);
      if (discount && discount.type && discount.type !== 'NINGUNO' && !permissions.can(user.role, 'APPLY_DISCOUNT')) throw E.forbidden('Solo Administración o Gerencia puede aplicar descuentos.');
      const discountCents = new DescuentoStrategy().calcular(subtotalCents, discount);
      const tipCents = new PropinaStrategy().calcular(subtotalCents, tip);
      const payableCents = Math.max(0, subtotalCents - discountCents + tipCents);
      const pricingBreakdown = { subtotal: O.fromCents(subtotalCents), discount: O.fromCents(discountCents), tip: O.fromCents(tipCents), total: O.fromCents(payableCents) };
      let shift = null;
      if (user.role === 'CAJERO') {
        shift = await this.cash.openShift(t, user.sub, branchId);
        CashShift.assertCanCollect(shift);
      }
      const methods = await this.catalog.paymentMethods(t);
      const paidSoFar = (await this.orders.payments(t, order.id, branchId)).reduce((s, p) => s + O.cents(p.amount), 0);
      const plan = O.planPayments(payableCents - paidSoFar, payments, methods);
      await this.orders.updateOrder(t, order.id, { pricing_breakdown: pricingBreakdown }, at, branchId);
      for (const l of plan.lines) {
        await this.orders.insertPayment(t, { order_id: order.id, method_code: l.method.code, method_name: l.method.name, amount: O.fromCents(l.amount), tendered: l.tendered == null ? null : O.fromCents(l.tendered), change_given: l.change == null ? null : O.fromCents(l.change), reference: l.reference, cashier_id: String(user.sub), cashier_name: user.name, shift_id: shift?.id }, at);
      }
      if (plan.closes) {
        const paymentState = new PaymentState(order.payment_status || 'PENDIENTE').afterPayment(0, payableCents);
        await this.orders.updateOrder(t, order.id, { status: 'PAGADO', payment_status: paymentState.value, closed_at: at }, at, branchId);
        await this.orderService.syncTable(t, order.table_id, branchId);
        const total = order.total;
        const number = await this.orders.nextCounter(t, 'receipt');
        const factory = createComprobanteFactory(comprobanteKind);
        const subtotalCentsReceipt = Math.round(payableCents / (1 + (ent.config.taxRate || 0)));
        const subtotal = O.fromCents(subtotalCentsReceipt);
        const tax = O.fromCents(payableCents - subtotalCentsReceipt);
        const comprobante = factory.crearComprobante(order, { number, subtotal, tax, total: O.fromCents(payableCents), customerName: customerName || order.customer_name });
        await this.orders.insertReceipt(t, { order_id: order.id, series: comprobante.serie, number, subtotal: comprobante.subtotal, tax: comprobante.tax, total: comprobante.total, customer_name: comprobante.customer, at });
        this.events.publish('order.paid', { tenantId: t, branchId, actor: user.name, data: { orderId: order.id, code: order.code, total, methods: plan.lines.map((l) => l.method.name) } });
      } else {
        const paymentState = new PaymentState(order.payment_status || 'PENDIENTE').afterPayment(payableCents - paidSoFar - plan.lines.reduce((s, l) => s + l.amount, 0), plan.lines.reduce((s, l) => s + l.amount, 0));
        await this.orders.updateOrder(t, order.id, { payment_status: paymentState.value }, at, branchId);
        this.events.publish('order.partial_payment', { tenantId: t, branchId, actor: user.name, data: { orderId: order.id, code: order.code } });
      }
    });
    const response = { order: await this.orderService.view(t, Number(orderId), branchId), receipt: await this.receipt(user, ent, Number(orderId), { optional: true }) };
    if (idempotencyKey) await this.orders.saveIdempotency(t, 'payment', idempotencyKey, response, at);
    return response;
  }

  async refund(user, paymentId, { reason, amount, reference, requestId }) {
    Payment.authorizeRefund(user, reason);
    const t = user.tenantId;
    const branchId = user.branchId ?? null;
    const row = await this.orders.payment(t, paymentId, branchId);
    if (!row) throw E.notFound('No se encontró el pago.');
    const payment = Payment.fromRow(row);
    const { record, remaining } = payment.refund({ reason, amount, reference }, { alreadyRefunded: await this.orders.refundedTotal(t, paymentId, branchId) });
    await this.orders.db.tx(async () => {
      await this.orders.refund(t, { ...record, cashier_id: String(user.sub), cashier_name: user.name }, this.now());
    });
    payment.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: t, actor: user.name, data: { ...e.data, requestId } }));
    return { refunded: record.amount, paymentId, remaining, reason };
  }

  async receipt(user, ent, orderId, { optional = false } = {}) {
    const t = user.tenantId;
    const r = await this.orders.receipt(t, orderId, user.branchId);
    if (!r) { if (optional) return null; throw E.notFound('Esta cuenta aún no tiene comprobante.'); }
    const order = await this.orderService.view(t, orderId, user.branchId);
    return { business: { name: ent.config.displayName, currencySymbol: ent.config.currencySymbol, taxRate: ent.config.taxRate }, number: `${r.series}-${String(r.number).padStart(6, '0')}`, issuedAt: r.issued_at, customer: r.customer_name, subtotal: r.subtotal, tax: r.tax, total: r.total, order };
  }
  async receipts(t, branchId) { return (await this.orders.list(t, { statuses: ['PAGADO'], limit: 60, branchId })).map((o) => ({ id: o.id, code: o.code, type: o.type, table: o.table_number, total: o.total, closedAt: o.closed_at })); }

  // ---- Turnos de caja (los abre y cierra Administración, como en Luxury) ----
  async #shiftView(t, s, branchId) { return CashShift.fromRow(s).summary(await this.cash.shiftPayments(t, s.id, branchId)); }
  async shifts(t, branchId) { return Promise.all((await this.cash.shifts(t, 60, branchId)).map((s) => this.#shiftView(t, s, branchId))); }
  async myShift(user) { const branchId = user.branchId ?? null; const s = await this.cash.openShift(user.tenantId, user.sub, branchId); return s ? this.#shiftView(user.tenantId, s, branchId) : null; }
  async openShift(user, { cashierId, cashierName, openingAmount }) {
    const t = user.tenantId; const branchId = user.branchId ?? null;
    const shift = CashShift.open({ cashierId, cashierName, openedBy: user.name, openingAmount, branchId, at: this.now() }, { alreadyOpen: !!(await this.cash.openShift(t, cashierId, branchId)) });
    const id = await this.cash.insertShift(t, shift.toRow());
    shift.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: t, actor: user.name, data: e.data }));
    return this.#shiftView(t, await this.cash.shift(t, id, branchId), branchId);
  }
  async closeShift(user, shiftId, { closingAmount }) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const row = await this.cash.shift(t, shiftId, branchId);
    if (!row) throw E.notFound('No se encontró ese turno.');
    const shift = CashShift.fromRow(row);
    const closing = shift.close({ closingAmount, at: this.now() }, await this.cash.shiftPayments(t, row.id, branchId));
    await this.cash.closeShift(t, row.id, closing, branchId);
    shift.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: t, actor: user.name, data: e.data }));
    return this.#shiftView(t, await this.cash.shift(t, row.id, branchId), branchId);
  }
}
module.exports = { CashierService };
