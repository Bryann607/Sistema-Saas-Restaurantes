'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kit = require('../packages/kit');
const { closeTestDatabase } = require('./database-cleanup');
const R = require('../services/tenant/adapters/repository');
const RestaurantRepositories = require('../services/restaurant/adapters/repository');
const { CatalogService } = require('../services/restaurant/application/catalog-service');
const { OrderService } = require('../services/restaurant/application/order-service');
const { CashierService } = require('../services/restaurant/application/cashier-service');
const { ReportService } = require('../services/restaurant/application/report-service');
const { DEFAULT_PLANS } = require('../services/tenant/domain/plans');

test('planes no incluyen delivery y sucursales respetan límites declarativos', async () => {
  assert.ok(DEFAULT_PLANS.find((p) => p.code === 'BASICO').features.includes('pos'));
  assert.equal(DEFAULT_PLANS.find((p) => p.code === 'BASICO').features.includes('delivery'), false);
  assert.equal(DEFAULT_PLANS.find((p) => p.code === 'PRO').max_branches, 3);
  assert.equal(DEFAULT_PLANS.find((p) => p.code === 'PREMIUM').max_branches, null);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-phase5-'));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let db;
  try {
    db = await kit.openDatabase({ service: 'tenant_phase5', schemaDir: path.join(__dirname, '..', 'services', 'tenant') });
    const branches = new R.BranchRepository(db);
    const at = '2026-12-04T11:00:00.000Z';
    const id = await branches.insert(7, { name: 'Centro', code: 'CENTRO', address: 'Av. 1' }, at);
    assert.equal((await branches.findById(7, id)).code, 'CENTRO');
  } finally {
    try { await closeTestDatabase(db, 'tenant_phase5'); }
    finally {
      if (previous == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('mesas, pedidos, turnos y reportes quedan aislados por sucursal y tenant', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-branch-scope-'));
  const previousDataDir = process.env.DATA_DIR;
  const previousDriver = process.env.DB_DRIVER;
  const testDriver = previousDriver || 'sqlite';
  process.env.DATA_DIR = dir;
  process.env.DB_DRIVER = testDriver;
  let db;
  try {
    db = await kit.openDatabase({ service: 'restaurant_branch_scope', schemaDir: path.join(__dirname, '..', 'services', 'restaurant') });
    const catalogRepo = new RestaurantRepositories.CatalogRepository(db);
    const orderRepo = new RestaurantRepositories.OrderRepository(db);
    const cashRepo = new RestaurantRepositories.CashRepository(db);
    const events = { publish() {} };
    const catalog = new CatalogService({ catalog: catalogRepo, orders: orderRepo, events });
    const orders = new OrderService({ catalog: catalogRepo, orders: orderRepo, events });
    const cashier = new CashierService({ catalog: catalogRepo, orders: orderRepo, cash: cashRepo, orderService: orders, events });
    const reports = new ReportService({ orders: orderRepo, catalog: catalogRepo });
    const ent = { limits: { maxTables: null }, features: ['reports', 'takeaway'], config: { modules: {} } };
    const users = [
      { tenantId: 7, branchId: 101, sub: '11', name: 'Sucursal A', role: 'ADMINISTRADOR' },
      { tenantId: 7, branchId: 102, sub: '12', name: 'Sucursal B', role: 'ADMINISTRADOR' },
      { tenantId: 8, branchId: 201, sub: '21', name: 'Otro tenant', role: 'ADMINISTRADOR' },
    ];
    const at = new Date().toISOString();
    const tableA = await catalog.createTable(users[0], ent, { number: 1, capacity: 4 });
    const tableB = await catalog.createTable(users[1], ent, { number: 2, capacity: 4 });
    const tableOtherTenant = await catalog.createTable(users[2], ent, { number: 1, capacity: 4 });
    const dishes = [];
    for (const [tenantId, name] of [[7, 'Plato A'], [7, 'Plato B'], [8, 'Plato C']]) {
      const categoryId = await catalogRepo.insertCategory(tenantId, { name });
      dishes.push(await catalogRepo.insertDish(tenantId, { category_id: categoryId, name, price: 10, station: 'COCINA' }, at));
    }

    const orderA = await orders.create(users[0], ent, { type: 'MESA', tableId: tableA.id, lines: [{ dishId: dishes[0], qty: 1 }] });
    const orderB = await orders.create(users[1], ent, { type: 'MESA', tableId: tableB.id, lines: [{ dishId: dishes[1], qty: 1 }] });
    const orderOtherTenant = await orders.create(users[2], ent, { type: 'MESA', tableId: tableOtherTenant.id, lines: [{ dishId: dishes[2], qty: 1 }] });
    assert.equal((await db.get('SELECT branch_id FROM orders WHERE tenant_id = ? AND id = ?', [7, orderA.id])).branch_id, 101);
    assert.equal((await db.get('SELECT branch_id FROM dining_tables WHERE tenant_id = ? AND id = ?', [7, tableB.id])).branch_id, 102);

    assert.deepEqual((await catalog.tables(7, 101)).map((table) => table.id), [tableA.id]);
    assert.deepEqual((await catalog.tables(7)).map((table) => table.id).sort(), [tableA.id, tableB.id].sort());
    assert.deepEqual((await orders.list(users[0], {})).map((order) => order.id), [orderA.id]);
    assert.deepEqual((await orders.list(users[1], {})).map((order) => order.id), [orderB.id]);
    assert.deepEqual((await orders.list({ tenantId: 7, role: 'ADMINISTRADOR' }, {})).map((order) => order.id).sort(), [orderA.id, orderB.id].sort());
    assert.deepEqual((await orders.list(users[2], {})).map((order) => order.id), [orderOtherTenant.id]);
    assert.deepEqual((await orders.floor(7, 101)).map((table) => table.id), [tableA.id]);
    assert.deepEqual((await orders.floor(7)).map((table) => table.id).sort(), [tableA.id, tableB.id].sort());
    await assert.rejects(() => orders.get(users[0], orderB.id), /No se encontró ese pedido/);

    for (const [user, order, amount] of [[users[0], orderA, 10], [users[1], orderB, 20], [users[2], orderOtherTenant, 30]]) {
      const closedAt = new Date().toISOString();
      await orderRepo.updateOrder(user.tenantId, order.id, { status: 'PAGADO', total: amount, closed_at: closedAt }, closedAt, user.branchId);
      await orderRepo.insertPayment(user.tenantId, { order_id: order.id, method_code: 'EFECTIVO', method_name: 'Efectivo', amount, cashier_id: user.sub, cashier_name: user.name }, closedAt);
      await cashier.openShift(user, { cashierId: user.sub, cashierName: user.name, openingAmount: 0 });
    }
    assert.equal((await cashier.shifts(7, 101)).length, 1);
    assert.equal((await cashier.shifts(7, 102)).length, 1);
    assert.equal((await cashier.shifts(7)).length, 2);
    assert.equal((await cashier.shifts(8, 201)).length, 1);

    const today = new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
    const range = { from: today, to: today };
    assert.equal((await reports.summary(users[0], ent, range)).sales, 10);
    assert.equal((await reports.summary(users[1], ent, range)).sales, 20);
    assert.equal((await reports.summary({ tenantId: 7, role: 'ADMINISTRADOR' }, ent, range)).sales, 30);
    assert.equal((await reports.summary(users[2], ent, range)).sales, 30);

    const takeaway = await orders.create(users[0], ent, { type: 'PARA_LLEVAR', customer: { name: 'Cliente', phone: '999123456', address: 'Dirección ignorada' }, lines: [{ dishId: dishes[0], qty: 1 }] });
    assert.equal(takeaway.customer.phone, '999123456');
    assert.equal(takeaway.customer.address, null);
  } finally {
    try { await closeTestDatabase(db, 'restaurant_branch_scope'); }
    finally {
      if (previousDataDir == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previousDataDir;
      if (previousDriver == null) delete process.env.DB_DRIVER; else process.env.DB_DRIVER = previousDriver;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});
