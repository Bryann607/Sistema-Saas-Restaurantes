'use strict';
const { E } = require('../../../packages/kit');
const T = require('../domain/tenant');
const B = require('../domain/branding');
const { entitlementsOf } = require('../domain/plans');
const { Subscription } = require('../domain/subscription');
const { Tenant } = require('../domain/tenant-aggregate');
const { PUBLIC_KEYS } = require('../domain/settings');
const { randomUUID } = require('node:crypto');

const publicTenant = (t, b) => ({ id: t.id, slug: t.slug, name: t.name, status: t.status, branding: B.toPublic(b) });
const PALETTE_FIELDS = new Set(['themePreset', 'primaryColor', 'accentColor', 'surfaceColor', 'textColor']);
const invoiceView = (i) => ({ id: i.id, number: i.number, concept: i.concept, amount: i.amount, currency: i.currency, status: i.status, issuedAt: i.issued_at, dueAt: i.due_at, paidAt: i.paid_at, method: i.method });
const planView = (p) => ({ id: p.id, code: p.code, name: p.name, description: p.description, priceMonthly: p.price_monthly, currency: p.currency, limits: { maxTables: p.max_tables, maxStaff: p.max_staff, maxDishes: p.max_dishes, maxBranches: p.max_branches }, features: p.features, active: p.active, highlight: p.highlight });

class TenantService {
  constructor(d) { Object.assign(this, d); } // plans, tenants, subs, invoices, branding, settings, identity, restaurant, usage, events, clock

