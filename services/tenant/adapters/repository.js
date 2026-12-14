'use strict';
const { json } = require('../../../packages/kit');
const { RepositoryPort } = require('../application/ports');
const mapPlan = (r) => r && ({ id: r.id, code: r.code, name: r.name, description: r.description, price_monthly: Number(r.price_monthly), currency: r.currency, max_tables: r.max_tables, max_staff: r.max_staff, max_dishes: r.max_dishes, max_branches: r.max_branches, features: json(r.features, []), active: !!r.active, highlight: !!r.highlight, sort_order: r.sort_order });
const mapBranding = (r) => r && ({ ...r, tax_rate: Number(r.tax_rate), modules: json(r.modules, {}) });
const setClause = (changes) => { const cols = Object.keys(changes); return { sql: cols.map((c) => `${c} = ?`).join(', '), vals: cols.map((c) => changes[c]) }; };

class PlanRepository {
  constructor(db) { this.db = db; }
  async all({ onlyActive = false } = {}) { const rows = onlyActive ? await this.db.all('SELECT * FROM plans WHERE active = ? ORDER BY sort_order, id', [true]) : await this.db.all('SELECT * FROM plans ORDER BY sort_order, id'); return rows.map(mapPlan); }
  async byId(id) { return mapPlan(await this.db.get('SELECT * FROM plans WHERE id = ?', [id])); }
  async byCode(code) { return mapPlan(await this.db.get('SELECT * FROM plans WHERE code = ?', [code])); }
  insert(p) { return this.db.insert('INSERT INTO plans (code, name, description, price_monthly, currency, max_tables, max_staff, max_dishes, max_branches, features, active, highlight, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', [p.code, p.name, p.description || '', p.price_monthly, p.currency || 'PEN', p.max_tables ?? null, p.max_staff ?? null, p.max_dishes ?? null, p.max_branches ?? null, JSON.stringify(p.features || []), p.active !== false, !!p.highlight, p.sort_order || 0]); }
  async update(id, c) { const x = { ...c }; if (x.features) x.features = JSON.stringify(x.features); const { sql, vals } = setClause(x); await this.db.run(`UPDATE plans SET ${sql} WHERE id = ?`, [...vals, id]); }
  async count() { return (await this.db.get('SELECT COUNT(*) AS n FROM plans')).n; }
}
class TenantRepository extends RepositoryPort {
  constructor(db) { super(); this.db = db; }
  findById(tenantId, id) { return this.db.get('SELECT * FROM tenants WHERE id = ? AND id = ?', [tenantId, id]); }
  async save(tenantId, tenant) {
    if (tenant.id == null) return this.insert(tenant);
    if (Number(tenant.id) !== Number(tenantId)) throw new Error('TenantRepository.save cannot change tenant scope.');
    const { id, ...changes } = tenant;
    const { sql, vals } = setClause({ ...changes, updated_at: changes.updated_at || new Date().toISOString() });
    await this.db.run(`UPDATE tenants SET ${sql} WHERE id = ? AND id = ?`, [...vals, tenantId, id]);
    return id;
  }
  async delete(tenantId, id) {
    if (arguments.length === 1) return this.db.run('DELETE FROM tenants WHERE id = ?', [tenantId]);
    return this.db.run('DELETE FROM tenants WHERE id = ? AND id = ?', [tenantId, id]);
  }
  async existsById(tenantId, id) {
    return !!(await this.db.get('SELECT 1 AS ok FROM tenants WHERE id = ? AND id = ?', [tenantId, id]));
  }
  byId(id) { return this.db.get('SELECT * FROM tenants WHERE id = ?', [id]); }
  bySlug(slug) { return this.db.get('SELECT * FROM tenants WHERE slug = ?', [slug]); }
  insert(t) { return this.db.insert('INSERT INTO tenants (slug, name, status, plan_id, owner_name, owner_email, phone, city, trial_ends_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [t.slug, t.name, t.status, t.plan_id, t.owner_name, t.owner_email, t.phone ?? null, t.city ?? null, t.trial_ends_at, t.created_at, t.created_at]); }
  async update(id, c, at) { const { sql, vals } = setClause({ ...c, updated_at: at }); await this.db.run(`UPDATE tenants SET ${sql} WHERE id = ?`, [...vals, id]); }
  delete(id) { return this.db.run('DELETE FROM tenants WHERE id = ?', [id]); }
  async list({ status, q } = {}) {
    const where = []; const p = [];
    if (status) { where.push('t.status = ?'); p.push(status); }
    if (q) { where.push('(lower(t.name) LIKE ? OR lower(t.slug) LIKE ? OR lower(t.owner_email) LIKE ?)'); const like = `%${q.toLowerCase()}%`; p.push(like, like, like); }
    return this.db.all(`SELECT t.*, p.code AS plan_code, p.name AS plan_name, p.price_monthly FROM tenants t JOIN plans p ON p.id = t.plan_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.created_at DESC`, p);
  }
}
class SubscriptionRepository {
  constructor(db) { this.db = db; }
  insert(s) { return this.db.insert('INSERT INTO subscriptions (tenant_id, plan_id, status, period_start, period_end, amount, currency, created_at) VALUES (?,?,?,?,?,?,?,?)', [s.tenant_id, s.plan_id, s.status, s.period_start, s.period_end, s.amount, s.currency || 'PEN', s.created_at]); }
  current(tenantId) { return this.db.get('SELECT * FROM subscriptions WHERE tenant_id = ? ORDER BY id DESC LIMIT 1', [tenantId]); }
  async update(id, c) { const { sql, vals } = setClause(c); await this.db.run(`UPDATE subscriptions SET ${sql} WHERE id = ?`, [...vals, id]); }
}
class InvoiceRepository {
  constructor(db) { this.db = db; }
  async insert(i) {
    const id = await this.db.insert('INSERT INTO invoices (tenant_id, subscription_id, number, concept, amount, currency, status, issued_at, due_at) VALUES (?,?,?,?,?,?,?,?,?)', [i.tenant_id, i.subscription_id ?? null, 'tmp', i.concept, i.amount, i.currency || 'PEN', 'PENDING', i.issued_at, i.due_at]);
    await this.db.run('UPDATE invoices SET number = ? WHERE id = ?', [`ADS-${String(id).padStart(6, '0')}`, id]);
    return id;
  }
  async byId(id) { const r = await this.db.get('SELECT * FROM invoices WHERE id = ?', [id]); return r && { ...r, amount: Number(r.amount) }; }
  async listByTenant(tenantId) { return (await this.db.all('SELECT * FROM invoices WHERE tenant_id = ? ORDER BY id DESC LIMIT 50', [tenantId])).map((r) => ({ ...r, amount: Number(r.amount) })); }
  async listAll({ status } = {}) { return (await this.db.all(`SELECT i.*, t.name AS tenant_name, t.slug AS tenant_slug FROM invoices i JOIN tenants t ON t.id = i.tenant_id ${status ? 'WHERE i.status = ?' : ''} ORDER BY i.id DESC LIMIT 200`, status ? [status] : [])).map((r) => ({ ...r, amount: Number(r.amount) })); }
  async pendingFor(tenantId) { const r = await this.db.get('SELECT * FROM invoices WHERE tenant_id = ? AND status = ? ORDER BY id DESC LIMIT 1', [tenantId, 'PENDING']); return r && { ...r, amount: Number(r.amount) }; }
  async update(id, c) { const { sql, vals } = setClause(c); await this.db.run(`UPDATE invoices SET ${sql} WHERE id = ?`, [...vals, id]); }
}
class BrandingRepository {
  constructor(db) { this.db = db; }
  async get(tenantId) { return mapBranding(await this.db.get('SELECT * FROM branding WHERE tenant_id = ?', [tenantId])); }
  async upsert(tenantId, b, at) {
    const cols = ['display_name', 'tagline', 'logo_url', 'cover_url', 'theme_preset', 'primary_color', 'accent_color', 'surface_color', 'text_color', 'font_key', 'currency_symbol', 'tax_rate', 'welcome_message', 'timezone', 'modules'];
    const vals = cols.map((c) => (c === 'modules' ? JSON.stringify(b.modules || {}) : b[c] ?? null));
    await this.db.run(`INSERT INTO branding (tenant_id, ${cols.join(', ')}, updated_at) VALUES (?, ${cols.map(() => '?').join(', ')}, ?) ON CONFLICT (tenant_id) DO UPDATE SET ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = excluded.updated_at`, [tenantId, ...vals, at]);
  }
}
class SettingsRepository {
  constructor(db, defaults) { this.db = db; this.defaults = defaults; }
  async all() { const out = JSON.parse(JSON.stringify(this.defaults)); for (const r of await this.db.all('SELECT * FROM platform_settings')) out[r.key] = json(r.value, out[r.key]); return out; }
  async set(key, value, at) { await this.db.run('INSERT INTO platform_settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [key, JSON.stringify(value), at]); }
}
// Patrón Repository (RF20/RF23/RNF11): operaciones del puerto siempre acotan por tenant_id.
class BranchRepository extends RepositoryPort {
  constructor(db) { super(); this.db = db; }
  findById(tenantId, id) { return this.db.get('SELECT * FROM branches WHERE tenant_id=? AND id=?', [tenantId, id]); }
  async save(tenantId, branch) {
    const at = branch.updated_at || branch.created_at || new Date().toISOString();
    if (branch.id != null) {
      const changes = Object.fromEntries(Object.entries(branch).filter(([key]) => ['name', 'code', 'address', 'active'].includes(key)));
      await this.update(tenantId, branch.id, changes, at);
      return branch.id;
    }
    return this.insert(tenantId, branch, branch.created_at || at);
  }
  list(tenantId) { return this.db.all('SELECT * FROM branches WHERE tenant_id=? ORDER BY id', [tenantId]); }
  insert(tenantId, b, at) { return this.db.insert('INSERT INTO branches (tenant_id,name,code,address,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?)', [tenantId, b.name, b.code, b.address || null, true, at, at]); }
  async update(tenantId, id, c, at) {
    const cols = Object.keys(c);
    if (!cols.length) return;
    await this.db.run(`UPDATE branches SET ${cols.map((k) => `${k}=?`).join(',')}, updated_at=? WHERE tenant_id=? AND id=?`, [...cols.map((k) => c[k]), at, tenantId, id]);
  }
  async count(tenantId) { return (await this.db.get('SELECT COUNT(*) AS n FROM branches WHERE tenant_id=? AND active=?', [tenantId, true])).n; }
  async existsById(tenantId, id) { return !!(await this.db.get('SELECT 1 AS ok FROM branches WHERE tenant_id=? AND id=?', [tenantId, id])); }
  delete(tenantId, id) { return this.db.run('DELETE FROM branches WHERE tenant_id=? AND id=?', [tenantId, id]); }
}
class ExportRepository {
  constructor(db) { this.db = db; }
  save(r) { return this.db.run('INSERT INTO export_requests (token,tenant_id,payload,expires_at,created_at) VALUES (?,?,?,?,?)', [r.token, r.tenantId, JSON.stringify(r.payload), r.expiresAt, r.createdAt]); }
  async get(token) {
    const r = await this.db.get('SELECT * FROM export_requests WHERE token=?', [token]);
    if (!r) return null;
    let payload = r.payload;
    if (typeof payload === 'string') { try { payload = JSON.parse(payload); } catch {} }
    return { ...r, payload };
  }
}
module.exports = { PlanRepository, TenantRepository, SubscriptionRepository, InvoiceRepository, BrandingRepository, SettingsRepository, BranchRepository, ExportRepository };
