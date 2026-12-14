'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kit = require('../packages/kit');
const { closeTestDatabase } = require('./database-cleanup');
const R = require('../services/inventory/adapters/repository');
const { InventoryService } = require('../services/inventory/application/inventory-service');

test('Inventory consume es idempotente y las recepciones generan entrada', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-inventory-'));
  const previousDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let db;
  try {
    db = await kit.openDatabase({ service: 'inventory_test', schemaDir: path.join(__dirname, '..', 'services', 'inventory') });
    const repo = new R.InventoryRepository(db);
    const at = new Date().toISOString();
    const ingredientId = await repo.save(10, { name: 'Arroz', unit: 'kg', stock: 10, minimum: 2, active: true, created_at: at, updated_at: at });
    await repo.saveRecipe(10, { dishId: 44, name: 'Chaufa' }, [{ ingredientId, quantity: 0.5 }]);
    const service = new InventoryService({ inventory: repo });
    await service.consumePrepared(10, { dishId: 44, orderId: 5, lineId: 9, qty: 2, actor: 'Cocina' });
    await service.consumePrepared(10, { dishId: 44, orderId: 5, lineId: 9, qty: 2, actor: 'Cocina' });
    assert.equal((await repo.findById(10, ingredientId)).stock, 9);
    const movement = (await repo.movements(10, ingredientId))[0];
    assert.equal(movement.type, 'SALIDA');
    assert.equal((await repo.movements(10, ingredientId)).length, 1);

    const requestId = await service.requestReplacement(10, { name: 'Ana' }, { ingredientId, quantity: 3, reason: 'Reposición semanal' });
    const approved = await service.approveReplacement(10, { name: 'Ana' }, requestId.id);
    assert.equal(approved.status, 'APROBADA');
    assert.equal((await repo.findById(10, ingredientId)).stock, 9);
    await service.receiveReplacement(10, { name: 'Ana' }, requestId.id);
    assert.equal((await repo.findById(10, ingredientId)).stock, 12);
  } finally {
    try { await closeTestDatabase(db, 'inventory_test'); }
    finally {
      if (previousDataDir == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previousDataDir;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test('ajustes rechazan cantidades negativas y consumos concurrentes no pierden stock', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-inventory-concurrency-'));
  const previousDataDir = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let db;
  try {
    db = await kit.openDatabase({ service: 'inventory_concurrency', schemaDir: path.join(__dirname, '..', 'services', 'inventory') });
    const repo = new R.InventoryRepository(db);
    const at = new Date().toISOString();
    const ingredientId = await repo.save(12, { name: 'Harina', unit: 'kg', stock: 10, minimum: 1, active: true, created_at: at, updated_at: at });
    await repo.saveRecipe(12, { dishId: 88, name: 'Pan' }, [{ ingredientId, quantity: 1 }]);
    const service = new InventoryService({ inventory: repo });

    await assert.rejects(
      () => service.adjust(12, { name: 'Gerente' }, ingredientId, { type: 'ENTRADA', quantity: -2, reason: 'prueba inválida' }),
      /cantidad/i,
    );

    await Promise.all([
      service.consumePrepared(12, { dishId: 88, orderId: 1, lineId: 1, qty: 1, actor: 'Cocina' }),
      service.consumePrepared(12, { dishId: 88, orderId: 2, lineId: 2, qty: 1, actor: 'Cocina' }),
    ]);
    assert.equal((await repo.findById(12, ingredientId)).stock, 8);
  } finally {
    try { await closeTestDatabase(db, 'inventory_concurrency'); }
    finally {
      if (previousDataDir == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previousDataDir;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});
