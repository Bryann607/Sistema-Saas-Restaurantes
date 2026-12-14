'use strict';
const { E } = require('../../../packages/kit');

const MOVEMENT_TYPES = ['ENTRADA', 'SALIDA', 'AJUSTE', 'COMPENSACION'];
const REPLACEMENT_STATUSES = ['SOLICITADA', 'APROBADA', 'RECIBIDA', 'RECHAZADA'];
const validateQuantity = (q) => Number.isFinite(Number(q)) && Number(q) > 0;

class InventoryMovement {
  #row;

  constructor(row) { this.#row = { ...row }; }

  get idempotencyKey() { return this.#row.idempotency_key; }

  toRow() { return { ...this.#row }; }
}

class ReplenishmentRequest {
  #row;

  constructor(row) { this.#row = { ...row }; }

  approve(user, at) {
    if (this.#row.status !== 'SOLICITADA') throw E.conflict('La solicitud ya fue procesada.');
    this.#row.status = 'APROBADA';
    this.#row.approved_by = user.name;
    this.#row.updated_at = at;
    return this.toRow();
  }

  receive(user, at) {
    if (this.#row.status !== 'APROBADA') throw E.conflict('Solo una solicitud aprobada puede recibir stock.');
    this.#row.status = 'RECIBIDA';
    this.#row.received_by = user.name;
    this.#row.updated_at = at;
    return this.toRow();
  }

  toRow() { return { ...this.#row }; }
}

// Patrón DDD Aggregate (RF03/RF13/RNF10): Ingredient protege stock, movimientos y reposiciones.
class Ingredient {
  #row;
  #movements;
  #pendingMovements = [];
  #pendingEvents = [];

  constructor(ingredientRow, movementRows = []) {
    this.#row = { ...ingredientRow, stock: Number(ingredientRow.stock), minimum: Number(ingredientRow.minimum) };
    this.#movements = movementRows.map((row) => new InventoryMovement(row));
  }

  static create(ingredientRow) {
    const minimum = ingredientRow.minimum || 0;
    if (!validateQuantity(minimum) && Number(minimum) !== 0) throw E.badRequest('El mínimo es inválido.');
    return new Ingredient({ ...ingredientRow, stock: ingredientRow.stock || 0, minimum });
  }

  static fromRows(ingredientRow, movementRows = []) {
    return new Ingredient(ingredientRow, movementRows);
  }

  get id() { return this.#row.id; }
  get stock() { return this.#row.stock; }
  get minimum() { return this.#row.minimum; }

  #changeStock(nextStock, at) {
    const previousStock = this.#row.stock;
    this.#row.stock = Number(nextStock);
    this.#row.updated_at = at;
    if (previousStock > this.#row.minimum && this.#row.stock <= this.#row.minimum) {
      this.#pendingEvents.push({
        type: 'inventory.minimum_reached',
        data: { ingredientId: this.#row.id, name: this.#row.name, stock: this.#row.stock, minimum: this.#row.minimum },
      });
    }
  }

  #addMovement(row) {
    const movement = new InventoryMovement({ ingredient_id: this.#row.id, ...row });
    this.#movements.push(movement);
    this.#pendingMovements.push(movement);
    return movement;
  }

  #hasMovement(key) {
    return this.#movements.some((movement) => movement.idempotencyKey === key);
  }

  addAdjustment({ type, quantity, reason, responsible, reference, idempotencyKey, at }) {
    const amount = Number(quantity);
    if (!validateQuantity(amount)) throw E.badRequest('La cantidad debe ser mayor que cero.');
    if (!MOVEMENT_TYPES.includes(type) || type === 'COMPENSACION') throw E.badRequest('El tipo de movimiento es inválido.');

    if (type === 'ENTRADA') this.#changeStock(this.stock + amount, at);
    else if (type === 'SALIDA') {
      if (this.stock < amount) throw E.badRequest('La salida supera el stock disponible.');
      this.#changeStock(this.stock - amount, at);
    } else this.#changeStock(amount, at);

    return this.#addMovement({
      type,
      quantity: amount,
      reason,
      responsible,
      source_reference: reference || null,
      idempotency_key: idempotencyKey || null,
      created_at: at,
    }).toRow();
  }

  consume({ orderId, lineId, recipeDetailId, quantity, qty, name, responsible, at }) {
    const key = `${orderId}:${lineId}:${recipeDetailId}`;
    if (this.#hasMovement(key)) return { consumed: false, duplicate: true };

    const consumed = Number(quantity) * Number(qty);
    if (this.stock < consumed) throw E.conflict(`Stock insuficiente de ${name || 'insumo'}.`);
    this.#changeStock(this.stock - consumed, at);
    this.#addMovement({
      type: 'SALIDA',
      quantity: consumed,
      reason: 'Consumo automático al pasar pedido a preparación',
      responsible: responsible || 'Sistema',
      source_reference: `PEDIDO:${orderId}:LINEA:${lineId}`,
      idempotency_key: key,
      created_at: at,
    });
    return { consumed: true, duplicate: false };
  }

  createReplenishmentRequest({ ingredientId = this.#row.id, quantity, reason, requestedBy, at }) {
    if (!validateQuantity(quantity)) throw E.badRequest('La cantidad solicitada debe ser mayor que cero.');
    return {
      ingredient_id: ingredientId,
      quantity: Number(quantity),
      status: 'SOLICITADA',
      reason: reason || null,
      requested_by: requestedBy,
      created_at: at,
      updated_at: at,
    };
  }

  approveReplacement(requestRow, user, at) {
    return new ReplenishmentRequest(requestRow).approve(user, at);
  }

  receiveReplacement(requestRow, user, at) {
    const request = new ReplenishmentRequest(requestRow);
    const received = request.receive(user, at);
    this.#changeStock(this.stock + Number(received.quantity), at);
    this.#addMovement({
      type: 'ENTRADA',
      quantity: Number(received.quantity),
      reason: 'Recepción confirmada de reposición',
      responsible: user.name,
      source_reference: `REPOSICION:${received.id}`,
      idempotency_key: null,
      created_at: at,
    });
    return received;
  }

  compensate({ quantity, reason, responsible, reference, idempotencyKey, at }) {
    if (!reason || reason.length < 3) throw E.badRequest('Indica el motivo de la compensación.');
    if (!validateQuantity(quantity)) throw E.badRequest('La cantidad debe ser mayor que cero.');
    const amount = Number(quantity);
    this.#changeStock(this.stock + amount, at);
    this.#addMovement({
      type: 'COMPENSACION',
      quantity: amount,
      reason,
      responsible,
      source_reference: reference || null,
      idempotency_key: idempotencyKey || null,
      created_at: at,
    });
  }

  toRows() {
    return {
      ingredient: { ...this.#row },
      movements: this.#movements.map((movement) => movement.toRow()),
    };
  }

  pendingMovements() { return this.#pendingMovements.map((movement) => movement.toRow()); }

  pullEvents() {
    const events = this.#pendingEvents;
    this.#pendingEvents = [];
    return events;
  }
}

module.exports = { MOVEMENT_TYPES, REPLACEMENT_STATUSES, validateQuantity, InventoryMovement, ReplenishmentRequest, Ingredient };
