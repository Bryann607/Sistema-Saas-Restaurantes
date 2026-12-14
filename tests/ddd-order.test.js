'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Order } = require('../services/restaurant/domain/order-aggregate');

const orderRow = (overrides = {}) => ({
  id: 12,
  tenant_id: 7,
  code: 4,
  type: 'MESA',
  status: 'PENDIENTE',
  waiter_id: 'mesero-1',
  waiter_name: 'Mesero',
  bill_requested: false,
  total: 0,
  ...overrides,
});

const lineRow = (overrides = {}) => ({
  id: 31,
  order_id: 12,
  dish_id: 5,
  name: 'Arroz chaufa',
  unit_price: 10,
  qty: 2,
  station: 'COCINA',
  status: 'PENDIENTE',
  ...overrides,
});

test('Order agrega y convierte líneas, y calcula el total desde líneas activas', () => {
  const order = Order.fromRows(orderRow(), [
    lineRow(),
    lineRow({ id: 32, unit_price: 8, qty: 1, status: 'CANCELADO' }),
  ]);
  const added = order.addLines([lineRow({ id: undefined, dish_id: 8, name: 'Chicha', unit_price: 3, qty: 2 })]);
  const rows = order.toRows();

  assert.equal(added[0].order_id, 12);
  assert.equal(rows.order.total, 26);
  assert.equal(rows.order.status, 'PENDIENTE');
  assert.equal(rows.lines.length, 3);
  assert.equal(rows.lines[1].status, 'CANCELADO');
});

test('Order rechaza agregar productos o solicitar una cuenta cerrada o repetida', () => {
  assert.throws(
    () => Order.fromRows(orderRow({ status: 'POR_COBRAR', bill_requested: true })).addLines([lineRow()]),
    /cuenta de esta mesa ya fue solicitada/i,
  );
  assert.throws(
    () => Order.fromRows(orderRow({ status: 'PAGADO' })).addLines([lineRow()]),
    /cuenta ya está cerrada/i,
  );

  const order = Order.fromRows(orderRow(), [lineRow({ status: 'ENTREGADO' })]);
  order.requestBill();
  assert.equal(order.toRows().order.status, 'POR_COBRAR');
  assert.throws(() => order.requestBill(), /cuenta ya no se puede solicitar/i);
});

test('Order usa State para avanzar y anular líneas con sus permisos', () => {
  const order = Order.fromRows(orderRow(), [lineRow()]);
  const advanced = order.advanceLine(31, { role: 'COCINERO' });
  assert.equal(advanced.status, 'EN_PREPARACION');
  assert.equal(order.toRows().order.status, 'EN_PREPARACION');
  assert.throws(() => order.cancelLine(31, { role: 'MESERO', sub: 'mesero-1' }, 'Cambio', '2026-12-05T00:00:00.000Z'));

  const pendingOrder = Order.fromRows(orderRow(), [lineRow()]);
  const cancelled = pendingOrder.cancelLine(
    31,
    { role: 'MESERO', sub: 'mesero-1' },
    'Cliente cambió de opinión',
    '2026-12-05T00:00:00.000Z',
  );
  assert.equal(cancelled.status, 'CANCELADO');
  assert.equal(pendingOrder.toRows().order.total, 0);
  assert.equal(pendingOrder.toRows().order.status, 'CANCELADO');
});

test('Order devuelve eventos de dominio pendientes para crear, avanzar, cancelar y pedir cuenta', () => {
  const order = Order.create(orderRow(), [lineRow({ status: 'ENTREGADO' })]);
  assert.deepEqual(order.pullEvents(), [{ type: 'order.created', data: { orderId: 12, code: 4, type: 'MESA' } }]);

  order.requestBill();
  assert.deepEqual(order.pullEvents(), [{ type: 'order.bill_requested', data: { orderId: 12, code: 4 } }]);

  const preparing = Order.fromRows(orderRow(), [lineRow()]);
  preparing.advanceLine(31, { role: 'COCINERO' });
  assert.deepEqual(preparing.pullEvents(), [{
    type: 'order.line_advanced',
    data: { orderId: 12, lineId: 31, dishId: 5, qty: 2, line: 'Arroz chaufa', to: 'EN_PREPARACION' },
  }]);

  const cancelled = Order.fromRows(orderRow(), [lineRow()]);
  cancelled.cancelLine(31, { role: 'MESERO', sub: 'mesero-1' }, 'Cambio', '2026-12-05T00:00:00.000Z');
  assert.deepEqual(cancelled.pullEvents(), [{
    type: 'order.line_cancelled',
    data: { orderId: 12, line: 'Arroz chaufa', reason: 'Cambio' },
  }]);
  assert.deepEqual(cancelled.pullEvents(), []);
});
