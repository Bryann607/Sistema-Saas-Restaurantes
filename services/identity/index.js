'use strict';
// Raíz de composición: aquí se ensamblan puertos y adaptadores.
const kit = require('../../packages/kit');
const { IdentityService } = require('./application/identity-service');
const { UserRepository, AttemptRepository } = require('./adapters/repository');
const { TenantDirectory, Entitlements } = require('./adapters/remote');
const { registerRoutes } = require('./adapters/http');

async function main() {
  const env = kit.env;
  const internalKey = env('INTERNAL_KEY', 'dev-internal-key-change-me');
  const jwtSecret = env('JWT_SECRET', 'dev-jwt-secret-change-me');
  const db = await kit.openDatabase({ service: 'identity', schemaDir: __dirname });
  const tenantClient = kit.createClient(env('TENANT_URL', 'http://127.0.0.1:4002'), { internalKey, name: 'tenant' });
  const supportClient = kit.createClient(env('SUPPORT_URL', 'http://127.0.0.1:4004'), { internalKey, name: 'support' });
  const svc = new IdentityService({
    users: new UserRepository(db), attempts: new AttemptRepository(db),
    tenants: new TenantDirectory(tenantClient), entitlements: new Entitlements(tenantClient),
    events: kit.createEventPublisher(supportClient, 'identity'), jwtSecret,
  });
  const production = env('NODE_ENV') === 'production';
  const superadminEmail = env('SUPERADMIN_EMAIL', production ? undefined : 'superadmin@adobosaas.com');
  const superadminPassword = env('SUPERADMIN_PASSWORD', production ? undefined : 'Adobo2026!');
  if (!superadminEmail || !superadminPassword) throw new Error('Configura SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD.');
  const created = await svc.ensureSuperadmin({ email: superadminEmail, name: 'Superadmin', password: superadminPassword });
  if (created) console.log('[identity] superadmin inicial creado');
  const app = kit.createApp({ name: 'identity', jwtSecret, internalKey, health: async () => ({ db: (await db.get('SELECT 1 AS ok')).ok === 1 }) });
  registerRoutes(app, svc);
  await app.listen(Number(env('PORT', 4001)));
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main };
