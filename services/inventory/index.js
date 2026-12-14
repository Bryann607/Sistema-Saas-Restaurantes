'use strict';
// Raíz de composición Inventory (Fase 2/RF03/RF13/RNF10).
const kit = require('../../packages/kit');
const R = require('./adapters/repository');
const { InventoryService } = require('./application/inventory-service');
const { registerRoutes } = require('./adapters/http');

async function main() {
  const env = kit.env;
  const internalKey = env('INTERNAL_KEY', 'dev-internal-key-change-me');
  const jwtSecret = env('JWT_SECRET', 'dev-jwt-secret-change-me');
  const db = await kit.openDatabase({ service: 'inventory', schemaDir: __dirname });
  const supportPublisher = kit.createEventPublisher(kit.createClient(env('SUPPORT_URL', 'http://127.0.0.1:4004'), { internalKey, name: 'support' }), 'inventory');
  const inventory = new InventoryService({ inventory: new R.InventoryRepository(db), events: supportPublisher });
  const app = kit.createApp({ name: 'inventory', jwtSecret, internalKey, health: async () => ({ db: (await db.get('SELECT 1 AS ok')).ok === 1 }) });
  registerRoutes(app, { inventory });
  await app.listen(Number(env('PORT', 4005)));
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main };
