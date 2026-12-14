'use strict';
const { json } = require('../../../packages/kit');
const { RepositoryPort } = require('../application/ports');
const setClause = (c) => { const cols = Object.keys(c); return { sql: cols.map((k) => `${k} = ?`).join(', '), vals: cols.map((k) => c[k]) }; };
// Patrón Repository (RF21): CRUD del ticket limita cada operación del puerto por tenant_id.
class TicketRepository extends RepositoryPort {
  constructor(db) { super(); this.db = db; }
  findById(tenantId, id) { return this.db.get('SELECT * FROM tickets WHERE tenant_id = ? AND id = ?', [tenantId, id]); }
  async save(tenantId, ticket) {
    if (ticket.id == null) return this.insert({ ...ticket, tenant_id: tenantId, at: ticket.created_at || ticket.at || new Date().toISOString() });
    const allowed = new Set(['subject', 'category', 'status', 'priority', 'assigned_to', 'last_author_role', 'updated_at']);
    const changes = Object.fromEntries(Object.entries(ticket).filter(([key]) => allowed.has(key)));
    const cols = Object.keys(changes);
    if (cols.length) await this.db.run(`UPDATE tickets SET ${cols.map((key) => `${key} = ?`).join(', ')} WHERE tenant_id = ? AND id = ?`, [...cols.map((key) => changes[key]), tenantId, ticket.id]);
    return ticket.id;
  }
  async delete(tenantId, id) { return this.db.run('DELETE FROM tickets WHERE tenant_id = ? AND id = ?', [tenantId, id]); }
  async existsById(tenantId, id) { return !!(await this.db.get('SELECT 1 AS ok FROM tickets WHERE tenant_id = ? AND id = ?', [tenantId, id])); }
  insert(t) { return this.db.insert('INSERT INTO tickets (tenant_id, tenant_slug, subject, category, status, priority, created_by_name, created_at, updated_at, last_author_role) VALUES (?,?,?,?,?,?,?,?,?,?)', [t.tenant_id, t.tenant_slug, t.subject, t.category, 'OPEN', t.priority, t.created_by_name, t.at, t.at, t.author_role]); }
  byId(id) { return this.db.get('SELECT * FROM tickets WHERE id = ?', [id]); }
  async update(id, c, at) { const { sql, vals } = setClause({ ...c, updated_at: at }); await this.db.run(`UPDATE tickets SET ${sql} WHERE id = ?`, [...vals, id]); }
  addMessage(m) { return this.db.insert('INSERT INTO ticket_messages (ticket_id, author_name, author_role, body, internal, created_at) VALUES (?,?,?,?,?,?)', [m.ticket_id, m.author_name, m.author_role, m.body, !!m.internal, m.at]); }
  async messages(ticketId, { includeInternal }) {
    const rows = await this.db.all(`SELECT * FROM ticket_messages WHERE ticket_id = ? ${includeInternal ? '' : 'AND internal = ?'} ORDER BY id`, includeInternal ? [ticketId] : [ticketId, false]);
    return rows.map((r) => ({ id: r.id, authorName: r.author_name, authorRole: r.author_role, body: r.body, internal: !!r.internal, createdAt: r.created_at }));
  }
  list({ tenantId, status, q } = {}) {
    const where = []; const p = [];
    if (tenantId) { where.push('tenant_id = ?'); p.push(tenantId); }
    if (status) { where.push('status = ?'); p.push(status); }
    if (q) { where.push('(lower(subject) LIKE ? OR lower(tenant_slug) LIKE ?)'); p.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`); }
    return this.db.all(`SELECT * FROM tickets ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC LIMIT 200`, p);
  }
  async countByStatus() { const o = {}; for (const r of await this.db.all('SELECT status, COUNT(*) AS n FROM tickets GROUP BY status')) o[r.status] = r.n; return o; }
}
class EventRepository {
  constructor(db) { this.db = db; }
  insert(e, at) { return this.db.insert('INSERT INTO events (source, type, tenant_id, actor, data, created_at) VALUES (?,?,?,?,?,?)', [e.source, e.type, e.tenantId ?? null, e.actor ?? null, JSON.stringify(e.data || {}), at]); }
  async list({ tenantId, type, since, limit = 100 } = {}) {
    const where = []; const p = [];
    if (tenantId) { where.push('tenant_id = ?'); p.push(tenantId); }
    if (type) { where.push('type LIKE ?'); p.push(`${type}%`); }
    if (since) { where.push('created_at >= ?'); p.push(since); }
    const safeLimit = Math.max(1, Math.min(5000, Math.floor(Number(limit) || 100)));
    p.push(safeLimit);
    const rows = await this.db.all(`SELECT * FROM events ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`, p);
    return rows.map((r) => ({ id: r.id, source: r.source, type: r.type, tenantId: r.tenant_id, actor: r.actor, data: json(r.data, {}), createdAt: r.created_at }));
  }
  prune(before) { return this.db.run('DELETE FROM events WHERE created_at < ?', [before]); }
}
class HealthRepository {
  constructor(db) { this.db = db; }
  insert(h) { return this.db.insert('INSERT INTO health_checks (service, status, latency_ms, detail, checked_at) VALUES (?,?,?,?,?)', [h.service, h.status, h.latencyMs, h.detail ?? null, h.at]); }
  recent(service, n = 60) { return this.db.all('SELECT * FROM health_checks WHERE service = ? ORDER BY id DESC LIMIT ?', [service, n]); }
  prune(before) { return this.db.run('DELETE FROM health_checks WHERE checked_at < ?', [before]); }
}
module.exports = { TicketRepository, EventRepository, HealthRepository };
