'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kit = require('../packages/kit');
const { closeTestDatabase } = require('./database-cleanup');
const R = require('../services/restaurant/adapters/repository');

test('idempotency conserva respuestas y extornos tienen tope', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-phase3-'));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let db;
  try {
    db = await kit.openDatabase({ service: 'restaurant_phase3', schemaDir: path.join(__dirname, '..', 'services', 'restaurant') });
    const repo = new R.OrderRepository(db);
    await repo.saveIdempotency(7, 'payment', 'retry-1', { order: { id: 11 }, receipt: null }, '2026-12-04T10:00:00.000Z');
    assert.deepEqual(await repo.idempotency(7, 'payment', 'retry-1'), { order: { id: 11 }, receipt: null });

    const orderId = await repo.insertOrder(7, { code: 11, type: 'PARA_LLEVAR', status: 'PAGADO', waiter_id: '2', waiter_name: 'Mesa', customer_name: 'Cliente', total: 100, at: '2026-12-04T10:00:00.000Z' });
    const paymentId = await repo.insertPayment(7, { order_id: orderId, method_code: 'EFECTIVO', method_name: 'Efectivo', amount: 100, tendered: 100, change_given: 0, reference: null, cashier_id: '2', cashier_name: 'Caja', shift_id: null }, '2026-12-04T10:00:00.000Z');
    await repo.refund(7, { order_id: orderId, payment_id: paymentId, amount: 30, reason: 'Producto no entregado', reference: 'EXT-1', cashier_id: '1', cashier_name: 'Admin' }, '2026-12-04T10:01:00.000Z');
    assert.equal(await repo.refundedTotal(7, paymentId), 30);
  } finally {
    try { await closeTestDatabase(db, 'restaurant_phase3'); }
    finally {
      if (previous == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});
