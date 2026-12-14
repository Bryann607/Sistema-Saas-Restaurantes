'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const kit = require('../packages/kit');
const { closeTestDatabase } = require('./database-cleanup');
const R = require('../services/tenant/adapters/repository');

test('export tiene vencimiento y el cierre conserva el historial de suscripción', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-phase6-'));
  const previous = process.env.DATA_DIR;
  process.env.DATA_DIR = dir;
  let db;
  try {
    db = await kit.openDatabase({ service: 'tenant_phase6', schemaDir: path.join(__dirname, '..', 'services', 'tenant') });
    const exports = new R.ExportRepository(db);
    await exports.save({ token: 'exp-1', tenantId: 9, payload: { tenant: { id: 9 } }, expiresAt: '2026-12-05T12:00:00.000Z', createdAt: '2026-12-04T12:00:00.000Z' });
    assert.deepEqual((await exports.get('exp-1')).payload, { tenant: { id: 9 } });

    const plans = new R.PlanRepository(db);
    const planId = await plans.insert({ code: 'TEST', name: 'Prueba', description: '', price_monthly: 10, currency: 'PEN', max_tables: 1, max_staff: 1, max_dishes: 10, max_branches: 1, features: ['pos'], active: true, highlight: false, sort_order: 9 });
    const tenants = new R.TenantRepository(db);
    const tenantId = await tenants.insert({ slug: 'cerrado', name: 'Cerrado', status: 'ACTIVE', plan_id: planId, owner_name: 'Dueño', owner_email: 'dueno@cerrado.pe', trial_ends_at: null, created_at: '2026-12-04T12:00:00.000Z' });
    const subs = new R.SubscriptionRepository(db);
    await subs.insert({ tenant_id: tenantId, plan_id: planId, status: 'activa', period_start: '2026-12-01T00:00:00.000Z', period_end: '2027-01-01T00:00:00.000Z', amount: 10, currency: 'PEN', created_at: '2026-12-01T00:00:00.000Z' });
    await subs.update((await subs.current(tenantId)).id, { status: 'cancelada' });
    assert.equal((await subs.current(tenantId)).status, 'cancelada');
  } finally {
    try { await closeTestDatabase(db, 'tenant_phase6'); }
    finally {
      if (previous == null) delete process.env.DATA_DIR; else process.env.DATA_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});
