'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { RepositoryPort } = require('../packages/kit/repository-port');
const { UserRepository } = require('../services/identity/adapters/repository');
const { BranchRepository, TenantRepository } = require('../services/tenant/adapters/repository');
const { OrderRepository } = require('../services/restaurant/adapters/repository');
const { InventoryRepository } = require('../services/inventory/adapters/repository');
const { TicketRepository } = require('../services/support/adapters/repository');

test('cada repositorio tenant-scoped implementa RepositoryPort y filtra findById por tenant_id', async () => {
  const queries = [];
  const db = {
    async get(sql, params) { queries.push({ sql, params }); return null; },
  };
  const repositories = [
    new UserRepository(db),
    new BranchRepository(db),
    new TenantRepository(db),
    new OrderRepository(db),
    new InventoryRepository(db),
    new TicketRepository(db),
  ];

  for (const repository of repositories) {
    assert.ok(repository instanceof RepositoryPort);
    for (const method of ['findById', 'save', 'delete', 'existsById']) {
      assert.equal(typeof repository[method], 'function');
      assert.notEqual(repository[method], RepositoryPort.prototype[method]);
    }
    await repository.findById(17, 29);
  }

  assert.equal(queries.length, repositories.length);
  for (let i = 0; i < queries.length; i++) {
    const query = queries[i];
    if (repositories[i] instanceof TenantRepository) assert.match(query.sql, /id\s*=\s*\?\s+AND\s+id\s*=/i);
    else assert.match(query.sql, /tenant_id\s*=/i);
    assert.ok(query.params.includes(17));
  }
});

test('RepositoryPort falla explícitamente cuando un adaptador no implementa el contrato', () => {
  const port = new RepositoryPort();
  for (const method of ['findById', 'save', 'delete', 'existsById']) {
    assert.throws(() => port[method](), new RegExp(`RepositoryPort\\.${method}`));
  }
});
