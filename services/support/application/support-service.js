'use strict';
const { E } = require('../../../packages/kit');
const { Ticket } = require('../domain/ticket-aggregate');

const ticketView = (t) => ({ id: t.id, tenantId: t.tenant_id, tenantSlug: t.tenant_slug, subject: t.subject, category: t.category, status: t.status, priority: t.priority, createdBy: t.created_by_name, assignedTo: t.assigned_to, createdAt: t.created_at, updatedAt: t.updated_at, lastAuthorRole: t.last_author_role });

class SupportService {
  constructor({ tickets, events, entitlements, clock = () => new Date() }) { Object.assign(this, { tickets, events, entitlements, clock }); }
  now() { return this.clock().toISOString(); }

  // ----- Tickets del restaurante -----
  async createTicket(user, { subject, body, category }) {
    const ent = await this.entitlements.forTenant(user.tenantId).catch(() => ({ features: [] }));
    const priority = ent.features.includes('priority_support') ? 'HIGH' : 'NORMAL';
    const at = this.now();
    const ticket = Ticket.open({ tenantId: user.tenantId, tenantSlug: user.tenantSlug, subject, category, priority, user, body, at });
    const id = await this.tickets.db.tx(async () => {
      const tid = await this.tickets.insert({ ...ticket.toRow(), author_role: user.role, at });
      for (const m of ticket.pullMessages()) await this.tickets.addMessage({ ...m, ticket_id: tid });
      return tid;
    });
    await this.#publish(ticket, user, { ticketId: id });
    return this.getForTenant(user, id);
  }
  // Los eventos de dominio que levanta el agregado se guardan en la bitácora de soporte.
  async #publish(ticket, user, extra = {}) {
    for (const e of ticket.pullEvents()) {
      await this.events.insert({ source: 'support', type: e.type, tenantId: ticket.tenantId, actor: user.name, data: { ...extra, ...e.data } }, this.now());
    }
  }
  async #load(id) {
    const row = await this.tickets.byId(Number(id));
    if (!row) return null;
    return Ticket.fromRow(row);
  }
  async #persist(ticket, at) {
    const changes = ticket.pullChanges();
    if (Object.keys(changes).length) await this.tickets.update(ticket.id, changes, at);
    for (const m of ticket.pullMessages()) await this.tickets.addMessage({ ...m, ticket_id: ticket.id });
  }
  async listForTenant(user) { return (await this.tickets.list({ tenantId: user.tenantId })).map(ticketView); }
  async getForTenant(user, id) {
    const t = await this.tickets.byId(Number(id));
    if (!t || t.tenant_id !== user.tenantId) throw E.notFound('No encontramos ese ticket.');
    return { ...ticketView(t), messages: await this.tickets.messages(t.id, { includeInternal: false }) };
  }
  async replyAsTenant(user, id, body) {
    const ticket = await this.#load(id);
    if (!ticket) throw E.notFound('No encontramos ese ticket.');
    ticket.assertBelongsTo(user.tenantId);
    const at = this.now();
    ticket.replyAsCustomer(user, body, at);
    await this.#persist(ticket, at);
    return this.getForTenant(user, ticket.id);
  }

  // ----- Panel de superadmin -----
  async adminList(filter) { return { tickets: (await this.tickets.list(filter)).map(ticketView), counts: await this.tickets.countByStatus() }; }
  async adminGet(id) {
    const t = await this.tickets.byId(Number(id));
    if (!t) throw E.notFound('Ticket no encontrado.');
    return { ...ticketView(t), messages: await this.tickets.messages(t.id, { includeInternal: true }) };
  }
  async adminReply(user, id, { body, internal }) {
    const ticket = await this.#load(id);
    if (!ticket) throw E.notFound('Ticket no encontrado.');
    const at = this.now();
    ticket.replyAsSupport(user, { body, internal }, at);
    await this.#persist(ticket, at);
    return this.adminGet(ticket.id);
  }
  async adminUpdate(user, id, { status, priority, assignedTo }) {
    const ticket = await this.#load(id);
    if (!ticket) throw E.notFound('Ticket no encontrado.');
    const at = this.now();
    ticket.update({ status, priority, assignedTo }, at);
    await this.#persist(ticket, at);
    await this.#publish(ticket, user);
    return this.adminGet(ticket.id);
  }

  // ----- Bitácora y métricas -----
  record(e) { return this.events.insert(e, this.now()); }
  listEvents(f) { return this.events.list(f); }

  async metrics() {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
    const rows = await this.events.list({ since, limit: 5000 });
    const last24h = {}; const tenants = new Map();
    for (const e of rows) {
      if (e.createdAt >= dayAgo) last24h[e.type] = (last24h[e.type] || 0) + 1;
      if (!e.tenantId) continue;
      const t = tenants.get(e.tenantId) || { tenantId: e.tenantId, orders7d: 0, sales7d: 0, logins7d: 0, lastActivity: e.createdAt };
      if (e.type === 'order.created') t.orders7d++;
      if (e.type === 'order.paid') t.sales7d += Number(e.data.total || 0);
      if (e.type === 'auth.login') t.logins7d++;
      if (e.createdAt > t.lastActivity) t.lastActivity = e.createdAt;
      tenants.set(e.tenantId, t);
    }
    const ranking = [...tenants.values()].sort((a, b) => b.sales7d - a.sales7d || b.orders7d - a.orders7d).slice(0, 20).map((t) => ({ ...t, sales7d: Math.round(t.sales7d * 100) / 100 }));
    return { last24h, ranking, tickets: await this.tickets.countByStatus(), failedLogins24h: last24h['auth.login_failed'] || 0, lockouts24h: last24h['auth.locked'] || 0 };
  }
}
module.exports = { SupportService };
