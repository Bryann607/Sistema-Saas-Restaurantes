'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DomainEventBus } = require('../services/restaurant/domain/event-bus');
const { KdsStream } = require('../services/restaurant/domain/kds-stream');

test('SSE KDS filtra por tenant y deduplica eventos repetidos', () => {
  const bus = new DomainEventBus();
  const stream = new KdsStream({ eventBus: bus, getSnapshot: async (tenantId) => ({ tenantId, pending: [] }) });
  stream.start();
  const chunks = [];
  const res = { write: (s) => chunks.push(s), on: () => {} };
  stream.subscribe(7, res);
  stream.publish({ tenantId: 7, type: 'order.line_advanced', data: { lineId: 22, to: 'EN_PREPARACION' } });
  stream.publish({ tenantId: 7, type: 'order.line_advanced', data: { lineId: 22, to: 'EN_PREPARACION' } });
  stream.publish({ tenantId: 8, type: 'order.line_advanced', data: { lineId: 22, to: 'LISTO' } });
  assert.equal(chunks.filter((c) => c.includes('event: kds')).length, 1);
  stream.stop();
});

test('SSE KDS limita eventos a la sucursal suscrita', () => {
  const stream = new KdsStream({ eventBus: new DomainEventBus(), getSnapshot: async () => ({ pending: [] }) });
  const branchChunks = []; const generalChunks = [];
  const branchRes = { write: (s) => branchChunks.push(s), on: () => {} };
  const generalRes = { write: (s) => generalChunks.push(s), on: () => {} };
  stream.subscribe(7, branchRes, 101);
  stream.subscribe(7, generalRes);
  stream.publish({ tenantId: 7, branchId: 102, type: 'order.created', data: { orderId: 1 } });
  stream.publish({ tenantId: 7, branchId: 101, type: 'order.created', data: { orderId: 2 } });
  assert.equal(branchChunks.filter((chunk) => chunk.includes('event: kds')).length, 1);
  assert.equal(generalChunks.filter((chunk) => chunk.includes('event: kds')).length, 2);
});
