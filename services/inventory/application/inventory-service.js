'use strict';
const { E } = require('../../../packages/kit');
const { Ingredient } = require('../domain/inventory');

class InventoryService {
  constructor({ inventory, events, clock = () => new Date() }) { Object.assign(this, { inventory, events, clock }); }
  now() { return this.clock().toISOString(); }
  #publishEvents(tenantId, actor, events) {
    if (!this.events) return;
    for (const event of events) this.events.publish(event.type, { tenantId, actor, data: event.data });
  }
  ingredients(t) { return this.inventory.list(t); }
  async createIngredient(t, x) {
    const at = this.now();
    const aggregate = Ingredient.create({ name: x.name, unit: x.unit, stock: x.stock || 0, minimum: x.minimum || 0, active: true, created_at: at, updated_at: at });
    const id = await this.inventory.save(t, aggregate.toRows().ingredient);
    return this.inventory.findById(t, id);
  }
  async adjust(t, user, id, x) {
    const at = this.now();
    let updated;
    let domainEvents = [];
    await this.inventory.transaction(async (inventory) => {
      const ingredient = await inventory.findById(t, id);
      if (!ingredient) throw E.notFound('No se encontró el insumo.');
      const aggregate = Ingredient.fromRows(ingredient);
      aggregate.addAdjustment({ type: x.type, quantity: x.quantity, reason: x.reason, responsible: user.name, reference: x.reference, idempotencyKey: x.idempotencyKey, at });
      const { ingredient: row } = aggregate.toRows();
      await inventory.save(t, row);
      for (const movement of aggregate.pendingMovements()) await inventory.movement(t, movement);
      domainEvents = aggregate.pullEvents();
      updated = await inventory.findById(t, id);
    });
    this.#publishEvents(t, user.name, domainEvents);
    return updated;
  }
  async consumePrepared(t, payload) {
    const details = payload.dishId ? await this.inventory.recipeDetails(t, (await this.inventory.findRecipe(t, payload.dishId))?.id) : [];
    if (!details.length) return { consumed: false };
    for (const d of details) {
      const key = `${payload.orderId}:${payload.lineId}:${d.id}`;
      if (await this.inventory.findMovement(t, key)) continue;
      const at = this.now();
      let domainEvents = [];
      await this.inventory.transaction(async (inventory) => {
        const duplicate = await inventory.findMovement(t, key);
        if (duplicate) return;
        const fresh = await inventory.findById(t, d.ingredient_id);
        const aggregate = Ingredient.fromRows(fresh);
        const result = aggregate.consume({
          orderId: payload.orderId,
          lineId: payload.lineId,
          recipeDetailId: d.id,
          quantity: d.quantity,
          qty: payload.qty,
          name: d.name,
          responsible: payload.actor || 'Sistema',
          at,
        });
        if (!result.consumed) return;
        const stockDelta = aggregate.stock - Number(fresh.stock);
        const updated = await inventory.applyStockDelta(t, d.ingredient_id, stockDelta, at);
        if (!updated.changes) throw E.conflict(`Stock insuficiente de ${d.name || 'insumo'}.`);
        for (const movement of aggregate.pendingMovements()) await inventory.movement(t, movement);
        domainEvents = aggregate.pullEvents();
      });
      this.#publishEvents(t, payload.actor || 'Sistema', domainEvents);
    }
    return { consumed: true };
  }
  async saveRecipe(t, r) { return this.inventory.saveRecipe(t, r, r.details); }
  movements(t, ingredientId) { return this.inventory.movements(t, ingredientId); }
  replacements(t) { return this.inventory.replacements(t); }
  async requestReplacement(t, user, r) {
    const ingredient = await this.inventory.findById(t, r.ingredientId);
    if (!ingredient) throw E.notFound('No se encontró el insumo.');
    const at = this.now();
    const request = Ingredient.fromRows(ingredient).createReplenishmentRequest({ quantity: r.quantity, reason: r.reason, requestedBy: user.name, at });
    return { id: await this.inventory.createReplacement(t, { ingredientId: request.ingredient_id, quantity: request.quantity, reason: request.reason, requestedBy: request.requested_by }, at) };
  }
  async approveReplacement(t, user, id) {
    const at = this.now();
    await this.inventory.transaction(async (inventory) => {
      const request = await inventory.replacement(t, id);
      if (!request) throw E.notFound('No se encontró la solicitud.');
      const ingredient = await inventory.findById(t, request.ingredient_id);
      if (!ingredient) throw E.notFound('No se encontró el insumo.');
      const aggregate = Ingredient.fromRows(ingredient);
      const approved = aggregate.approveReplacement(request, user, at);
      await inventory.updateReplacement(t, id, { status: approved.status, approved_by: approved.approved_by }, at);
    });
    return this.inventory.replacement(t, id);
  }
  async receiveReplacement(t, user, id) {
    const at = this.now();
    let domainEvents = [];
    await this.inventory.transaction(async (inventory) => {
      const request = await inventory.replacement(t, id);
      if (!request) throw E.notFound('No se encontró la solicitud.');
      const ingredient = await inventory.findById(t, request.ingredient_id);
      if (!ingredient) throw E.notFound('No se encontró el insumo.');
      const aggregate = Ingredient.fromRows(ingredient);
      const received = aggregate.receiveReplacement(request, user, at);
      const { ingredient: row } = aggregate.toRows();
      await inventory.save(t, row);
      for (const movement of aggregate.pendingMovements()) await inventory.movement(t, movement);
      await inventory.updateReplacement(t, id, { status: received.status, received_by: received.received_by }, at);
      domainEvents = aggregate.pullEvents();
    });
    this.#publishEvents(t, user.name, domainEvents);
    return this.inventory.replacement(t, id);
  }
  async compensate(t, user, r) {
    const at = this.now();
    let domainEvents = [];
    await this.inventory.transaction(async (inventory) => {
      const ingredient = await inventory.findById(t, r.ingredientId);
      if (!ingredient) throw E.notFound('No se encontró el insumo.');
      const aggregate = Ingredient.fromRows(ingredient);
      aggregate.compensate({ quantity: r.quantity, reason: r.reason, responsible: user.name, reference: r.reference, idempotencyKey: r.idempotencyKey, at });
      const { ingredient: row } = aggregate.toRows();
      await inventory.save(t, row);
      for (const movement of aggregate.pendingMovements()) await inventory.movement(t, movement);
      domainEvents = aggregate.pullEvents();
    });
    this.#publishEvents(t, user.name, domainEvents);
    return this.inventory.findById(t, r.ingredientId);
  }
}
module.exports = { InventoryService };
