'use strict';
// Repositorios. REGLA DE ORO: cada consulta lleva tenant_id => un restaurante jamás ve datos de otro.
const { RepositoryPort } = require('../application/ports');
const setClause = (c) => { const cols = Object.keys(c); return { sql: cols.map((k) => `${k} = ?`).join(', '), vals: cols.map((k) => c[k]) }; };
const num = (r, ...keys) => { if (!r) return r; const o = { ...r }; for (const k of keys) if (o[k] != null) o[k] = Number(o[k]); return o; };

class CatalogRepository {
  constructor(db) { this.db = db; }
  // categorías
  categories(t, { onlyActive = false } = {}) { return this.db.all(`SELECT * FROM categories WHERE tenant_id = ? ${onlyActive ? 'AND active = ?' : ''} ORDER BY sort_order, id`, onlyActive ? [t, true] : [t]); }
  category(t, id) { return this.db.get('SELECT * FROM categories WHERE tenant_id = ? AND id = ?', [t, id]); }
  insertCategory(t, c) { return this.db.insert('INSERT INTO categories (tenant_id, name, sort_order, active) VALUES (?,?,?,?)', [t, c.name, c.sort_order || 0, true]); }
  async updateCategory(t, id, c) { const { sql, vals } = setClause(c); await this.db.run(`UPDATE categories SET ${sql} WHERE tenant_id = ? AND id = ?`, [...vals, t, id]); }
  // platillos
  async dishes(t, { onlyActive = false } = {}) { return (await this.db.all(`SELECT * FROM dishes WHERE tenant_id = ? ${onlyActive ? 'AND active = ?' : ''} ORDER BY category_id, name`, onlyActive ? [t, true] : [t])).map((r) => num(r, 'price')); }
  async dish(t, id) { return num(await this.db.get('SELECT * FROM dishes WHERE tenant_id = ? AND id = ?', [t, id]), 'price'); }
  async dishesByIds(t, ids) { if (!ids.length) return []; return (await this.db.all(`SELECT * FROM dishes WHERE tenant_id = ? AND id IN (${ids.map(() => '?').join(',')})`, [t, ...ids])).map((r) => num(r, 'price')); }
  insertDish(t, d, at) { return this.db.insert('INSERT INTO dishes (tenant_id, category_id, name, description, price, photo_url, station, active, created_at) VALUES (?,?,?,?,?,?,?,?,?)', [t, d.category_id, d.name, d.description ?? null, d.price, d.photo_url ?? null, d.station, true, at]); }
  async updateDish(t, id, c) { const { sql, vals } = setClause(c); await this.db.run(`UPDATE dishes SET ${sql} WHERE tenant_id = ? AND id = ?`, [...vals, t, id]); }
  async countDishes(t) { return (await this.db.get('SELECT COUNT(*) AS n FROM dishes WHERE tenant_id = ? AND active = ?', [t, true])).n; }
  // mesas
  tables(t, branchId) { return this.db.all(`SELECT * FROM dining_tables WHERE tenant_id = ? AND active = ? ${branchId == null ? '' : 'AND branch_id = ?'} ORDER BY floor, number`, branchId == null ? [t, true] : [t, true, branchId]); }
  table(t, id, branchId) { return this.db.get(`SELECT * FROM dining_tables WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, branchId == null ? [t, id] : [t, id, branchId]); }
  tableByNumber(t, n) { return this.db.get('SELECT * FROM dining_tables WHERE tenant_id = ? AND number = ?', [t, n]); }
  insertTable(t, x, branchId = null) { return this.db.insert('INSERT INTO dining_tables (tenant_id, branch_id, number, capacity, floor, status, active) VALUES (?,?,?,?,?,?,?)', [t, branchId, x.number, x.capacity, x.floor || 1, 'DISPONIBLE', true]); }
  async updateTable(t, id, c, branchId) { const { sql, vals } = setClause(c); await this.db.run(`UPDATE dining_tables SET ${sql} WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, [...vals, t, id, ...(branchId == null ? [] : [branchId])]); }
  async countTables(t, branchId) { return (await this.db.get(`SELECT COUNT(*) AS n FROM dining_tables WHERE tenant_id = ? AND active = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, branchId == null ? [t, true] : [t, true, branchId])).n; }
  // métodos de pago
  paymentMethods(t) { return this.db.all('SELECT * FROM payment_methods WHERE tenant_id = ? ORDER BY sort_order, id', [t]); }
  insertPaymentMethod(t, m) { return this.db.insert('INSERT INTO payment_methods (tenant_id, name, code, active, sort_order) VALUES (?,?,?,?,?)', [t, m.name, m.code, true, m.sort_order || 0]); }
  async updatePaymentMethod(t, id, c) { const { sql, vals } = setClause(c); await this.db.run(`UPDATE payment_methods SET ${sql} WHERE tenant_id = ? AND id = ?`, [...vals, t, id]); }
  paymentMethod(t, id) { return this.db.get('SELECT * FROM payment_methods WHERE tenant_id = ? AND id = ?', [t, id]); }
  async purge(t) {
    for (const tbl of ['inventory_outbox', 'receipts', 'payments', 'order_lines', 'orders', 'cash_shifts', 'payment_methods', 'dishes', 'categories', 'dining_tables', 'counters']) await this.db.run(`DELETE FROM ${tbl} WHERE tenant_id = ?`, [t]);
  }
}

// Patrón Repository (RF05/RNF07): CRUD de pedidos tenant-scoped detrás del puerto.
class OrderRepository extends RepositoryPort {
  constructor(db) { super(); this.db = db; }
  findById(t, id) { return this.order(t, id); }
  save(t, o) { return o.id ? this.updateOrder(t, o.id, o, o.updated_at || new Date().toISOString()) : this.insertOrder(t, o); }
  async delete(t, id) { await this.db.run('DELETE FROM orders WHERE tenant_id = ? AND id = ?', [t, id]); }
  async existsById(t, id) { return !!(await this.db.get('SELECT 1 AS id FROM orders WHERE tenant_id = ? AND id = ?', [t, id])); }
  async nextCounter(t, name) {
    await this.db.run('INSERT INTO counters (tenant_id, name, value) VALUES (?,?,?) ON CONFLICT (tenant_id, name) DO NOTHING', [t, name, 0]);
    await this.db.run('UPDATE counters SET value = value + 1 WHERE tenant_id = ? AND name = ?', [t, name]);
    return (await this.db.get('SELECT value FROM counters WHERE tenant_id = ? AND name = ?', [t, name])).value;
  }
  insertOrder(t, o) { return this.db.insert('INSERT INTO orders (tenant_id, branch_id, code, type, table_id, status, payment_status, waiter_id, waiter_name, customer_name, customer_phone, notes, total, bill_requested, version, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [t, o.branch_id ?? null, o.code, o.type, o.table_id ?? null, o.status, 'PENDIENTE', o.waiter_id, o.waiter_name, o.customer_name ?? null, o.customer_phone ?? null, o.notes ?? null, o.total, false, 1, o.at, o.at]); }
  async order(t, id, branchId) { return num(await this.db.get(`SELECT * FROM orders WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, branchId == null ? [t, id] : [t, id, branchId]), 'total'); }
  async updateOrder(t, id, c, at, branchId) {
    const normalized = { ...c };
    if (c.pricing_breakdown != null && typeof c.pricing_breakdown !== 'string') normalized.pricing_breakdown = JSON.stringify(c.pricing_breakdown);
    if (normalized.payment_status == null) delete normalized.payment_status;
    const { sql, vals } = setClause({ ...normalized, updated_at: at });
    await this.db.run(`UPDATE orders SET ${sql} WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, [...vals, t, id, ...(branchId == null ? [] : [branchId])]);
  }
  async incrementOrderVersion(t, id) {
    await this.db.run('UPDATE orders SET version = COALESCE(version, 1) + 1, updated_at = ? WHERE tenant_id = ? AND id = ?', [new Date().toISOString(), t, id]);
  }
  openOrderForTable(t, tableId, branchId) { return this.db.get(`SELECT * FROM orders WHERE tenant_id = ? AND table_id = ? ${branchId == null ? '' : 'AND branch_id = ?'} AND status NOT IN ('PAGADO','CANCELADO') ORDER BY id DESC LIMIT 1`, branchId == null ? [t, tableId] : [t, tableId, branchId]); }
  insertLine(t, l, at) { return this.db.insert('INSERT INTO order_lines (tenant_id, order_id, dish_id, name, unit_price, qty, notes, station, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [t, l.order_id, l.dish_id, l.name, l.unit_price, l.qty, l.notes ?? null, l.station, l.status, at, at]); }
  async line(t, id, branchId) { return num(await this.db.get(`SELECT l.* FROM order_lines l WHERE l.tenant_id = ? AND l.id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = l.tenant_id AND o.id = l.order_id AND o.branch_id = ?)'}`, branchId == null ? [t, id] : [t, id, branchId]), 'unit_price'); }
  async updateLine(t, id, c, at, branchId) { const { sql, vals } = setClause({ ...c, updated_at: at }); await this.db.run(`UPDATE order_lines SET ${sql} WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = order_lines.tenant_id AND o.id = order_lines.order_id AND o.branch_id = ?)'}`, [...vals, t, id, ...(branchId == null ? [] : [branchId])]); }
  async lines(t, orderId, branchId) { return (await this.db.all(`SELECT l.* FROM order_lines l WHERE l.tenant_id = ? AND l.order_id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = l.tenant_id AND o.id = l.order_id AND o.branch_id = ?)'} ORDER BY l.id`, branchId == null ? [t, orderId] : [t, orderId, branchId])).map((r) => num(r, 'unit_price')); }
  async payments(t, orderId, branchId) { return (await this.db.all(`SELECT p.* FROM payments p WHERE p.tenant_id = ? AND p.order_id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = p.tenant_id AND o.id = p.order_id AND o.branch_id = ?)'} ORDER BY p.id`, branchId == null ? [t, orderId] : [t, orderId, branchId])).map((r) => num(r, 'amount', 'tendered', 'change_given')); }
  insertPayment(t, p, at) { return this.db.insert('INSERT INTO payments (tenant_id, order_id, method_code, method_name, amount, tendered, change_given, reference, cashier_id, cashier_name, shift_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [t, p.order_id, p.method_code, p.method_name, p.amount, p.tendered ?? null, p.change_given ?? null, p.reference ?? null, p.cashier_id, p.cashier_name, p.shift_id ?? null, at]); }
  async idempotency(t, scope, key) {
    if (!key) return null;
    const r = await this.db.get('SELECT response FROM idempotency_keys WHERE tenant_id = ? AND scope = ? AND key = ?', [t, scope, key]);
    if (!r) return null;
    if (typeof r.response === 'string') { try { return JSON.parse(r.response); } catch { return r.response; } }
    return r.response;
  }
  async saveIdempotency(t, scope, key, response, at) {
    if (!key) return;
    const value = typeof response === 'string' ? response : JSON.stringify(response);
    await this.db.run('INSERT INTO idempotency_keys (tenant_id, scope, key, response, created_at) VALUES (?,?,?,?,?) ON CONFLICT (tenant_id, scope, key) DO NOTHING', [t, scope, key, value, at]);
  }
  async payment(t, id, branchId) { return num(await this.db.get(`SELECT p.* FROM payments p WHERE p.tenant_id = ? AND p.id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = p.tenant_id AND o.id = p.order_id AND o.branch_id = ?)'}`, branchId == null ? [t, id] : [t, id, branchId]), 'amount', 'tendered', 'change_given'); }
  async refundedTotal(t, paymentId, branchId) {
    const r = await this.db.get(`SELECT COALESCE(SUM(r.amount),0) AS total FROM refunds r WHERE r.tenant_id = ? AND r.payment_id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = r.tenant_id AND o.id = r.order_id AND o.branch_id = ?)'}`, branchId == null ? [t, paymentId] : [t, paymentId, branchId]);
    return Number(r?.total || 0);
  }
  async refund(t, r, at) {
    return this.db.insert('INSERT INTO refunds (tenant_id,order_id,payment_id,amount,reason,reference,cashier_id,cashier_name,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      [t, r.order_id, r.payment_id, r.amount, r.reason, r.reference || null, r.cashier_id, r.cashier_name, at]);
  }
  async receipt(t, orderId, branchId) { return num(await this.db.get(`SELECT r.* FROM receipts r WHERE r.tenant_id = ? AND r.order_id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = r.tenant_id AND o.id = r.order_id AND o.branch_id = ?)'}`, branchId == null ? [t, orderId] : [t, orderId, branchId]), 'subtotal', 'tax', 'total'); }
  insertReceipt(t, r) { return this.db.insert('INSERT INTO receipts (tenant_id, order_id, series, number, subtotal, tax, total, customer_name, issued_at) VALUES (?,?,?,?,?,?,?,?,?)', [t, r.order_id, r.series, r.number, r.subtotal, r.tax, r.total, r.customer_name ?? null, r.at]); }
  async list(t, { statuses, waiterId, since, limit = 100, branchId } = {}) {
    const where = ['o.tenant_id = ?']; const p = [t];
    if (branchId != null) { where.push('o.branch_id = ?'); p.push(branchId); }
    if (statuses?.length) { where.push(`o.status IN (${statuses.map(() => '?').join(',')})`); p.push(...statuses); }
    if (waiterId) { where.push('o.waiter_id = ?'); p.push(waiterId); }
    if (since) { where.push('o.created_at >= ?'); p.push(since); }
    const safeLimit = Math.max(1, Math.min(300, Number(limit) || 100));
    p.push(safeLimit);
    return (await this.db.all(`SELECT o.*, d.number AS table_number FROM orders o LEFT JOIN dining_tables d ON d.id = o.table_id WHERE ${where.join(' AND ')} ORDER BY o.id DESC LIMIT ?`, p)).map((r) => num(r, 'total'));
  }
  async withTableNumber(t, id, branchId) { return num(await this.db.get(`SELECT o.*, d.number AS table_number FROM orders o LEFT JOIN dining_tables d ON d.tenant_id = o.tenant_id AND d.id = o.table_id WHERE o.tenant_id = ? AND o.id = ? ${branchId == null ? '' : 'AND o.branch_id = ?'}`, branchId == null ? [t, id] : [t, id, branchId]), 'total'); }
  openOrdersByTable(t, branchId) { return this.db.all(`SELECT id, code, table_id, total, waiter_name, status, created_at FROM orders WHERE tenant_id = ? AND table_id IS NOT NULL ${branchId == null ? '' : 'AND branch_id = ?'} AND status NOT IN ('PAGADO','CANCELADO')`, branchId == null ? [t] : [t, branchId]); }
  async kitchenLines(t, statuses, { waiterId, branchId } = {}) {
    const p = [t, 'COCINA', ...statuses]; let extra = '';
    if (waiterId) { extra = 'AND o.waiter_id = ?'; p.push(waiterId); }
    if (branchId != null) { extra += ' AND o.branch_id = ?'; p.push(branchId); }
    return (await this.db.all(`SELECT l.*, o.code AS order_code, o.type AS order_type, o.waiter_name, o.waiter_id, o.notes AS order_notes, d.number AS table_number FROM order_lines l JOIN orders o ON o.tenant_id = l.tenant_id AND o.id = l.order_id LEFT JOIN dining_tables d ON d.tenant_id = o.tenant_id AND d.id = o.table_id WHERE l.tenant_id = ? AND l.station = ? AND l.status IN (${statuses.map(() => '?').join(',')}) AND o.status NOT IN ('CANCELADO','PAGADO') ${extra} ORDER BY l.created_at, l.id`, p)).map((r) => num(r, 'unit_price'));
  }
  async readyLines(t, { waiterId, branchId } = {}) { // todo lo LISTO por entregar (cocina y servicio directo)
    const p = [t, 'LISTO']; let extra = '';
    if (waiterId) { extra = 'AND o.waiter_id = ?'; p.push(waiterId); }
    if (branchId != null) { extra += ' AND o.branch_id = ?'; p.push(branchId); }
    return (await this.db.all(`SELECT l.*, o.code AS order_code, o.type AS order_type, o.waiter_id, d.number AS table_number FROM order_lines l JOIN orders o ON o.tenant_id = l.tenant_id AND o.id = l.order_id LEFT JOIN dining_tables d ON d.tenant_id = o.tenant_id AND d.id = o.table_id WHERE l.tenant_id = ? AND l.status = ? AND o.status NOT IN ('CANCELADO','PAGADO') ${extra} ORDER BY l.updated_at`, p)).map((r) => num(r, 'unit_price'));
  }
  async countSince(t, since) { return (await this.db.get('SELECT COUNT(*) AS n FROM orders WHERE tenant_id = ? AND created_at >= ?', [t, since])).n; }
  // reportes
  paidOrders(t, from, to, branchId) { return this.db.all(`SELECT * FROM orders WHERE tenant_id = ? AND status = 'PAGADO' AND closed_at >= ? AND closed_at < ? ${branchId == null ? '' : 'AND branch_id = ?'}`, branchId == null ? [t, from, to] : [t, from, to, branchId]); }
  paymentsBetween(t, from, to, branchId) { return this.db.all(`SELECT p.* FROM payments p WHERE p.tenant_id = ? AND p.created_at >= ? AND p.created_at < ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = p.tenant_id AND o.id = p.order_id AND o.branch_id = ?)'}`, branchId == null ? [t, from, to] : [t, from, to, branchId]); }
  linesOfOrders(t, ids) { return ids.length ? this.db.all(`SELECT * FROM order_lines WHERE tenant_id = ? AND status <> 'CANCELADO' AND order_id IN (${ids.map(() => '?').join(',')})`, [t, ...ids]) : []; }
  async cancelledCount(t, from, to, branchId) { return (await this.db.get(`SELECT COUNT(*) AS n FROM orders WHERE tenant_id = ? AND status = 'CANCELADO' AND updated_at >= ? AND updated_at < ? ${branchId == null ? '' : 'AND branch_id = ?'}`, branchId == null ? [t, from, to] : [t, from, to, branchId])).n; }
}

// Patrón Outbox (RNF10): eventos tenant-scoped sobreviven fallos del servicio de inventario.
class InventoryOutboxRepository {
  constructor(db) { this.db = db; }
  async enqueue(t, { branchId, eventKey, eventType, payload, at }) {
    await this.db.run(
      `INSERT INTO inventory_outbox
        (tenant_id, branch_id, event_key, event_type, payload, status, attempts, next_attempt_at, created_at)
       VALUES (?,?,?,?,?,'PENDING',0,?,?)
       ON CONFLICT (tenant_id, event_key) DO NOTHING`,
      [t, branchId ?? null, eventKey, eventType, JSON.stringify(payload), at, at],
    );
    return this.findByEventKey(t, eventKey);
  }
  findByEventKey(t, eventKey) {
    return this.db.get('SELECT * FROM inventory_outbox WHERE tenant_id = ? AND event_key = ?', [t, eventKey]);
  }
  due(tNow, limit = 50) {
    const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
    return this.db.all(
      `SELECT * FROM inventory_outbox
       WHERE status = 'PENDING' AND next_attempt_at <= ?
       ORDER BY next_attempt_at, id LIMIT ?`,
      [tNow, safeLimit],
    );
  }
  async markAttempt(t, id, at) {
    const result = await this.db.run(
      `UPDATE inventory_outbox
       SET attempts = attempts + 1, last_attempt_at = ?, last_error = NULL
       WHERE tenant_id = ? AND id = ? AND status = 'PENDING'`,
      [at, t, id],
    );
    if (!result.changes) return null;
    const row = await this.db.get('SELECT attempts FROM inventory_outbox WHERE tenant_id = ? AND id = ?', [t, id]);
    return Number(row.attempts);
  }
  async scheduleRetry(t, id, nextAttemptAt, error) {
    await this.db.run(
      `UPDATE inventory_outbox SET next_attempt_at = ?, last_error = ?
       WHERE tenant_id = ? AND id = ? AND status = 'PENDING'`,
      [nextAttemptAt, String(error?.message || error).slice(0, 1000), t, id],
    );
  }
  async markDelivered(t, id, at) {
    await this.db.run(
      `UPDATE inventory_outbox
       SET status = 'DELIVERED', delivered_at = ?, last_error = NULL
       WHERE tenant_id = ? AND id = ? AND status = 'PENDING'`,
      [at, t, id],
    );
  }
}

class CashRepository {
  constructor(db) { this.db = db; }
  async openShift(t, cashierId, branchId) { return num(await this.db.get(`SELECT * FROM cash_shifts WHERE tenant_id = ? AND cashier_id = ? AND status = 'ABIERTO' ${branchId == null ? '' : 'AND branch_id = ?'} ORDER BY id DESC LIMIT 1`, branchId == null ? [t, String(cashierId)] : [t, String(cashierId), branchId]), 'opening_amount'); }
  async shift(t, id, branchId) { return num(await this.db.get(`SELECT * FROM cash_shifts WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, branchId == null ? [t, id] : [t, id, branchId]), 'opening_amount', 'closing_amount', 'expected_cash'); }
  insertShift(t, s) { return this.db.insert('INSERT INTO cash_shifts (tenant_id, branch_id, cashier_id, cashier_name, opened_by, opened_at, opening_amount, status) VALUES (?,?,?,?,?,?,?,?)', [t, s.branch_id ?? null, String(s.cashier_id), s.cashier_name, s.opened_by, s.at, s.opening_amount, 'ABIERTO']); }
  async closeShift(t, id, c, branchId) { await this.db.run(`UPDATE cash_shifts SET closed_at = ?, closing_amount = ?, expected_cash = ?, status = 'CERRADO' WHERE tenant_id = ? AND id = ? ${branchId == null ? '' : 'AND branch_id = ?'}`, [c.at, c.closing_amount, c.expected_cash, t, id, ...(branchId == null ? [] : [branchId])]); }
  async shifts(t, limit = 60, branchId) {
    const safeLimit = Math.max(1, Math.min(300, Number(limit) || 60));
    return (await this.db.all(`SELECT * FROM cash_shifts WHERE tenant_id = ? ${branchId == null ? '' : 'AND branch_id = ?'} ORDER BY id DESC LIMIT ?`, branchId == null ? [t, safeLimit] : [t, branchId, safeLimit])).map((r) => num(r, 'opening_amount', 'closing_amount', 'expected_cash'));
  }
  async shiftPayments(t, shiftId, branchId) { return (await this.db.all(`SELECT p.* FROM payments p WHERE p.tenant_id = ? AND p.shift_id = ? ${branchId == null ? '' : 'AND EXISTS (SELECT 1 FROM cash_shifts s WHERE s.tenant_id = p.tenant_id AND s.id = p.shift_id AND s.branch_id = ?)'} `, branchId == null ? [t, shiftId] : [t, shiftId, branchId])).map((r) => num(r, 'amount')); }
}
module.exports = { CatalogRepository, OrderRepository, InventoryOutboxRepository, CashRepository };
