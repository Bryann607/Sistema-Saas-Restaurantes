'use strict';
const kit = require('../../packages/kit');
const R = require('./adapters/repository');
const { SupportService } = require('./application/support-service');
const { HealthMonitor } = require('./application/health-monitor');
const { registerRoutes } = require('./adapters/http');

class Entitlements { // adaptador de salida hacia tenant-service
  constructor(c) { this.c = c; this.cache = new Map(); }
  async forTenant(id) { const h = this.cache.get(id); if (h && h.exp > Date.now()) return h.value; const value = await this.c.get(`/internal/tenants/${id}/entitlements`); this.cache.set(id, { value, exp: Date.now() + 10_000 }); return value; }
}

async function main() {
  const env = kit.env;
  const internalKey = env('INTERNAL_KEY', 'dev-internal-key-change-me');
  const jwtSecret = env('JWT_SECRET', 'dev-jwt-secret-change-me');
  const db = await kit.openDatabase({ service: 'support', schemaDir: __dirname });
  const events = new R.EventRepository(db);
  const entitlements = new Entitlements(kit.createClient(env('TENANT_URL', 'http://127.0.0.1:4002'), { internalKey, name: 'tenant' }));
  const support = new SupportService({ tickets: new R.TicketRepository(db), events, entitlements });
  const targets = {
    gateway: env('GATEWAY_URL', 'http://127.0.0.1:4000'), identity: env('IDENTITY_URL', 'http://127.0.0.1:4001'),
    tenant: env('TENANT_URL', 'http://127.0.0.1:4002'), restaurant: env('RESTAURANT_URL', 'http://127.0.0.1:4003'), inventory: env('INVENTORY_URL', 'http://127.0.0.1:4005'), support: `http://127.0.0.1:${env('PORT', 4004)}`,
  };
  const monitor = new HealthMonitor({ targets, repo: new R.HealthRepository(db), events });
  const app = kit.createApp({ name: 'support', jwtSecret, internalKey, health: async () => ({ db: (await db.get('SELECT 1 AS ok')).ok === 1 }) });
  registerRoutes(app, { support, monitor, entitlements });
  await app.listen(Number(env('PORT', 4004)));
  setTimeout(() => monitor.start(Number(env('HEALTH_EVERY_MS', 15000))), 3000).unref();
  setInterval(() => events.prune(new Date(Date.now() - 30 * 86_400_000).toISOString()).catch(() => {}), 6 * 3_600_000).unref();
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main };
