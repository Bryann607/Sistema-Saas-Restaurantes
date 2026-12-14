'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Ingredient } = require('../services/inventory/domain/inventory');

const ingredient = (stock = 10, minimum = 2) => Ingredient.create({
  id: 7,
  name: 'Arroz',
  unit: 'kg',
  stock,
  minimum,
  active: true,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

test('Ingredient protege stock, genera evento al llegar al mínimo y conserva movimientos', () => {
  const rice = ingredient(5, 2);
  rice.addAdjustment({ type: 'SALIDA', quantity: 3, reason: 'Uso cocina', responsible: 'Ana', at: '2026-01-02T00:00:00.000Z' });

  assert.equal(rice.stock, 2);
  assert.deepEqual(rice.pendingMovements().map((movement) => movement.type), ['SALIDA']);
  assert.deepEqual(rice.pullEvents(), [{
    type: 'inventory.minimum_reached',
    data: { ingredientId: 7, name: 'Arroz', stock: 2, minimum: 2 },
  }]);
  assert.deepEqual(rice.pullEvents(), []);
  assert.throws(
    () => rice.addAdjustment({ type: 'SALIDA', quantity: 3, reason: 'Uso cocina', responsible: 'Ana', at: '2026-01-02T00:00:00.000Z' }),
    /stock disponible/i,
  );
  assert.equal(rice.toRows().movements.length, 1);
});

test('Ingredient consume una clave de receta una sola vez y compensa sin borrar el movimiento', () => {
  const rice = ingredient(10, 1);
  const input = { orderId: 12, lineId: 3, recipeDetailId: 9, quantity: 0.5, qty: 2, at: '2026-01-02T00:00:00.000Z' };
  assert.deepEqual(rice.consume(input), { consumed: true, duplicate: false });
  assert.equal(rice.stock, 9);

  const restored = Ingredient.fromRows(rice.toRows().ingredient, rice.toRows().movements);
  assert.deepEqual(restored.consume(input), { consumed: false, duplicate: true });
  restored.compensate({ quantity: 1, reason: 'Corrección de consumo', responsible: 'Ana', at: '2026-01-03T00:00:00.000Z' });

  assert.equal(restored.stock, 10);
  assert.deepEqual(restored.toRows().movements.map((movement) => movement.type), ['SALIDA', 'COMPENSACION']);
});

test('Ingredient solo suma stock al confirmar una reposición aprobada', () => {
  const rice = ingredient(4);
  const request = rice.createReplenishmentRequest({
    quantity: 3,
    reason: 'Reposición semanal',
    requestedBy: 'Ana',
    at: '2026-01-02T00:00:00.000Z',
  });
  const approved = rice.approveReplacement({ ...request, id: 15 }, { name: 'Luis' }, '2026-01-03T00:00:00.000Z');
  assert.equal(rice.stock, 4);
  assert.equal(approved.status, 'APROBADA');
  assert.throws(
    () => rice.receiveReplacement(request, { name: 'Luis' }, '2026-01-04T00:00:00.000Z'),
    /aprobada/i,
  );

  const received = rice.receiveReplacement(approved, { name: 'Luis' }, '2026-01-04T00:00:00.000Z');
  assert.equal(received.status, 'RECIBIDA');
  assert.equal(rice.stock, 7);
  assert.equal(rice.toRows().movements[0].type, 'ENTRADA');
});
