'use strict';
const { v, E } = require('../../../packages/kit');
const { FEATURES } = require('../domain/plans');
const { slugify } = require('../domain/tenant');

const parsePlan = (b, { partial = false } = {}) => {
  const out = {};
  const has = (k) => k in b;
  if (!partial || has('code')) out.code = v.str(b.code, 'El código', { min: 2, max: 20 }).toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!partial || has('name')) out.name = v.str(b.name, 'El nombre', { min: 2, max: 40 });
  if (has('description')) out.description = v.str(b.description, 'La descripción', { max: 160, optional: true }) || '';
  if (!partial || has('price_monthly')) out.price_monthly = v.money(b.priceMonthly ?? b.price_monthly, 'El precio');
  for (const [api, col] of [['maxTables', 'max_tables'], ['maxStaff', 'max_staff'], ['maxDishes', 'max_dishes']])
    if (api in (b.limits || {})) out[col] = b.limits[api] == null || b.limits[api] === '' ? null : v.num(b.limits[api], api, { integer: true, min: 0, max: 100000 });
  if (has('features')) {
    if (!Array.isArray(b.features) || b.features.some((f) => !(f in FEATURES))) throw E.badRequest('Hay funciones del plan que no existen.');
    out.features = [...new Set(b.features)];
  }
  if (has('active')) out.active = !!b.active;
  if (has('highlight')) out.highlight = !!b.highlight;
  if (has('sort_order') || has('sortOrder')) out.sort_order = v.num(b.sortOrder ?? b.sort_order, 'El orden', { integer: true, min: 0, max: 99 });
  return out;
};

