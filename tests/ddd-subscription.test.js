'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { STATES, Subscription } = require('../services/tenant/domain/subscription');

const tenant = (status = 'ACTIVE', planId = 1) => ({ id: 8, status, plan_id: planId, suspend_reason: null });
const plan = (id, price, name = 'Pro') => ({ id, price_monthly: price, name, max_tables: 10, max_staff: 5, max_dishes: 20, max_branches: 2 });
const usage = { tables: 11, staffActive: 2, dishes: 10, branches: 1 };

test('Subscription convierte filas y deriva los estados de ciclo de vida', () => {
  const active = Subscription.fromRows({ id: 4, tenant_id: 8, status: 'ACTIVE', amount: 79 }, tenant());
  assert.equal(active.state, STATES.ACTIVE);
  assert.deepEqual(active.toRows(), {
    subscription: { id: 4, tenant_id: 8, status: 'ACTIVE', amount: 79 },
    tenant: tenant(),
  });
  assert.equal(Subscription.fromRows({ status: 'PAST_DUE' }, tenant()).state, STATES.EXPIRED);
  assert.equal(Subscription.fromRows({ status: 'ACTIVE' }, tenant('SUSPENDED')).state, STATES.SUSPENDED);
  assert.equal(Subscription.fromRows({ status: 'cancelada' }, tenant()).state, STATES.CANCELLED);
});

test('Subscription aplica límites al cambio de plan y actualiza tenant y suscripción', () => {
  const subscription = Subscription.fromRows({ id: 4, plan_id: 2, amount: 159 }, tenant('ACTIVE', 2));
  assert.throws(() => subscription.changePlan(plan(1, 79, 'Básico'), usage), /mesas \(11 de 10\)/);
  assert.equal(subscription.toRows().tenant.plan_id, 2);

  assert.equal(subscription.changePlan(plan(1, 79, 'Básico'), usage, { force: true }), true);
  assert.deepEqual(subscription.toRows(), {
    subscription: { id: 4, plan_id: 1, amount: 79 },
    tenant: { ...tenant(), plan_id: 1 },
  });
  assert.equal(subscription.changePlan(plan(1, 79, 'Básico'), usage), false);
});

test('Subscription aplica cierre y vencimiento sin borrar el historial', () => {
  const subscription = Subscription.fromRows({ id: 4, status: 'ACTIVE' }, tenant());
  subscription.close();
  assert.equal(subscription.state, STATES.CANCELLED);
  assert.deepEqual(subscription.toRows().subscription, { id: 4, status: 'cancelada' });
  assert.equal(subscription.toRows().tenant.suspend_reason, 'CIERRE_SOLICITADO');
  assert.throws(() => subscription.close(), /ya está cerrado/i);

  const overdue = Subscription.fromRows({ id: 5, status: 'ACTIVE' }, tenant());
  overdue.suspendForNonPayment();
  assert.equal(overdue.state, STATES.SUSPENDED);
  overdue.end();
  assert.equal(overdue.toRows().subscription.status, 'ENDED');
});
