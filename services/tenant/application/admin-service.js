'use strict';
const { E } = require('../../../packages/kit');
const { Tenant } = require('../domain/tenant-aggregate');
const { FEATURES } = require('../domain/plans');
const { planView, invoiceView } = require('./tenant-service');

// Casos de uso del panel de superadmin.
class AdminService {
  constructor(d) { Object.assign(this, d); }
  now() { return this.clock().toISOString(); }

  async stats() {
    const all = await this.tenants.list();
    const byStatus = {}; const byPlan = {};
    let mrr = 0; let mrrTrial = 0;
    for (const t of all) {
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
      if (t.status !== 'CANCELLED') byPlan[t.plan_name] = (byPlan[t.plan_name] || 0) + 1;
      if (t.status === 'ACTIVE') mrr += Number(t.price_monthly);
      if (t.status === 'TRIAL') mrrTrial += Number(t.price_monthly);
    }
    const now = Date.now();
    const weeks = Array.from({ length: 8 }, (_, i) => ({ weekStart: new Date(now - (7 - i) * 7 * 86_400_000).toISOString().slice(0, 10), signups: 0 }));
    for (const t of all) { const age = Math.floor((now - new Date(t.created_at)) / (7 * 86_400_000)); if (age >= 0 && age < 8) weeks[7 - age].signups++; }
    const pending = await this.invoices.listAll({ status: 'PENDING' });
    const trialEndingSoon = all.filter((t) => t.status === 'TRIAL' && new Date(t.trial_ends_at) - now < 3 * 86_400_000).map((t) => ({ id: t.id, name: t.name, slug: t.slug, trialEndsAt: t.trial_ends_at }));
    return { totals: { tenants: all.length, active: byStatus.ACTIVE || 0, trial: byStatus.TRIAL || 0, suspended: byStatus.SUSPENDED || 0, cancelled: byStatus.CANCELLED || 0 }, mrr, mrrPotentialFromTrials: mrrTrial, byPlan, signupsByWeek: weeks, pendingInvoices: { count: pending.length, amount: pending.reduce((s, i) => s + i.amount, 0) }, trialEndingSoon };
  }

  async listTenants(filter) {
    return (await this.tenants.list(filter)).map((t) => ({ id: t.id, slug: t.slug, name: t.name, status: t.status, plan: t.plan_code, planName: t.plan_name, priceMonthly: Number(t.price_monthly), ownerName: t.owner_name, ownerEmail: t.owner_email, city: t.city, trialEndsAt: t.trial_ends_at, suspendReason: t.suspend_reason, createdAt: t.created_at }));
  }

  async patchTenant(id, patch, actor) {
    const row = await this.tenants.byId(id);
    if (!row) throw E.notFound('Restaurante no encontrado.');
    const tenant = Tenant.fromRows(row);
    const { trialEndsAt } = tenant.applyAdminPatch(patch, this.now());
    const changes = tenant.pullChanges();
    if (trialEndsAt) {
      const sub = await this.subs.current(id);
      if (sub && sub.status === 'TRIAL') await this.subs.update(sub.id, { period_end: trialEndsAt });
    }
    if (Object.keys(changes).length) {
      await this.tenants.update(id, changes, this.now());
      tenant.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: id, actor, data: e.data }));
    }
    return this.tenantService.tenantView(id);
  }

  // ---- Planes ----
  async listPlans() { return (await this.plans.all()).map(planView); }
  featureCatalog() { return FEATURES; }
  async createPlan(p, actor) {
    if (await this.plans.byCode(p.code)) throw E.conflict('Ya existe un plan con ese código.');
    const id = await this.plans.insert(p);
    this.events.publish('plan.created', { actor, data: { code: p.code } });
    return planView(await this.plans.byId(id));
  }
  async updatePlan(id, c, actor) {
    const p = await this.plans.byId(id);
    if (!p) throw E.notFound('Plan no encontrado.');
    await this.plans.update(id, c);
    this.events.publish('plan.updated', { actor, data: { code: p.code, fields: Object.keys(c) } });
    return planView(await this.plans.byId(id));
  }

  // ---- Facturas y ajustes ----
  async listInvoices(filter) { return (await this.invoices.listAll(filter)).map((i) => ({ ...invoiceView(i), tenantName: i.tenant_name, tenantSlug: i.tenant_slug, tenantId: i.tenant_id })); }
  async getSettings() { return this.settings.all(); }
  async updateSettings(patch, actor) {
    const keys = ['brand', 'announcement', 'maintenance', 'trialDays', 'graceDays', 'signupsOpen'];
    for (const k of Object.keys(patch)) {
      if (!keys.includes(k)) throw E.badRequest(`Ajuste desconocido: ${k}.`);
      const current = (await this.settings.all())[k];
      const value = current && typeof current === 'object' && !Array.isArray(current) ? { ...current, ...patch[k] } : patch[k];
      await this.settings.set(k, value, this.now());
    }
    this.events.publish('platform.settings_updated', { actor, data: { keys: Object.keys(patch) } });
    return this.settings.all();
  }
}
module.exports = { AdminService };
