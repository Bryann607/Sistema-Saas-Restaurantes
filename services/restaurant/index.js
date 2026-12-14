'use strict';
const kit = require('../../packages/kit');
const R = require('./adapters/repository');
const { Entitlements } = require('./adapters/remote');
const { CatalogService } = require('./application/catalog-service');
const { OrderService } = require('./application/order-service');
const { CashierService } = require('./application/cashier-service');
const { ReportService } = require('./application/report-service');
const { registerRoutes } = require('./adapters/http');
const { DomainEventBus } = require('./domain/event-bus');
const { KdsStream } = require('./domain/kds-stream');
const { InventoryOutboxDispatcher } = require('./application/inventory-outbox-dispatcher');

async function main() {
  const env = kit.env;
  const internalKey = env('INTERNAL_KEY', 'dev-internal-key-change-me');
  const jwtSecret = env('JWT_SECRET', 'dev-jwt-secret-change-me');
  const db = await kit.openDatabase({ service: 'restaurant', schemaDir: __dirname });
  const catalogRepo = new R.CatalogRepository(db); const orderRepo = new R.OrderRepository(db); const cashRepo = new R.CashRepository(db);
  const inventoryOutbox = new R.InventoryOutboxRepository(db);
  const events = new DomainEventBus();
  const supportPublisher = kit.createEventPublisher(kit.createClient(env('SUPPORT_URL', 'http://127.0.0.1:4004'), { internalKey, name: 'support' }), 'restaurant');
  events.subscribe('*', (event) => supportPublisher.publish(event.type, event));
  const inventoryClient = kit.createClient(env('INVENTORY_URL', 'http://127.0.0.1:4005'), { internalKey, name: 'inventory', timeoutMs: 2500 });
  const outboxDispatcher = new InventoryOutboxDispatcher({ outbox: inventoryOutbox, inventoryClient });
  outboxDispatcher.start();
  const transaction = (callback) => db.tx((txDb) => callback({
    orders: new R.OrderRepository(txDb),
    catalog: new R.CatalogRepository(txDb),
    inventoryOutbox: new R.InventoryOutboxRepository(txDb),
  }));
  const entitlements = new Entitlements(kit.createClient(env('TENANT_URL', 'http://127.0.0.1:4002'), { internalKey, name: 'tenant' }));
  const base = { catalog: catalogRepo, orders: orderRepo, events };
  const orderService = new OrderService({ ...base, transaction });
  const kds = new KdsStream({ eventBus: events, getSnapshot: (tenantId, branchId) => orderService.board(tenantId, branchId) });
  kds.start();
  const catalog = new CatalogService(base);
  const cashier = new CashierService({ ...base, cash: cashRepo, orderService });
  const reports = new ReportService(base);
  const app = kit.createApp({ name: 'restaurant', jwtSecret, internalKey, health: async () => ({ db: (await db.get('SELECT 1 AS ok')).ok === 1 }) });
  registerRoutes(app, { catalog, orders: orderService, cashier, reports, entitlements, kds });
  await app.listen(Number(env('PORT', 4003)));
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { main };
