'use strict';
const { E } = require('../../../packages/kit');
const T = require('./tenant');

const branchCode = (b) => String(b.code || b.name).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  .replace(/[^A-Z0-9]+/g, '-').replace(/^[-]+|[-]+$/g, '').slice(0, 20);

// Entidad dentro del agregado Tenant: una sede del restaurante.
class Branch {
  #row;
  constructor(row) { this.#row = { ...row }; }
  get id() { return this.#row.id; }
  toRow() { return { ...this.#row }; }
  apply(patch) { Object.assign(this.#row, patch); return patch; }
}

// Patrón DDD Aggregate (Tenants): Tenant es la raíz de un restaurante cliente. Protege el alta
// (altas abiertas, plan disponible, dirección válida y libre), el ciclo de vida (transiciones de
// estado, motivo de suspensión, ampliación de prueba) y sus sucursales (límite del plan, código normalizado).
class Tenant {
  #row;
  #branches;
  #changes = {};
  #pendingEvents = [];

  constructor(row, branchRows = []) {
    this.#row = { ...row };
    this.#branches = branchRows.map((b) => new Branch(b));
  }

  static fromRows(row, branchRows = []) { return new Tenant(row, branchRows); }

  // Alta de un restaurante. `slugTaken` lo informa el repositorio (la unicidad es global).
  static register({ plan, restaurant, owner, settings, now, slugTaken }) {
    if (!settings.signupsOpen) throw E.forbidden('Por ahora no estamos aceptando altas nuevas. Escríbenos a soporte.');
    if (!plan || !plan.active) throw E.badRequest('Ese plan no está disponible.');
    T.assertSlug(restaurant.slug);
    if (slugTaken) throw E.conflict('Esa dirección ya está en uso. Prueba con otra.');
    const trialEnds = T.addDays(now, settings.trialDays);
    const tenant = new Tenant({
      slug: restaurant.slug, name: restaurant.name, status: 'TRIAL', plan_id: plan.id,
      owner_name: owner.name, owner_email: owner.email, phone: restaurant.phone, city: restaurant.city,
      trial_ends_at: trialEnds, created_at: now,
    });
    tenant.#raise('tenant.registered', { slug: restaurant.slug, plan: plan.code });
    return tenant;
  }

  get id() { return this.#row.id; }
  get status() { return this.#row.status; }
  get trialEndsAt() { return this.#row.trial_ends_at; }
  get isOperational() { return T.ACTIVE_STATUSES.includes(this.#row.status); }

  #raise(type, data) { this.#pendingEvents.push({ type, data }); }
  #apply(patch) { Object.assign(this.#row, patch); Object.assign(this.#changes, patch); }

  changeStatus(to, reason) {
    if (to === this.status) return false;
    T.assertTransition(this.status, to);
    const from = this.status;
    this.#apply({ status: to, suspend_reason: to === 'SUSPENDED' ? (reason || 'MANUAL') : null });
    this.#raise('tenant.status_changed', { from, to, reason });
    return true;
  }

  // La prueba se extiende desde hoy si ya venció; reactivar una cuenta suspendida solo ocurre
  // cuando no se pidió también un cambio de estado explícito.
  extendTrial(days, now, { statusAlsoChanged = false } = {}) {
    const base = new Date(this.trialEndsAt) > new Date(now) ? this.trialEndsAt : now;
    const trialEndsAt = T.addDays(base, days);
    this.#apply({ trial_ends_at: trialEndsAt });
    if (this.status === 'SUSPENDED' && !statusAlsoChanged) {
      this.#apply({ status: 'TRIAL', suspend_reason: null });
      this.#raise('tenant.status_changed', { from: 'SUSPENDED', to: 'TRIAL', reason: undefined });
    }
    return trialEndsAt;
  }

  // Actualización desde el panel de superadmin; devuelve la nueva fecha de prueba si cambió.
  applyAdminPatch({ status, notes, extendTrialDays, reason }, now) {
    const statusChanged = status ? this.changeStatus(status, reason) : false;
    if (typeof notes === 'string') this.#apply({ notes: notes.slice(0, 1000) });
    let trialEndsAt = null;
    if (extendTrialDays) trialEndsAt = this.extendTrial(extendTrialDays, now, { statusAlsoChanged: statusChanged });
    return { trialEndsAt };
  }

  // ----- Sucursales (entidades del agregado) -----
  // El límite del plan cuenta solo las sedes activas.
  get branchCount() { return this.#branches.filter((b) => b.toRow().active).length; }

  addBranch(b, { maxBranches }) {
    if (maxBranches != null && this.branchCount >= maxBranches) throw E.planLimit(`Tu plan permite hasta ${maxBranches} sedes.`);
    const code = branchCode(b);
    const branch = { ...b, code };
    this.#raise('branch.created', { name: b.name });
    return branch;
  }

  updateBranch(id, patch) {
    const branch = this.#branches.find((x) => Number(x.id) === Number(id));
    if (!branch) throw E.notFound('No se encontró esa sucursal.');
    this.#raise('branch.updated', { branchId: branch.id, fields: Object.keys(patch) });
    return branch.apply(patch);
  }

  toRow() { return { ...this.#row }; }
  pullChanges() { const c = this.#changes; this.#changes = {}; return c; }
  pullEvents() { const e = this.#pendingEvents; this.#pendingEvents = []; return e; }
}

module.exports = { Tenant, Branch, branchCode };
