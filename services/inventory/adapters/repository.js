'use strict';
const { RepositoryPort } = require('../application/ports');
const num = (r, keys) => { if (!r) return r; const o = { ...r }; keys.forEach((k) => { if (o[k] != null) o[k] = Number(o[k]); }); return o; };

// Patrón Repository (RF03/RF13/RNF10): las cuatro operaciones del puerto incluyen tenant_id.
class InventoryRepository extends RepositoryPort {
  constructor(db) { super(); this.db = db; }
  transaction(callback) { return this.db.tx((txDb) => callback(new InventoryRepository(txDb))); }
  findById(t, id) { return this.ingredient(t, id); }
  async save(t, x) {
    if (x.id) { await this.db.run('UPDATE ingredients SET name=?, unit=?, stock=?, minimum=?, active=?, updated_at=? WHERE tenant_id=? AND id=?', [x.name, x.unit, x.stock, x.minimum, x.active !== false, x.updated_at, t, x.id]); return x.id; }
    return this.db.insert('INSERT INTO ingredients (tenant_id,name,unit,stock,minimum,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', [t, x.name, x.unit, x.stock || 0, x.minimum || 0, x.active !== false, x.created_at, x.updated_at]);
  }
  async delete(t, id) { await this.db.run('DELETE FROM ingredients WHERE tenant_id=? AND id=?', [t, id]); }
  async existsById(t, id) { return !!(await this.db.get('SELECT 1 AS ok FROM ingredients WHERE tenant_id=? AND id=?', [t, id])); }
  async ingredient(t, id) { return num(await this.db.get('SELECT * FROM ingredients WHERE tenant_id=? AND id=?', [t, id]), ['stock', 'minimum']); }
  async list(t) { return (await this.db.all('SELECT * FROM ingredients WHERE tenant_id=? ORDER BY name', [t])).map((r) => num(r, ['stock', 'minimum'])); }
  async adjust(t, id, stock, at) { await this.db.run('UPDATE ingredients SET stock=?, updated_at=? WHERE tenant_id=? AND id=?', [stock, at, t, id]); }
  async adjustDelta(t, id, delta, at) {
    await this.db.run('UPDATE ingredients SET stock=stock+?, updated_at=? WHERE tenant_id=? AND id=?', [delta, at, t, id]);
  }
  async applyStockDelta(t, id, delta, at) {
    return this.db.run('UPDATE ingredients SET stock=stock+?, updated_at=? WHERE tenant_id=? AND id=? AND stock+?>=0', [delta, at, t, id, delta]);
  }
  async findMovement(t, key) { return this.db.get('SELECT * FROM inventory_movements WHERE tenant_id=? AND idempotency_key=?', [t, key]); }
  async movement(t, m) {
    const existing = m.idempotency_key ? await this.findMovement(t, m.idempotency_key) : null;
    if (existing) return existing.id;
    return this.db.insert('INSERT INTO inventory_movements (tenant_id,ingredient_id,type,quantity,reason,responsible,source_reference,idempotency_key,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      [t, m.ingredient_id, m.type, m.quantity, m.reason, m.responsible, m.source_reference || null, m.idempotency_key || null, m.created_at]);
  }
  async movements(t, ingredientId) {
    const filter = ingredientId == null ? '' : ' AND ingredient_id=?';
    const params = ingredientId == null ? [t] : [t, ingredientId];
    return (await this.db.all(`SELECT * FROM inventory_movements WHERE tenant_id=?${filter} ORDER BY id DESC LIMIT 200`, params)).map((r) => num(r, ['quantity']));
  }
  async findRecipe(t, dishId) { return this.db.get('SELECT * FROM recipes WHERE tenant_id=? AND dish_id=? AND active=?', [t, dishId, true]); }
  async recipeDetails(t, recipeId) { return (await this.db.all('SELECT rd.*, i.name, i.unit, i.stock, i.minimum FROM recipe_details rd JOIN ingredients i ON i.id=rd.ingredient_id WHERE rd.tenant_id=? AND rd.recipe_id=?', [t, recipeId])).map((r) => num(r, ['quantity', 'stock', 'minimum'])); }
  async saveRecipe(t, r, details) {
    let recipe = await this.findRecipe(t, r.dishId);
    if (!recipe) recipe = { id: await this.db.insert('INSERT INTO recipes (tenant_id,dish_id,name,active) VALUES (?,?,?,?)', [t, r.dishId, r.name || null, true]) };
    await this.db.run('DELETE FROM recipe_details WHERE tenant_id=? AND recipe_id=?', [t, recipe.id]);
    for (const d of details) await this.db.insert('INSERT INTO recipe_details (tenant_id,recipe_id,ingredient_id,quantity) VALUES (?,?,?,?)', [t, recipe.id, d.ingredientId, d.quantity]);
    return recipe.id;
  }
  async createReplacement(t, r, at) { return this.db.insert('INSERT INTO replenishment_requests (tenant_id,ingredient_id,quantity,status,reason,requested_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)', [t, r.ingredientId, r.quantity, 'SOLICITADA', r.reason || null, r.requestedBy, at, at]); }
  async replacement(t, id) { return num(await this.db.get('SELECT * FROM replenishment_requests WHERE tenant_id=? AND id=?', [t, id]), ['quantity']); }
  async updateReplacement(t, id, c, at) {
    const cols = Object.keys(c);
    if (!cols.length) return;
    await this.db.run(`UPDATE replenishment_requests SET ${cols.map((k) => `${k}=?`).join(',')},updated_at=? WHERE tenant_id=? AND id=?`, [...cols.map((k) => c[k]), at, t, id]);
  }
  async replacements(t) { return (await this.db.all('SELECT * FROM replenishment_requests WHERE tenant_id=? ORDER BY id DESC LIMIT 200', [t])).map((r) => num(r, ['quantity'])); }
}
module.exports = { InventoryRepository };