  now() { return this.clock().toISOString(); }
  async branches(tenantId) { return this.branchesRepository ? this.branchesRepository.list(tenantId) : this.branches.list(tenantId); }
  async #loadTenant(tenantId) {
    const row = await this.tenants.byId(tenantId);
    if (!row) throw E.notFound('Restaurante no encontrado.');
    return Tenant.fromRows(row, await this.branches.list(tenantId));
  }
  async createBranch(tenantId, b, actor) {
    const ent = await this.entitlements(tenantId);
    const tenant = await this.#loadTenant(tenantId);
    const branch = tenant.addBranch(b, { maxBranches: ent.limits.maxBranches });
    const id = await this.branches.insert(tenantId, branch, this.now());
    tenant.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId, actor, data: { branchId: id, ...e.data } }));
    return this.branches.findById(tenantId, id);
  }
  async updateBranch(tenantId, id, patch, actor) {
    const tenant = await this.#loadTenant(tenantId);
    const changes = tenant.updateBranch(id, patch);
    await this.branches.update(tenantId, id, changes, this.now());
    tenant.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId, actor, data: e.data }));
    return this.branches.findById(tenantId, id);
  }
  async closeService(tenantId, actor) {
    const tenant = await this.tenants.byId(tenantId);
    if (!tenant) throw E.notFound('Restaurante no encontrado.');
    const sub = await this.subs.current(tenantId);
    const aggregate = Subscription.fromRows(sub, tenant);
    aggregate.close();
    const rows = aggregate.toRows();
    await this.tenants.update(tenantId, { status: rows.tenant.status, suspend_reason: rows.tenant.suspend_reason }, this.now());
    if (rows.subscription) await this.subs.update(rows.subscription.id, { status: rows.subscription.status });
    this.events.publish('tenant.closed', { tenantId, actor, data: { reason: 'Cierre solicitado por el administrador' } });
    return { status: 'CANCELLED', subscriptionStatus: 'cancelada' };
  }
  async createExport(tenantId, actor) {
    const now = new Date();
    const view = await this.tenantView(tenantId);
    const payload = {
      tenant: view.tenant,
      plan: view.plan,
      subscription: view.subscription,
      branding: view.branding,
      branches: await this.branches.list(tenantId),
      invoices: view.invoices,
      exportedAt: now.toISOString(),
    };
    const token = randomUUID();
    const expiresAt = new Date(now.getTime() + 24 * 3600_000).toISOString();
    await this.exports.save({ token, tenantId, payload, expiresAt, createdAt: now.toISOString() });
    this.events.publish('tenant.export_requested', { tenantId, actor, data: { expiresAt } });
    return { url: `/api/tenants/exports/${token}`, expiresAt };
  }
  async getExport(token) {
    const r = await this.exports.get(token);
    if (!r) throw E.notFound('El enlace de exportación no existe.');
    if (new Date(r.expires_at) <= new Date()) throw E.unprocessable('El enlace de exportación expiró.');
    return r.payload;
  }

  // ---------- Datos públicos ----------
  async platform() { const s = await this.settings.all(); return Object.fromEntries(PUBLIC_KEYS.map((k) => [k, s[k]])); }
  async publicPlans() { return (await this.plans.all({ onlyActive: true })).map(planView); }
  async slugAvailable(slug) {
    try { T.assertSlug(slug); } catch (e) { return { available: false, reason: e.message }; }
    return { available: !(await this.tenants.bySlug(slug)), reason: null };
  }
  async publicTenant(slug) {
    const t = await this.tenants.bySlug(slug);
    if (!t) throw E.notFound('No existe un restaurante con esa dirección.');
    return publicTenant(t, await this.branding.get(t.id));
  }

  // ---------- Alta de un restaurante (saga con compensación) ----------
  async register({ planCode, restaurant, owner, branding = {}, template = 'luxury' }) {
    const settings = await this.settings.all();
    const plan = await this.plans.byCode(planCode);
    const now = this.now();
    const slugTaken = !!(await this.tenants.bySlug(String(restaurant.slug)));
    const aggregate = Tenant.register({ plan, restaurant, owner, settings, now, slugTaken });
    const trialEnds = aggregate.trialEndsAt;
    const base = B.defaults(restaurant.name, branding.themePreset);
    const custom = Object.keys(branding).length ? B.applyPatch(base, { ...branding, displayName: branding.displayName || restaurant.name }, plan.features) : {};

    const tenantId = await this.tenants.db.tx(async () => {
      const id = await this.tenants.insert(aggregate.toRow());
      const subscription = Subscription.create({ tenant_id: id, plan_id: plan.id, status: 'TRIAL', period_start: now, period_end: trialEnds, amount: plan.price_monthly, currency: plan.currency, created_at: now }, { id, status: 'TRIAL', plan_id: plan.id });
      await this.subs.insert(subscription.toRows().subscription);
      await this.branding.upsert(id, { ...base, ...custom }, now);
      return id;
    });
    try {
      await this.identity.createOwner({ tenantId, name: owner.name, email: owner.email, password: owner.password });
      await this.restaurant.bootstrap({ tenantId, template });
    } catch (err) {
      // Compensación: si falla algún paso remoto no dejamos un restaurante a medias.
      await Promise.allSettled([this.identity.purge(tenantId), this.restaurant.purge(tenantId)]);
      await this.tenants.delete(tenantId);
      throw err;
    }
    aggregate.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId, actor: owner.email, data: { ...e.data, template } }));
    return { tenant: publicTenant(await this.tenants.byId(tenantId), await this.branding.get(tenantId)), trialEndsAt: trialEnds, loginPath: `/app/${restaurant.slug}` };
  }

  // ---------- Vista del dueño ----------
  async entitlements(tenantId) {
    const t = await this.tenants.byId(tenantId);
    if (!t) throw E.notFound('Restaurante no encontrado.');
    const b = await this.branding.get(tenantId);
    return { ...entitlementsOf(await this.plans.byId(t.plan_id), t), config: { displayName: b.display_name, taxRate: Number(b.tax_rate), currencySymbol: b.currency_symbol, timezone: b.timezone, modules: b.modules } };
  }
  async tenantView(tenantId, { withUsage = true } = {}) {
    const t = await this.tenants.byId(tenantId);
    if (!t) throw E.notFound('Restaurante no encontrado.');
    const plan = await this.plans.byId(t.plan_id);
    const sub = await this.subs.current(tenantId);
    return {
      tenant: { id: t.id, slug: t.slug, name: t.name, status: t.status, ownerName: t.owner_name, ownerEmail: t.owner_email, phone: t.phone, city: t.city, notes: t.notes, suspendReason: t.suspend_reason, trialEndsAt: t.trial_ends_at, createdAt: t.created_at },
      plan: planView(plan), subscription: sub && { status: sub.status, periodStart: sub.period_start, periodEnd: sub.period_end, amount: Number(sub.amount) },
      entitlements: entitlementsOf(plan, t), branding: B.toPublic(await this.branding.get(tenantId)),
      invoices: (await this.invoices.listByTenant(tenantId)).map(invoiceView),
      usage: withUsage ? await this.usage.of(tenantId) : null,
    };
  }
  async updateBranding(tenantId, patch, { force = false, actor } = {}) {
    const t = await this.tenants.byId(tenantId);
    if (!t) throw E.notFound('Restaurante no encontrado.');
    if (!force && Object.keys(patch).some((field) => PALETTE_FIELDS.has(field))) {
      const subscription = await this.subs.current(tenantId);
      if (subscription?.status !== 'ACTIVE') throw E.planLimit('Podrás personalizar la paleta de colores después de pagar el plan.');
    }
    const plan = await this.plans.byId(t.plan_id);
    const current = await this.branding.get(tenantId);
    const changes = B.applyPatch(current, patch, plan.features, { force });
    await this.branding.upsert(tenantId, { ...current, ...changes }, this.now());
    this.events.publish('branding.updated', { tenantId, actor, data: { fields: Object.keys(patch) } });
    return B.toPublic(await this.branding.get(tenantId));
  }
  async changePlan(tenantId, planCode, { force = false, actor } = {}) {
    const t = await this.tenants.byId(tenantId);
    const plan = await this.plans.byCode(planCode);
    if (!plan || !plan.active) throw E.badRequest('Ese plan no está disponible.');
    if (plan.id === t.plan_id) return this.tenantView(tenantId);
    const sub = await this.subs.current(tenantId);
    const aggregate = Subscription.fromRows(sub, t);
    const usage = force ? null : await this.usage.of(tenantId);
    if (!aggregate.changePlan(plan, usage, { force })) return this.tenantView(tenantId);
    const rows = aggregate.toRows();
    await this.tenants.update(tenantId, { plan_id: rows.tenant.plan_id }, this.now());
    if (rows.subscription) await this.subs.update(rows.subscription.id, { plan_id: rows.subscription.plan_id, amount: rows.subscription.amount });
    this.events.publish('plan.changed', { tenantId, actor, data: { to: plan.code } });
    return this.tenantView(tenantId);
  }
}
module.exports = { TenantService, planView, invoiceView, publicTenant };
