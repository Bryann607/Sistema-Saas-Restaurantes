'use strict';
const { E } = require('../../../packages/kit');
const { LUXURY, PAYMENT_METHODS } = require('../domain/template');
const { Dish, DiningTable, PaymentMethod } = require('../domain/catalog-aggregates');

const dishView = (d) => ({ id: d.id, categoryId: d.category_id, name: d.name, description: d.description, price: d.price, photoUrl: d.photo_url, station: d.station, active: !!d.active });
const catView = (c) => ({ id: c.id, name: c.name, sortOrder: c.sort_order, active: !!c.active });
const tableView = (t) => ({ id: t.id, number: t.number, capacity: t.capacity, floor: t.floor, status: t.status });
const methodView = (m) => ({ id: m.id, name: m.name, code: m.code, active: !!m.active, sortOrder: m.sort_order });

class CatalogService {
  constructor({ catalog, orders, events, clock = () => new Date() }) { Object.assign(this, { catalog, orders, events, clock }); }
  now() { return this.clock().toISOString(); }

  async menu(t, { all = false } = {}) {
    const [cats, dishes] = await Promise.all([this.catalog.categories(t, { onlyActive: !all }), this.catalog.dishes(t, { onlyActive: !all })]);
    return cats.map((c) => ({ ...catView(c), dishes: dishes.filter((d) => d.category_id === c.id).map(dishView) }));
  }
  async createCategory(user, { name, sortOrder }) {
    const id = await this.catalog.insertCategory(user.tenantId, { name, sort_order: sortOrder });
    this.events.publish('catalog.category_created', { tenantId: user.tenantId, actor: user.name });
    return catView(await this.catalog.category(user.tenantId, id));
  }
  async updateCategory(user, id, patch) {
    if (!(await this.catalog.category(user.tenantId, id))) throw E.notFound('No existe esa categoría.');
    await this.catalog.updateCategory(user.tenantId, id, patch);
    return catView(await this.catalog.category(user.tenantId, id));
  }
  async createDish(user, ent, d) {
    const t = user.tenantId;
    const dish = Dish.create(d, { categoryExists: !!(await this.catalog.category(t, d.category_id)), maxDishes: ent.limits.maxDishes, activeDishes: await this.catalog.countDishes(t) });
    const id = await this.catalog.insertDish(t, d, this.now());
    dish.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: t, actor: user.name, data: e.data }));
    return dishView(await this.catalog.dish(t, id));
  }
  async updateDish(user, ent, id, patch) {
    const t = user.tenantId; const cur = await this.catalog.dish(t, id);
    if (!cur) throw E.notFound('No existe ese platillo.');
    const dish = Dish.fromRow(cur);
    const needsCount = patch.active === true && !cur.active && ent.limits.maxDishes != null;
    dish.update(patch, { categoryExists: !patch.category_id || !!(await this.catalog.category(t, patch.category_id)), maxDishes: ent.limits.maxDishes, activeDishes: needsCount ? await this.catalog.countDishes(t) : 0 });
    await this.catalog.updateDish(t, id, dish.pullChanges());
    dish.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: t, actor: user.name, data: e.data }));
    return dishView(await this.catalog.dish(t, id));
  }

  // mesas
  async tables(t, branchId) { return (await this.catalog.tables(t, branchId)).map(tableView); }
  async createTable(user, ent, x) {
    const t = user.tenantId;
    const branchId = user.branchId ?? null;
    DiningTable.create(x, { maxTables: ent.limits.maxTables, tableCount: ent.limits.maxTables != null ? await this.catalog.countTables(t, branchId) : 0, numberTaken: !!(await this.catalog.tableByNumber(t, x.number)) });
    return tableView(await this.catalog.table(t, await this.catalog.insertTable(t, x, branchId), branchId));
  }
  async updateTable(user, id, patch) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const cur = await this.catalog.table(t, id, branchId);
    if (!cur) throw E.notFound('No existe esa mesa.');
    const table = DiningTable.fromRow(cur);
    const numberTaken = !!(patch.number && patch.number !== cur.number && (await this.catalog.tableByNumber(t, patch.number)));
    await this.catalog.updateTable(t, id, table.update(patch, { numberTaken }), branchId);
    return tableView(await this.catalog.table(t, id, branchId));
  }

  // métodos de pago (agregar uno propio es del plan Pro)
  async paymentMethods(t) { return (await this.catalog.paymentMethods(t)).map(methodView); }
  async createPaymentMethod(user, ent, { name, code }) {
    const all = await this.catalog.paymentMethods(user.tenantId);
    const method = PaymentMethod.create({ name, code }, { features: ent.features, existing: all });
    const id = await this.catalog.insertPaymentMethod(user.tenantId, { name, code, sort_order: method.toRow().sort_order });
    return methodView(await this.catalog.paymentMethod(user.tenantId, id));
  }
  async updatePaymentMethod(user, id, patch) {
    const m = await this.catalog.paymentMethod(user.tenantId, id);
    if (!m) throw E.notFound('No existe ese método de pago.');
    await this.catalog.updatePaymentMethod(user.tenantId, id, PaymentMethod.fromRow(m).update(patch));
    return methodView(await this.catalog.paymentMethod(user.tenantId, id));
  }

  // ---- Operaciones internas ----
  async bootstrap(tenantId, template) {
    if ((await this.catalog.categories(tenantId)).length) return { skipped: true };
    for (const [i, [name, code]] of PAYMENT_METHODS.entries()) await this.catalog.insertPaymentMethod(tenantId, { name, code, sort_order: i + 1 });
    if (template === 'luxury') {
      const at = this.now();
      for (const [ci, c] of LUXURY.categories.entries()) {
        const cid = await this.catalog.insertCategory(tenantId, { name: c.name, sort_order: ci + 1 });
        for (const [name, description, price] of c.dishes) await this.catalog.insertDish(tenantId, { category_id: cid, name, description, price, station: c.station || 'COCINA' }, at);
      }
      for (const [number, capacity] of LUXURY.tables) await this.catalog.insertTable(tenantId, { number, capacity, floor: 1 });
    }
    return { skipped: false };
  }
  async usage(t) { return { tables: await this.catalog.countTables(t), dishes: await this.catalog.countDishes(t), orders30d: await this.orders.countSince(t, new Date(Date.now() - 30 * 86_400_000).toISOString()) }; }
  purge(t) { return this.catalog.purge(t); }
}
module.exports = { CatalogService, tableView };
