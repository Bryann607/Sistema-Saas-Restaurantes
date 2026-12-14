'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kit = require('../packages/kit');
const { closeTestDatabase } = require('./database-cleanup');
const RestaurantRepositories = require('../services/restaurant/adapters/repository');
const InventoryRepositories = require('../services/inventory/adapters/repository');
const { OrderService } = require('../services/restaurant/application/order-service');
const { InventoryOutboxDispatcher } = require('../services/restaurant/application/inventory-outbox-dispatcher');
const { InventoryService } = require('../services/inventory/application/inventory-service');

test('outbox reintenta tras caída de inventory y no duplica el consumo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-outbox-'));
  const previousDataDir = process.env.DATA_DIR;
  const previousDriver = process.env.DB_DRIVER;
  const testDriver = previousDriver || 'sqlite';
  process.env.DATA_DIR = dir;
  process.env.DB_DRIVER = testDriver;
  let restaurantDb;
  let inventoryDb;

  try {
    restaurantDb = await kit.openDatabase({ service: 'restaurant_outbox_test', schemaDir: path.join(__dirname, '..', 'services', 'restaurant') });
    inventoryDb = await kit.openDatabase({ service: 'inventory_outbox_test', schemaDir: path.join(__dirname, '..', 'services', 'inventory') });
    const catalog = new RestaurantRepositories.CatalogRepository(restaurantDb);
    const orders = new RestaurantRepositories.OrderRepository(restaurantDb);
    const outbox = new RestaurantRepositories.InventoryOutboxRepository(restaurantDb);
    const tenantId = 71;
    let now = Date.parse('2026-03-01T10:00:00.000Z');
    const clock = () => new Date(now);
    const transaction = (callback) => restaurantDb.tx((txDb) => callback({
      orders: new RestaurantRepositories.OrderRepository(txDb),
      catalog: new RestaurantRepositories.CatalogRepository(txDb),
      inventoryOutbox: new RestaurantRepositories.InventoryOutboxRepository(txDb),
    }));

    const categoryId = await catalog.insertCategory(tenantId, { name: 'Platos' });
    const dishId = await catalog.insertDish(tenantId, { category_id: categoryId, name: 'Arroz', price: 12, station: 'COCINA' }, clock().toISOString());
    const tableId = await catalog.insertTable(tenantId, { number: 1, capacity: 4 });
    const ingredientId = await new InventoryRepositories.InventoryRepository(inventoryDb).save(tenantId, {
      name: 'Arroz crudo', unit: 'kg', stock: 10, minimum: 1, active: true,
      created_at: clock().toISOString(), updated_at: clock().toISOString(),
    });
    const inventory = new InventoryRepositories.InventoryRepository(inventoryDb);
    await inventory.saveRecipe(tenantId, { dishId, name: 'Arroz' }, [{ ingredientId, quantity: 0.5 }]);
    const inventoryService = new InventoryService({ inventory, clock });
    const orderService = new OrderService({
      catalog, orders, events: { publish() {} }, transaction, clock,
    });
    const waiter = { tenantId, branchId: null, sub: 'waiter-1', name: 'Mesero', role: 'MESERO' };
    const order = await orderService.create(
      waiter,
      { features: ['takeaway'], config: { modules: {} } },
      { type: 'MESA', tableId, lines: [{ dishId, qty: 2 }] },
    );
    const lineId = order.lines[0].id;
    await orderService.advanceLine(
      { tenantId, branchId: null, sub: 'cook-1', name: 'Cocina', role: 'COCINERO' },
      lineId,
    );

    const eventKey = `${order.id}:${lineId}`;
    let inventoryAvailable = false;
    let loseNextResponse = false;
    const inventoryClient = {
      async post(_url, payload) {
        if (!inventoryAvailable) throw new Error('inventory no disponible');
        const result = await inventoryService.consumePrepared(payload.tenantId, payload);
        if (loseNextResponse) {
          loseNextResponse = false;
          throw new Error('respuesta perdida después del consumo');
        }
        return result;
      },
    };
    const dispatcher = new InventoryOutboxDispatcher({
      outbox, inventoryClient, clock, baseDelayMs: 100, maxDelayMs: 1000,
      logger: { warn() {}, error() {} },
    });

    await dispatcher.dispatchDue();
    let event = await outbox.findByEventKey(tenantId, eventKey);
    assert.equal(event.status, 'PENDING');
    assert.equal(event.attempts, 1);
    assert.equal(Date.parse(event.next_attempt_at), now + 100);
    assert.equal((await inventory.findById(tenantId, ingredientId)).stock, 10);

    now = Date.parse(event.next_attempt_at);
    inventoryAvailable = true;
    loseNextResponse = true;
    await dispatcher.dispatchDue();
    event = await outbox.findByEventKey(tenantId, eventKey);
    assert.equal(event.status, 'PENDING');
    assert.equal(event.attempts, 2);
    assert.equal(Date.parse(event.next_attempt_at), now + 200);
    assert.equal((await inventory.findById(tenantId, ingredientId)).stock, 9);
    assert.equal((await inventory.movements(tenantId, ingredientId)).length, 1);

    now = Date.parse(event.next_attempt_at);
    await dispatcher.dispatchDue();
    event = await outbox.findByEventKey(tenantId, eventKey);
    assert.equal(event.status, 'DELIVERED');
    assert.equal(event.attempts, 3);
    assert.equal((await inventory.findById(tenantId, ingredientId)).stock, 9);
    const movements = await inventory.movements(tenantId, ingredientId);
    assert.equal(movements.length, 1);
    const recipe = await inventory.findRecipe(tenantId, dishId);
    const [recipeDetail] = await inventory.recipeDetails(tenantId, recipe.id);
    assert.equal(movements[0].idempotency_key, `${order.id}:${lineId}:${recipeDetail.id}`);
    assert.equal((await outbox.due(clock().toISOString())).length, 0);
  } finally {
    try { await closeTestDatabase(restaurantDb, 'restaurant_outbox_test'); }
    finally {
      try { await closeTestDatabase(inventoryDb, 'inventory_outbox_test'); }
      finally {
        if (previousDataDir == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previousDataDir;
        if (previousDriver == null) delete process.env.DB_DRIVER; else process.env.DB_DRIVER = previousDriver;
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  }
});
