'use strict';
const { E } = require('../../../packages/kit');
const D = require('./tickets');

// Patrón DDD Aggregate (Soporte): Ticket es la raíz; sus mensajes solo se agregan a través de ella.
// Protege las invariantes: transiciones de estado válidas, tickets cerrados sin respuestas del cliente,
// notas internas que no reabren la conversación y asignación automática al primer agente que responde.
class Ticket {
  #row;
  #messages;
  #changes = {};
  #newMessages = [];
  #pendingEvents = [];

  constructor(row, messages = []) {
    this.#row = { ...row };
    this.#messages = messages.map((m) => ({ ...m }));
  }

  static open({ tenantId, tenantSlug, subject, category, priority, user, body, at }) {
    if (!D.CATEGORIES.includes(category)) throw E.badRequest('La categoría del ticket no es válida.');
    if (!D.PRIORITIES.includes(priority)) throw E.badRequest('La prioridad del ticket no es válida.');
    const ticket = new Ticket({
      tenant_id: tenantId, tenant_slug: tenantSlug, subject, category, priority, status: 'OPEN',
      created_by_name: user.name, last_author_role: user.role, created_at: at, updated_at: at,
    });
    ticket.#newMessages.push({ author_name: user.name, author_role: user.role, body, internal: false, at });
    ticket.#raise('ticket.created', { priority });
    return ticket;
  }

  static fromRow(row, messages = []) { return new Ticket(row, messages); }

  get id() { return this.#row.id; }
  get status() { return this.#row.status; }
  get tenantId() { return this.#row.tenant_id; }

  #raise(type, data) { this.#pendingEvents.push({ type, data }); }
  #set(patch, at) { Object.assign(this.#row, patch); Object.assign(this.#changes, patch, { updated_at: at }); }

  // Un restaurante solo ve y modifica sus propios tickets.
  assertBelongsTo(tenantId) {
    if (this.#row.tenant_id !== tenantId) throw E.notFound('No encontramos ese ticket.');
    return this;
  }

  replyAsCustomer(user, body, at) {
    if (this.status === 'CLOSED') throw E.conflict('Este ticket está cerrado. Abre uno nuevo si necesitas más ayuda.');
    const message = { author_name: user.name, author_role: user.role, body, internal: false, at };
    this.#newMessages.push(message);
    this.#set({ status: D.statusAfterCustomerReply(this.status), last_author_role: user.role }, at);
    return message;
  }

  replyAsSupport(user, { body, internal = false }, at) {
    const message = { author_name: user.name, author_role: 'SUPERADMIN', body, internal: !!internal, at };
    this.#newMessages.push(message);
    // Una nota interna no cambia el estado ni cuenta como respuesta al cliente.
    if (!internal) this.#set({ status: D.statusAfterSupportReply(this.status), last_author_role: 'SUPERADMIN', assigned_to: this.#row.assigned_to || user.name }, at);
    return message;
  }

  update({ status, priority, assignedTo }, at) {
    const patch = {};
    if (status) { D.assertTransition(this.status, status); patch.status = status; }
    if (priority) {
      if (!D.PRIORITIES.includes(priority)) throw E.badRequest('La prioridad del ticket no es válida.');
      patch.priority = priority;
    }
    if (assignedTo !== undefined) patch.assigned_to = assignedTo || null;
    if (!Object.keys(patch).length) return patch;
    this.#set(patch, at);
    this.#raise('ticket.updated', { ticketId: this.id, ...patch });
    return patch;
  }

  toRow() { return { ...this.#row }; }
  // Cambios pendientes de persistir (solo columnas modificables) y mensajes nuevos.
  pullChanges() { const c = this.#changes; this.#changes = {}; return c; }
  pullMessages() { const m = this.#newMessages; this.#newMessages = []; return m; }
  pullEvents() { const e = this.#pendingEvents; this.#pendingEvents = []; return e; }
}

module.exports = { Ticket };