function registerRoutes(app, { tenant, admin, billing, tenants, plans }) {
  const g = app.guards; const SA = g.roles('SUPERADMIN');
  const actorOf = (ctx) => ctx.user?.name;

  // ----- Público -----
  app.get('/public/platform', () => tenant.platform());
  app.get('/public/plans', () => tenant.publicPlans());
  app.get('/public/slug-available/:slug', (ctx) => tenant.slugAvailable(ctx.params.slug.toLowerCase()));
  app.get('/public/suggest-slug', (ctx) => ({ slug: slugify(ctx.query.name || '') }));
  app.get('/exports/:token', (ctx) => tenant.getExport(ctx.params.token));
  app.get('/public/tenants/:slug', (ctx) => tenant.publicTenant(ctx.params.slug.toLowerCase()));
  app.post('/public/register', async (ctx) => {
    const b = ctx.body; const r = b.restaurant || {}; const o = b.owner || {};
    ctx.status(201);
    return tenant.register({
      planCode: v.str(b.planCode, 'El plan', { max: 20 }),
      template: v.oneOf(b.template || 'luxury', 'La plantilla', ['luxury', 'vacia']),
      restaurant: { name: v.str(r.name, 'El nombre del restaurante', { min: 2, max: 60 }), slug: v.str(r.slug, 'La dirección', { max: 30 }).toLowerCase(), phone: v.str(r.phone, 'El teléfono', { max: 20, optional: true }), city: v.str(r.city, 'La ciudad', { max: 60, optional: true }) },
      owner: { name: v.str(o.name, 'Tu nombre', { min: 2, max: 80 }), email: v.email(o.email), password: v.str(o.password, 'La contraseña', { max: 100 }) },
      branding: b.branding && typeof b.branding === 'object' ? b.branding : {},
    });
  });

  // ----- Dueño / gerencia del restaurante -----
  app.get('/my/tenant', g.tenantUser('ADMINISTRADOR', 'GERENTE'), (ctx) => tenant.tenantView(ctx.user.tenantId));
  app.put('/my/branding', g.tenantUser('ADMINISTRADOR'), (ctx) => tenant.updateBranding(ctx.user.tenantId, ctx.body, { actor: actorOf(ctx) }));
  app.post('/my/plan', g.tenantUser('ADMINISTRADOR'), (ctx) => tenant.changePlan(ctx.user.tenantId, v.str(ctx.body.planCode, 'El plan', { max: 20 }), { actor: actorOf(ctx) }));
  app.post('/my/billing/pay', g.tenantUser('ADMINISTRADOR'), (ctx) => billing.payNow(ctx.user.tenantId, { method: v.oneOf(ctx.body.method || 'TARJETA_SIMULADA', 'El método', ['TARJETA_SIMULADA', 'YAPE_SIMULADO', 'TRANSFERENCIA_SIMULADA']), reference: ctx.body.reference, actor: actorOf(ctx) }));
  app.post('/my/export', g.tenantUser('ADMINISTRADOR'), (ctx) => tenant.createExport(ctx.user.tenantId, actorOf(ctx)));
  app.post('/my/close', g.tenantUser('ADMINISTRADOR'), (ctx) => tenant.closeService(ctx.user.tenantId, actorOf(ctx)));
  app.get('/my/branches', g.tenantUser('ADMINISTRADOR','GERENTE','ADMINISTRADOR_SUCURSAL'), (ctx) => tenant.branches(ctx.user.tenantId));
  app.post('/my/branches', g.tenantUser('ADMINISTRADOR'), async (ctx) => { ctx.status(201); return tenant.createBranch(ctx.user.tenantId, { name: v.str(ctx.body.name,'La sucursal',{min:2,max:60}), code: v.str(ctx.body.code || ctx.body.name,'El código',{min:2,max:20}), address: v.str(ctx.body.address,'La dirección',{max:160,optional:true}) }, actorOf(ctx)); });
  app.patch('/my/branches/:id', g.tenantUser('ADMINISTRADOR'), (ctx) => tenant.updateBranch(ctx.user.tenantId, Number(ctx.params.id), { ...(ctx.body.name ? { name: v.str(ctx.body.name,'La sucursal',{min:2,max:60}) } : {}), ...(typeof ctx.body.active === 'boolean' ? { active: ctx.body.active } : {}), ...(ctx.body.address != null ? { address: v.str(ctx.body.address,'La dirección',{max:160,optional:true}) } : {}) }, actorOf(ctx)));

  // ----- Superadmin -----
  app.get('/admin/stats', SA, () => admin.stats());
  app.get('/admin/tenants', SA, (ctx) => admin.listTenants({ status: ctx.query.status || undefined, q: ctx.query.q || undefined }));
  app.get('/admin/tenants/:id', SA, (ctx) => tenant.tenantView(Number(ctx.params.id)));
  app.patch('/admin/tenants/:id', SA, (ctx) => admin.patchTenant(Number(ctx.params.id), {
    status: ctx.body.status ? v.oneOf(ctx.body.status, 'El estado', ['TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED']) : undefined,
    notes: ctx.body.notes, extendTrialDays: ctx.body.extendTrialDays ? v.num(ctx.body.extendTrialDays, 'Los días', { integer: true, min: 1, max: 90 }) : undefined,
    reason: ctx.body.reason ? v.str(ctx.body.reason, 'El motivo', { max: 120 }) : undefined,
  }, actorOf(ctx)));
  app.put('/admin/tenants/:id/branding', SA, (ctx) => tenant.updateBranding(Number(ctx.params.id), ctx.body, { force: true, actor: actorOf(ctx) }));
  app.post('/admin/tenants/:id/plan', SA, (ctx) => tenant.changePlan(Number(ctx.params.id), v.str(ctx.body.planCode, 'El plan', { max: 20 }), { force: !!ctx.body.force, actor: actorOf(ctx) }));
  app.get('/admin/plans', SA, () => admin.listPlans());
  app.get('/admin/features', SA, () => admin.featureCatalog());
  app.post('/admin/plans', SA, async (ctx) => { ctx.status(201); return admin.createPlan(parsePlan(ctx.body), actorOf(ctx)); });
  app.put('/admin/plans/:id', SA, (ctx) => admin.updatePlan(Number(ctx.params.id), parsePlan(ctx.body, { partial: true }), actorOf(ctx)));
  app.get('/admin/invoices', SA, (ctx) => admin.listInvoices({ status: ctx.query.status || undefined }));
  app.post('/admin/invoices/:id/pay', SA, (ctx) => billing.markPaid(Number(ctx.params.id), { method: v.str(ctx.body.method || 'MANUAL', 'El método', { max: 30 }), reference: ctx.body.reference, actor: actorOf(ctx) }));
  app.post('/admin/invoices/:id/void', SA, (ctx) => billing.voidInvoice(Number(ctx.params.id), actorOf(ctx)));
  app.get('/admin/settings', SA, () => admin.getSettings());
  app.put('/admin/settings', SA, (ctx) => admin.updateSettings(ctx.body, actorOf(ctx)));
  app.post('/admin/billing/run', SA, (ctx) => billing.runCycle(ctx.body.asOf));

  // ----- Internas -----
  const brief = (t) => t && { id: t.id, slug: t.slug, name: t.name, status: t.status };
  app.get('/internal/tenants/by-slug/:slug', g.internal, async (ctx) => { const t = await tenants.bySlug(ctx.params.slug); if (!t) throw E.notFound(); return brief(t); });
  app.get('/internal/tenants/:id', g.internal, async (ctx) => { const t = await tenants.byId(Number(ctx.params.id)); if (!t) throw E.notFound(); return brief(t); });
  app.get('/internal/tenants/:id/entitlements', g.internal, (ctx) => tenant.entitlements(Number(ctx.params.id)));
}
module.exports = { registerRoutes };
