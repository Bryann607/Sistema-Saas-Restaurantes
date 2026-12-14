'use strict';
const kit = require('../../packages/kit');
const R = require('./adapters/repository');
const { IdentityGateway, RestaurantGateway, UsageProvider } = require('./adapters/remote');
const { TenantService } = require('./application/tenant-service');
const { BillingService } = require('./application/billing-service');
const { AdminService } = require('./application/admin-service');
const { DEFAULT_PLANS } = require('./domain/plans');
const { DEFAULT_SETTINGS } = require('./domain/settings');
const { registerRoutes } = require('./adapters/http');

async function main() {
  const env = kit.env;
  const internalKey = env('INTERNAL_KEY', 'dev-internal-key-change-me');
  const jwtSecret = env('JWT_SECRET', 'dev-jwt-secret-change-me');
  const db = await kit.openDatabase({ service: 'tenant', schemaDir: __dirname });
  const repos = {
    plans: new R.PlanRepository(db), tenants: new R.TenantRepository(db), subs: new R.SubscriptionRepository(db),
    invoices: new R.InvoiceRepository(db), branding: new R.BrandingRepository(db), settings: new R.SettingsRepository(db, DEFAULT_SETTINGS), branches: new R.BranchRepository(db), exports: new R.ExportRepository(db),
  };
  if ((await repos.plans.count()) === 0) { for (const p of DEFAULT_PLANS) await repos.plans.insert(p); console.log('[tenant] planes iniciales creados'); }

  const identity = new IdentityGateway(kit.createClient(env('IDENTITY_URL', 'http://127.0.0.1:4001'), { internalKey, name: 'identity' }));
  const restaurant = new RestaurantGateway(kit.createClient(env('RESTAURANT_URL', 'http://127.0.0.1:4003'), { internalKey, name: 'restaurant', timeoutMs: 8000 }));
  const events = kit.createEventPublisher(kit.createClient(env('SUPPORT_URL', 'http://127.0.0.1:4004'), { internalKey, name: 'support' }), 'tenant');
  const deps = { ...repos, identity, restaurant, usage: new UsageProvider(identity, restaurant), events, clock: () => new Date() };

  const tenant = new TenantService(deps);
  const billing = new BillingService(deps);
  const admin = new AdminService({ ...deps, tenantService: tenant });

  const app = kit.createApp({ name: 'tenant', jwtSecret, internalKey, health: async () => ({ db: (await db.get('SELECT 1 AS ok')).ok === 1 }) });
  registerRoutes(app, { tenant, admin, billing, tenants: repos.tenants, plans: repos.plans });
  await app.listen(Number(env('PORT', 4002)));
  setInterval(() => billing.runCycle().catch((e) => console.warn('[tenant] ciclo de cobro:', e.message)), 60_000).unref();
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main };
