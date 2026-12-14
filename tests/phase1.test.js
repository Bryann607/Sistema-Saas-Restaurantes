'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const states = require('../services/restaurant/domain/states');
const permissions = require('../services/restaurant/domain/role-permissions');
const { DomainEventBus } = require('../services/restaurant/domain/event-bus');
const { createComprobanteFactory } = require('../services/restaurant/domain/comprobante-factory');
const { DescuentoStrategy, PropinaStrategy } = require('../services/restaurant/domain/pricing-strategies');

test('State mantiene preparación y pago independientes', () => {
  const line = states.createLineState('EN_PREPARACION').advance(
    { role: 'COCINERO' },
    {},
    { station: 'COCINA' },
  );
  const pay = new states.PaymentState('PENDIENTE');
  assert.equal(line.value, 'LISTO');
  assert.equal(pay.value, 'PENDIENTE');
  assert.equal(pay.afterPayment(0, 500), 'PAGADO');
  assert.equal(line.value, 'LISTO');
});

test('State de línea permite solo los avances válidos y bloquea servicio directo en cocina', () => {
  const cook = { role: 'COCINERO' };
  const waiter = { role: 'MESERO', sub: '7' };
  const order = { waiter_id: '7' };
  assert.equal(states.createLineState('PENDIENTE').advance(cook, order, { station: 'COCINA' }).value, 'EN_PREPARACION');
  assert.equal(states.createLineState('EN_PREPARACION').advance(cook, order, {}).value, 'LISTO');
  assert.equal(states.createLineState('LISTO').advance(waiter, order, {}).value, 'ENTREGADO');
  assert.throws(() => states.createLineState('PENDIENTE').advance(cook, order, { station: 'DIRECTO' }));
  assert.throws(() => states.createLineState('ENTREGADO').advance(waiter, order, {}));
  assert.throws(() => states.createLineState('CANCELADO').advance(waiter, order, {}));
});

test('State de línea conserva permisos de anulación existentes', () => {
  const waiter = { role: 'MESERO', sub: '7' };
  const otherWaiter = { role: 'MESERO', sub: '8' };
  const order = { status: 'PENDIENTE', waiter_id: '7', bill_requested: false };
  assert.equal(states.createLineState('PENDIENTE').cancel(waiter, order, {}).value, 'CANCELADO');
  assert.equal(states.createLineState('LISTO').cancel(waiter, order, { station: 'DIRECTO' }).value, 'CANCELADO');
  assert.equal(states.createLineState('EN_PREPARACION').cancel({ role: 'GERENTE' }, order, {}).value, 'CANCELADO');
  assert.throws(() => states.createLineState('PENDIENTE').cancel(otherWaiter, order, {}));
  assert.throws(() => states.createLineState('LISTO').cancel(waiter, order, { station: 'COCINA' }));
  assert.throws(() => states.createLineState('ENTREGADO').cancel({ role: 'GERENTE' }, order, {}));
});

test('permisos declarativos permiten descuento solo a Administración o Gerencia', () => {
  assert.equal(permissions.can('ADMINISTRADOR', 'APPLY_DISCOUNT'), true);
  assert.equal(permissions.can('GERENTE', 'APPLY_DISCOUNT'), true);
  assert.equal(permissions.can('CAJERO', 'APPLY_DISCOUNT'), false);
});

test('Observer entrega eventos a suscriptores sin bloquear al publicador', async () => {
  const bus = new DomainEventBus();
  let received;
  bus.subscribe('order.created', (p) => { received = p; });
  bus.publish('order.created', { tenantId: 7, data: { orderId: 1 } });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(received.tenantId, 7);
});

test('Factory crea comprobantes internos con series propias', () => {
  const boleta = createComprobanteFactory('BOLETA').crearComprobante({}, { number: 1, subtotal: 80, tax: 12, total: 92, customerName: 'Ana' });
  const nota = createComprobanteFactory('NOTA_VENTA').crearComprobante({}, { number: 2, subtotal: 10, tax: 1.8, total: 11.8, customerName: 'Luis' });
  assert.equal(boleta.serie, 'B001');
  assert.equal(nota.serie, 'T001');
  assert.equal(boleta.tipoControl, 'INTERNO');
  assert.equal(nota.sunat, false);
});

test('Strategy calcula descuentos y propinas sin mutar el subtotal', () => {
  const subtotal = 9200;
  assert.equal(new DescuentoStrategy().calcular(subtotal, { type: 'PORCENTAJE', value: 10 }), 920);
  assert.equal(new DescuentoStrategy().calcular(subtotal, { type: 'MONTO_FIJO', value: 5 }), 500);
  assert.equal(new PropinaStrategy().calcular(subtotal, { type: 'PORCENTAJE', value: 10 }), 920);
  assert.equal(subtotal, 9200);
});

test('esquemas y limpieza de la Fase 1', () => {
  const sqlite = fs.readFileSync(path.join(__dirname, '..', 'services', 'restaurant', 'schema.sqlite.sql'), 'utf8');
  const pg = fs.readFileSync(path.join(__dirname, '..', 'services', 'restaurant', 'schema.pg.sql'), 'utf8');
  assert.match(sqlite, /payment_status/);
  assert.match(pg, /payment_status/);
  assert.ok(!fs.existsSync(path.join(__dirname, '..', '.env')));
  assert.ok(!fs.existsSync(path.join(__dirname, '..', 'data')));
});
