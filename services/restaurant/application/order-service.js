'use strict';
const { E } = require('../../../packages/kit');
const O = require('../domain/order');
const { Order } = require('../domain/order-aggregate');

class OrderService {
  constructor({ catalog, orders, events, transaction, clock = () => new Date() }) { Object.assign(this, { catalog, orders, events, transaction, clock }); }
  now() { return this.clock().toISOString(); }

  async view(t, orderId, branchId) {
    const o = await this.orders.withTableNumber(t, orderId, branchId);
    if (!o) throw E.notFound('No se encontró ese pedido.');
    const [lines, payments] = await Promise.all([this.orders.lines(t, orderId, branchId), this.orders.payments(t, orderId, branchId)]);
    return this.#build(o, lines, payments);
  }
  #build(o, lines, payments) {
    const paid = payments.reduce((s, p) => s + O.cents(p.amount), 0);
    let pricingBreakdown = null;
    try { pricingBreakdown = typeof o.pricing_breakdown === 'string' ? JSON.parse(o.pricing_breakdown) : o.pricing_breakdown || null; } catch {}
    const payableCents = O.cents(pricingBreakdown?.total ?? o.total);
    return {
      id: o.id, code: o.code, type: o.type, status: o.status, table: o.table_id ? { id: o.table_id, number: o.table_number } : null,
      waiter: { id: o.waiter_id, name: o.waiter_name }, customer: { name: o.customer_name, phone: o.customer_phone, address: null },
      notes: o.notes, total: o.total, paid: O.fromCents(paid), remaining: O.fromCents(Math.max(0, payableCents - paid)), billRequested: !!o.bill_requested, version: o.version || 1,
      paymentStatus: o.payment_status || 'PENDIENTE',
      pricingBreakdown,
      cancelReason: o.cancel_reason, createdAt: o.created_at, updatedAt: o.updated_at, closedAt: o.closed_at,
      lines: lines.map((l) => ({ id: l.id, dishId: l.dish_id, name: l.name, qty: l.qty, unitPrice: l.unit_price, notes: l.notes, station: l.station, status: l.status })),
      payments: payments.map((p) => ({ id: p.id, method: p.method_name, code: p.method_code, amount: p.amount, tendered: p.tendered, change: p.change_given, reference: p.reference, cashier: p.cashier_name, at: p.created_at })),
    };
  }
  #assertOwn(user, o) { if (user.role === 'MESERO' && o.waiter_id !== String(user.sub)) throw E.forbidden('Ese pedido es de otro mesero.'); }

  async syncTable(t, tableId, branchId, catalog = this.catalog, orders = this.orders) {
    if (!tableId) return;
    const open = await orders.openOrderForTable(t, tableId, branchId);
    const status = !open ? 'DISPONIBLE' : open.status === 'POR_COBRAR' ? 'POR_COBRAR' : 'OCUPADA';
    await catalog.updateTable(t, tableId, { status }, branchId);
  }
  // ---- Piso: mesas con su cuenta actual ----
  async floor(t, branchId) {
    const [tables, open] = await Promise.all([this.catalog.tables(t, branchId), this.orders.openOrdersByTable(t, branchId)]);
    return tables.map((x) => { const o = open.find((y) => y.table_id === x.id); return { id: x.id, number: x.number, capacity: x.capacity, floor: x.floor, status: x.status, order: o ? { id: o.id, code: o.code, total: Number(o.total), waiter: o.waiter_name, status: o.status, since: o.created_at } : null }; });
  }

  // ---- Crear pedido o sumar consumos a la cuenta abierta de la mesa ----
  async create(user, ent, input) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const at = this.now();
    if (input.idempotencyKey) {
      const repeated = await this.orders.idempotency(t, 'order.create', input.idempotencyKey);
      if (repeated) {
        if (repeated.id && !(await this.orders.order(t, repeated.id, branchId))) throw E.conflict('La clave idempotente pertenece a otro ámbito de sucursal.');
        return repeated;
      }
    }
    if (input.type === 'PARA_LLEVAR' && !(ent.features.includes('takeaway') && ent.config.modules?.takeaway !== false)) throw E.forbidden('Los pedidos para llevar no están activos en tu restaurante.');
    if (input.type === 'MESA' && !input.tableId) throw E.badRequest('Elige una mesa.');
    if (input.type !== 'MESA' && !input.customer?.name) throw E.badRequest('Indica el nombre del cliente.');

    const dishes = await this.catalog.dishesByIds(t, [...new Set(input.lines.map((l) => l.dishId))]);
    const lineRows = input.lines.map((l) => {
      const d = dishes.find((x) => x.id === l.dishId);
      if (!d || !d.active) throw E.badRequest('Hay un platillo que ya no está disponible en la carta.');
      return { dish_id: d.id, name: d.name, unit_price: d.price, qty: l.qty, notes: l.notes, station: d.station, status: d.station === 'DIRECTO' ? O.LINE.LISTO : O.LINE.PENDIENTE };
    });
    let table = null;
    if (input.type === 'MESA') { table = await this.catalog.table(t, input.tableId, branchId); if (!table || !table.active) throw E.notFound('Esa mesa no existe.'); }

    let domainEvents = [];
    let eventBranchId = branchId;
    const orderId = await this.orders.db.tx(async () => {
      let order = table ? await this.orders.openOrderForTable(t, table.id, branchId) : null;
      const existingOrder = !!order;
      let aggregate;
      if (order) {
        this.#assertOwn(user, order);
        if (input.expectedVersion != null && Number(input.expectedVersion) !== Number(order.version || 1)) {
          throw E.conflict('La versión del pedido cambió. Recarga el pedido actualizado.');
        }
        aggregate = Order.fromRows(order, await this.orders.lines(t, order.id, branchId));
      } else {
        const code = await this.orders.nextCounter(t, 'order');
        const orderBranchId = branchId ?? table?.branch_id ?? null;
        const newOrder = { code, type: input.type, table_id: table?.id, branch_id: orderBranchId, status: 'PENDIENTE', waiter_id: String(user.sub), waiter_name: user.name, customer_name: input.customer?.name, customer_phone: input.customer?.phone, notes: input.notes, total: 0, at };
        const id = await this.orders.insertOrder(t, newOrder);
        order = { id };
        eventBranchId = orderBranchId;
        aggregate = Order.create({ ...newOrder, id, bill_requested: false, payment_status: 'PENDIENTE', version: 1 });
      }
      for (const line of aggregate.addLines(lineRows)) await this.orders.insertLine(t, line, at);
      const { order: orderRow } = aggregate.toRows();
      await this.orders.updateOrder(t, aggregate.id, { status: orderRow.status, total: orderRow.total }, at, branchId);
      await this.syncTable(t, orderRow.table_id, branchId);
      if (existingOrder) await this.orders.incrementOrderVersion(t, aggregate.id);
      domainEvents = aggregate.pullEvents();
      return aggregate.id;
    });
    for (const event of domainEvents) {
      this.events.publish(event.type, { tenantId: t, branchId: eventBranchId, actor: user.name, data: event.data });
    }
    const view = await this.view(t, orderId, branchId);
    if (input.idempotencyKey) await this.orders.saveIdempotency(t, 'order.create', input.idempotencyKey, view, at);
    return view;
  }

  async get(user, id) { const v = await this.view(user.tenantId, Number(id), user.branchId); if (user.role === 'MESERO' && v.waiter.id !== String(user.sub)) throw E.forbidden('Ese pedido es de otro mesero.'); return v; }

  async list(user, { scope, status }) {
    const t = user.tenantId;
    const waiterId = user.role === 'MESERO' ? String(user.sub) : undefined;
    const statuses = status ? status.split(',') : scope === 'open' ? O.OPEN_STATUSES : undefined;
    const rows = await this.orders.list(t, { statuses, waiterId, branchId: user.branchId, since: scope === 'today' ? new Date(Date.now() - 24 * 3600_000).toISOString() : undefined });
    return rows.map((o) => ({ id: o.id, code: o.code, type: o.type, status: o.status, table: o.table_number, waiter: o.waiter_name, customer: o.customer_name, total: o.total, createdAt: o.created_at }));
  }

  // ---- Cocina ----
  async board(t, branchId) {
    const rows = await this.orders.kitchenLines(t, ['PENDIENTE', 'EN_PREPARACION', 'LISTO'], { branchId });
    const card = (l) => ({ lineId: l.id, orderId: l.order_id, orderCode: l.order_code, name: l.name, qty: l.qty, notes: l.notes, orderNotes: l.order_notes, type: l.order_type, table: l.table_number, waiter: l.waiter_name, status: l.status, since: l.created_at });
    return { pending: rows.filter((l) => l.status === 'PENDIENTE').map(card), preparing: rows.filter((l) => l.status === 'EN_PREPARACION').map(card), ready: rows.filter((l) => l.status === 'LISTO').map(card) };
  }
  // Campana del mesero: todo lo LISTO (cocina y bebidas/postres) pendiente de entregar.
  async ready(user) {
    const rows = await this.orders.readyLines(user.tenantId, { waiterId: user.role === 'MESERO' ? String(user.sub) : undefined, branchId: user.branchId });
    return rows.map((l) => ({ lineId: l.id, orderId: l.order_id, orderCode: l.order_code, name: l.name, qty: l.qty, table: l.table_number, type: l.order_type, readySince: l.updated_at }));
  }

  async advanceLine(user, lineId) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const at = this.now();
    if (!this.transaction) throw new Error('OrderService requiere una transacción con repositorios para avanzar una línea.');
    const line = await this.orders.line(t, Number(lineId), branchId);
    if (!line) throw E.notFound('No se encontró ese producto.');
    let domainEvents = [];
    await this.transaction(async ({ orders, catalog, inventoryOutbox }) => {
      const order = await orders.order(t, line.order_id, branchId);
      const aggregate = Order.fromRows(order, await orders.lines(t, order.id, branchId));
      aggregate.advanceLine(line.id, user);
      const rows = aggregate.toRows();
      const advancedLine = rows.lines.find((candidate) => String(candidate.id) === String(line.id));
      await orders.updateLine(t, line.id, { status: advancedLine.status }, at, branchId);
      await orders.updateOrder(t, order.id, { status: rows.order.status, total: rows.order.total }, at, branchId);
      await this.syncTable(t, order.table_id, branchId, catalog, orders);
      domainEvents = aggregate.pullEvents();
      for (const event of domainEvents) {
        if (event.type !== 'order.line_advanced' || event.data.to !== 'EN_PREPARACION') continue;
        await inventoryOutbox.enqueue(t, {
          branchId: order.branch_id ?? branchId,
          eventKey: `${order.id}:${event.data.lineId}`,
          eventType: event.type,
          payload: { actor: user.name, data: event.data },
          at,
        });
      }
    });
    for (const event of domainEvents) {
      this.events.publish(event.type, { tenantId: t, branchId, actor: user.name, data: event.data });
    }
    return this.view(t, line.order_id, branchId);
  }

  async cancelLine(user, lineId, reason) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const at = this.now();
    const line = await this.orders.line(t, Number(lineId), branchId);
    if (!line) throw E.notFound('No se encontró ese producto.');
    let domainEvents = [];
    await this.orders.db.tx(async () => {
      const order = await this.orders.order(t, line.order_id, branchId);
      const aggregate = Order.fromRows(order, await this.orders.lines(t, order.id, branchId));
      aggregate.cancelLine(line.id, user, reason, at);
      const rows = aggregate.toRows();
      const cancelled = rows.lines.find((candidate) => String(candidate.id) === String(line.id));
      await this.orders.updateLine(t, line.id, { status: cancelled.status, notes: cancelled.notes }, at, branchId);
      const changes = { status: rows.order.status, total: rows.order.total };
      if (rows.order.status === 'CANCELADO') {
        changes.cancel_reason = rows.order.cancel_reason;
        changes.closed_at = rows.order.closed_at;
      }
      await this.orders.updateOrder(t, order.id, changes, at, branchId);
      await this.syncTable(t, order.table_id, branchId);
      domainEvents = aggregate.pullEvents();
    });
    for (const event of domainEvents) {
      this.events.publish(event.type, { tenantId: t, branchId, actor: user.name, data: event.data });
    }
    return this.view(t, line.order_id, branchId);
  }

  async cancelOrder(user, orderId, reason) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const at = this.now();
    await this.orders.db.tx(async () => {
      const order = await this.orders.order(t, Number(orderId), branchId);
      if (!order) throw E.notFound('No se encontró ese pedido.');
      this.#assertOwn(user, order);
      if (['PAGADO', 'CANCELADO'].includes(order.status)) throw E.conflict('Ese pedido ya está cerrado.');
      if ((await this.orders.payments(t, order.id, branchId)).length) throw E.conflict('El pedido ya tiene pagos registrados.');
      const lines = (await this.orders.lines(t, order.id, branchId)).filter((l) => l.status !== 'CANCELADO');
      if (lines.some((l) => l.status === 'ENTREGADO')) throw E.conflict('Ya hay productos entregados en la mesa. Cobra la cuenta o anula solo los pendientes.');
      const cancellationOrder = { ...order, status: 'PENDIENTE', bill_requested: false };
      const cancelledLines = lines.map((l) => ({ ...l, status: createLineState(l.status).cancel(user, cancellationOrder, l).value }));
      for (const l of cancelledLines) await this.orders.updateLine(t, l.id, { status: l.status }, at, branchId);
      await this.orders.updateOrder(t, order.id, { status: 'CANCELADO', cancel_reason: reason, closed_at: at, total: 0, bill_requested: false }, at, branchId);
      await this.syncTable(t, order.table_id, branchId);
      this.events.publish('order.cancelled', { tenantId: t, branchId, actor: user.name, data: { orderId: order.id, code: order.code, reason } });
    });
    return this.view(t, Number(orderId), branchId);
  }

  async requestBill(user, orderId) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const at = this.now();
    let domainEvents = [];
    await this.orders.db.tx(async () => {
      const order = await this.orders.order(t, Number(orderId), branchId);
      if (!order) throw E.notFound('No se encontró ese pedido.');
      this.#assertOwn(user, order);
      const aggregate = Order.fromRows(order, await this.orders.lines(t, order.id, branchId));
      aggregate.requestBill();
      const { order: orderRow } = aggregate.toRows();
      await this.orders.updateOrder(t, order.id, { bill_requested: true, status: orderRow.status }, at, branchId);
      await this.syncTable(t, order.table_id, branchId);
      domainEvents = aggregate.pullEvents();
    });
    for (const event of domainEvents) {
      this.events.publish(event.type, { tenantId: t, branchId, actor: user.name, data: event.data });
    }
    return this.view(t, Number(orderId), branchId);
  }
}
module.exports = { OrderService };
