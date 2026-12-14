'use strict';
const { E } = require('../../../packages/kit');
const {
  LINE,
  assertCanRequestBill,
  deriveStatus,
  totalOf,
} = require('./order');
const { createLineState } = require('./states');

class OrderLine {
  #row;

  constructor(row) { this.#row = { ...row }; }

  get id() { return this.#row.id; }

  toRow() { return { ...this.#row }; }

  advance(user, order) {
    this.#row.status = createLineState(this.#row.status).advance(user, order, this.#row).value;
    return this.toRow();
  }

  cancel(user, order, reason) {
    this.#row.status = createLineState(this.#row.status).cancel(user, order, this.#row).value;
    this.#row.notes = `${this.#row.notes ? `${this.#row.notes} · ` : ''}Anulado: ${reason}`;
    return this.toRow();
  }
}

// Patrón DDD Aggregate (RF02): Order protege las invariantes y el ciclo de vida de sus líneas.
class Order {
  #row;
  #lines;
  #pendingEvents = [];

  constructor(orderRow, lineRows = []) {
    this.#row = { ...orderRow };
    this.#lines = lineRows.map((row) => new OrderLine(row));
  }

  static create(orderRow, lineRows = []) {
    const order = new Order(orderRow, lineRows);
    order.#raise('order.created', { orderId: order.#row.id, code: order.#row.code, type: order.#row.type });
    return order;
  }

  static fromRows(orderRow, lineRows = []) {
    return new Order(orderRow, lineRows);
  }

  get id() { return this.#row.id; }
  get status() { return deriveStatus(this.#row, this.#lines.map((line) => line.toRow())); }
  get total() { return totalOf(this.#lines.map((line) => line.toRow())); }

  #orderState() {
    return { ...this.#row, status: this.status };
  }

  #line(lineId) {
    const line = this.#lines.find((candidate) => String(candidate.id) === String(lineId));
    if (!line) throw E.notFound('No se encontró ese producto.');
    return line;
  }

  #assertCanAddLines() {
    if (this.#row.bill_requested || this.#row.status === 'POR_COBRAR') {
      throw E.conflict('La cuenta de esta mesa ya fue solicitada: no se pueden agregar más consumos.');
    }
    if (['PAGADO', 'CANCELADO'].includes(this.#row.status)) throw E.conflict('La cuenta ya está cerrada.');
  }

  #assertCanAdvance() {
    if (['CANCELADO', 'PAGADO'].includes(this.#row.status) || this.#row.bill_requested) {
      throw E.conflict('La comanda ya está cerrada o en cobro.');
    }
  }

  #raise(type, data) {
    this.#pendingEvents.push({ type, data });
  }

  addLines(rows) {
    this.#assertCanAddLines();
    const added = rows.map((row) => new OrderLine({ ...row, order_id: this.#row.id }));
    this.#lines.push(...added);
    return added.map((line) => line.toRow());
  }

  advanceLine(lineId, user) {
    this.#assertCanAdvance();
    const line = this.#line(lineId);
    const advanced = line.advance(user, this.#orderState());
    this.#raise('order.line_advanced', {
      orderId: this.#row.id,
      lineId: advanced.id,
      dishId: advanced.dish_id,
      qty: advanced.qty,
      line: advanced.name,
      to: advanced.status,
    });
    return advanced;
  }

  cancelLine(lineId, user, reason, at) {
    const line = this.#line(lineId);
    const cancelled = line.cancel(user, this.#orderState(), reason);
    const status = this.status;
    if (status === 'CANCELADO') {
      this.#row.cancel_reason = reason;
      this.#row.closed_at = at;
    }
    this.#raise('order.line_cancelled', {
      orderId: this.#row.id,
      line: cancelled.name,
      reason,
    });
    return cancelled;
  }

  requestBill() {
    assertCanRequestBill(this.#orderState(), this.#lines.map((line) => line.toRow()));
    this.#row.bill_requested = true;
    this.#raise('order.bill_requested', { orderId: this.#row.id, code: this.#row.code });
  }

  toRows() {
    const order = { ...this.#row, status: this.status, total: this.total };
    return { order, lines: this.#lines.map((line) => line.toRow()) };
  }

  pullEvents() {
    const events = this.#pendingEvents;
    this.#pendingEvents = [];
    return events;
  }
}

module.exports = { Order, OrderLine };
