'use strict';
const { E } = require('../../../packages/kit');

// Patrón DDD Aggregate (Catálogo). Cada elemento del catálogo es su propia raíz con sus invariantes;
// los datos de otros agregados (conteos para los límites del plan, existencia de la categoría,
// numeración de mesas) llegan como contexto porque viven en repositorios distintos.
class CatalogAggregate {
  #pendingEvents = [];
  _raise(type, data) { this.#pendingEvents.push({ type, data }); }
  pullEvents() { const e = this.#pendingEvents; this.#pendingEvents = []; return e; }
}

// Plato de la carta. Reglas: categoría existente, límite de platos activos del plan y evento de cambio de precio.
class Dish extends CatalogAggregate {
  #row;
  #changes = {};

  constructor(row) { super(); this.#row = { ...row }; }

  static create(d, { categoryExists, maxDishes, activeDishes }) {
    if (!categoryExists) throw E.badRequest('Esa categoría no existe.');
    if (maxDishes != null && activeDishes >= maxDishes) throw E.planLimit(`Tu plan permite hasta ${maxDishes} platillos activos. Mejora tu plan para agregar más.`);
    const dish = new Dish({ ...d, active: true });
    dish._raise('catalog.dish_created', { name: d.name });
    return dish;
  }

  static fromRow(row) { return new Dish(row); }

  get id() { return this.#row.id; }
  get name() { return this.#row.name; }

  update(patch, { categoryExists, maxDishes, activeDishes }) {
    if (patch.category_id && !categoryExists) throw E.badRequest('Esa categoría no existe.');
    if (patch.active === true && !this.#row.active && maxDishes != null && activeDishes >= maxDishes) throw E.planLimit('Alcanzaste el límite de platillos de tu plan.');
    if ('price' in patch && patch.price !== this.#row.price) {
      this._raise('catalog.price_changed', { dish: this.#row.name, from: this.#row.price, to: patch.price });
    }
    Object.assign(this.#row, patch);
    Object.assign(this.#changes, patch);
    return patch;
  }

  toRow() { return { ...this.#row }; }
  pullChanges() { const c = this.#changes; this.#changes = {}; return c; }
}

// Mesa del salón. Reglas: límite de mesas del plan, número único y no retirar una mesa con cuenta abierta.
class DiningTable extends CatalogAggregate {
  #row;

  constructor(row) { super(); this.#row = { ...row }; }

  static create(x, { maxTables, tableCount, numberTaken }) {
    if (maxTables != null && tableCount >= maxTables) throw E.planLimit(`Tu plan permite hasta ${maxTables} mesas. Mejora tu plan para agregar más.`);
    if (numberTaken) throw E.conflict(`Ya existe la mesa ${x.number}.`);
    return new DiningTable(x);
  }

  static fromRow(row) { return new DiningTable(row); }

  update(patch, { numberTaken }) {
    if (patch.active === false && this.#row.status !== 'DISPONIBLE') throw E.conflict('No puedes quitar una mesa con una cuenta abierta.');
    if (patch.number && patch.number !== this.#row.number && numberTaken) throw E.conflict(`Ya existe la mesa ${patch.number}.`);
    Object.assign(this.#row, patch);
    return patch;
  }

  toRow() { return { ...this.#row }; }
}

// Método de pago. Reglas: propios solo desde el plan Pro, nombre único y el efectivo nunca se desactiva.
class PaymentMethod extends CatalogAggregate {
  #row;

  constructor(row) { super(); this.#row = { ...row }; }

  static create({ name, code }, { features, existing }) {
    if (!features.includes('custom_payment_methods')) throw E.planLimit('Agregar métodos de pago propios está disponible desde el plan Pro.');
    if (existing.some((m) => m.name.toLowerCase() === name.toLowerCase())) throw E.conflict('Ya existe un método con ese nombre.');
    return new PaymentMethod({ name, code, active: true, sort_order: existing.length + 1 });
  }

  static fromRow(row) { return new PaymentMethod(row); }

  update(patch) {
    if (this.#row.code === 'EFECTIVO' && patch.active === false) throw E.conflict('El efectivo no se puede desactivar.');
    Object.assign(this.#row, patch);
    return patch;
  }

  toRow() { return { ...this.#row }; }
}

module.exports = { Dish, DiningTable, PaymentMethod };
