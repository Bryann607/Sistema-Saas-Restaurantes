'use strict';
const { E } = require('../../../packages/kit');
const O = require('./order');

// Patrón DDD Aggregate (Caja): CashShift es la raíz del turno de caja. Protege que una persona no tenga
// dos turnos abiertos, que un turno cerrado no vuelva a cerrarse, y calcula el efectivo esperado
// y las diferencias a partir de los pagos cobrados en el turno.
class CashShift {
  #row;
  #pendingEvents = [];

  constructor(row) { this.#row = { ...row }; }

  static open({ cashierId, cashierName, openedBy, openingAmount, branchId, at }, { alreadyOpen }) {
    if (alreadyOpen) throw E.conflict('Esa persona ya tiene un turno abierto.');
    const shift = new CashShift({ branch_id: branchId, cashier_id: cashierId, cashier_name: cashierName, opened_by: openedBy, opening_amount: openingAmount, status: 'ABIERTO', at });
    shift.#pendingEvents.push({ type: 'shift.opened', data: { cashier: cashierName, openingAmount } });
    return shift;
  }

  static fromRow(row) { return new CashShift(row); }

  // Un cajero solo puede cobrar con un turno abierto a su nombre.
  static assertCanCollect(openShift) {
    if (!openShift) throw E.conflict('Tu turno de caja no está abierto. Pide a Administración que lo abra.');
  }

  get id() { return this.#row.id; }
  get isOpen() { return this.#row.status === 'ABIERTO'; }

  expectedCash(payments) {
    if (this.#row.status === 'CERRADO') return this.#row.expected_cash;
    const cashIn = payments.filter((p) => p.method_code === 'EFECTIVO').reduce((x, p) => x + O.cents(p.amount), 0);
    return O.fromCents(O.cents(this.#row.opening_amount) + cashIn);
  }

  // Cierra el turno; devuelve los datos a persistir.
  close({ closingAmount, at }, payments) {
    if (!this.isOpen) throw E.conflict('Ese turno ya está cerrado.');
    const expected = this.expectedCash(payments);
    this.#row.status = 'CERRADO';
    this.#row.closing_amount = closingAmount;
    this.#row.expected_cash = expected;
    this.#pendingEvents.push({ type: 'shift.closed', data: { cashier: this.#row.cashier_name, difference: O.fromCents(O.cents(closingAmount) - O.cents(expected)) } });
    return { at, closing_amount: closingAmount, expected_cash: expected };
  }

  summary(payments) {
    const s = this.#row;
    const byMethod = {};
    for (const p of payments) byMethod[p.method_name] = O.fromCents(O.cents(byMethod[p.method_name] || 0) + O.cents(p.amount));
    const expected = this.expectedCash(payments);
    return {
      id: s.id, cashierId: s.cashier_id, cashierName: s.cashier_name, openedAt: s.opened_at, closedAt: s.closed_at,
      openingAmount: s.opening_amount, closingAmount: s.closing_amount, expectedCash: expected,
      difference: s.closing_amount == null ? null : O.fromCents(O.cents(s.closing_amount) - O.cents(expected)),
      status: s.status, byMethod, totalCollected: O.fromCents(payments.reduce((x, p) => x + O.cents(p.amount), 0)),
    };
  }

  toRow() { return { ...this.#row }; }
  pullEvents() { const e = this.#pendingEvents; this.#pendingEvents = []; return e; }
}

// Patrón DDD Aggregate (Caja): Payment protege el saldo reembolsable. Un extorno nunca puede superar
// lo cobrado menos lo ya devuelto y solo lo autoriza Administración, con motivo.
class Payment {
  #row;
  #pendingEvents = [];

  constructor(row) { this.#row = { ...row }; }

  static fromRow(row) { return new Payment(row); }

  static authorizeRefund(user, reason) {
    if (user.role !== 'ADMINISTRADOR') throw E.forbidden('Solo Administración puede efectuar extornos.');
    if (!reason || reason.length < 4) throw E.badRequest('Indica el motivo del extorno.');
  }

  get id() { return this.#row.id; }
  get orderId() { return this.#row.order_id; }

  refundableCents(alreadyRefunded) { return O.cents(this.#row.amount) - O.cents(alreadyRefunded); }

  refund({ reason, amount, reference }, { alreadyRefunded }) {
    const cents = amount == null ? O.cents(this.#row.amount) : O.cents(amount);
    const refundable = this.refundableCents(alreadyRefunded);
    if (cents <= 0 || cents > refundable) throw E.badRequest('El extorno excede el saldo reembolsable del pago.');
    const record = { order_id: this.#row.order_id, payment_id: this.#row.id, amount: O.fromCents(cents), reason, reference: reference || null };
    this.#pendingEvents.push({ type: 'payment.refunded', data: { paymentId: this.#row.id, orderId: this.#row.order_id, amount: O.fromCents(cents), reason, reference } });
    return { record, remaining: O.fromCents(refundable - cents) };
  }

  pullEvents() { const e = this.#pendingEvents; this.#pendingEvents = []; return e; }
}

module.exports = { CashShift, Payment };
