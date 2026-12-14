'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventRepository } = require('../services/support/adapters/repository');

test('EventRepository parametriza y acota el LIMIT', async () => {
  const calls = [];
  const repository = new EventRepository({
    async all(sql, params) {
      calls.push({ sql, params });
      return [];
    },
  });

  await repository.list({ tenantId: 7, type: 'order', limit: 25 });
  assert.match(calls[0].sql, /LIMIT \?$/);
  assert.doesNotMatch(calls[0].sql, /LIMIT 25/);
  assert.deepEqual(calls[0].params, [7, 'order%', 25]);

  await repository.list({ limit: '1; DROP TABLE events' });
  assert.equal(calls[1].params.at(-1), 100);
  await repository.list({ limit: 9000 });
  assert.equal(calls[2].params.at(-1), 5000);
});
