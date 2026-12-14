'use strict';
// Pruebas de dominio puro (sin base de datos) de los agregados de Soporte, Identidad, Tenants, Catálogo y Caja.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Ticket } = require('../services/support/domain/ticket-aggregate');
const { UserAccount, LoginAttempts } = require('../services/identity/domain/user-account');
const { Tenant } = require('../services/tenant/domain/tenant-aggregate');
const { Dish, DiningTable, PaymentMethod } = require('../services/restaurant/domain/catalog-aggregates');
const { CashShift, Payment } = require('../services/restaurant/domain/cash-aggregates');

const code = (fn) => { try { fn(); } catch (e) { return e.code; } return null; };
const AT = '2026-01-01T10:00:00.000Z';
const hash = (p) => `h:${p}`;
const verify = (p, h) => h === `h:${p}`;

test('Ticket: abre con mensaje inicial, aísla por tenant y protege la conversación', () => {
  const user = { name: 'Ana', role: 'ADMINISTRADOR' };
  const t = Ticket.open({ tenantId: 7, tenantSlug: 'a', subject: 'Hola', category: 'TECNICO', priority: 'HIGH', user, body: 'Ayuda', at: AT });
  assert.equal(t.pullMessages().length, 1);
  assert.deepEqual(t.pullEvents(), [{ type: 'ticket.created', data: { priority: 'HIGH' } }]);
  assert.equal(code(() => Ticket.open({ tenantId: 7, subject: 'x', category: 'RARA', priority: 'HIGH', user, body: 'b', at: AT })), 'BAD_REQUEST');

  const row = { id: 5, tenant_id: 7, status: 'OPEN', priority: 'NORMAL', assigned_to: null };
  assert.equal(code(() => Ticket.fromRow(row).assertBelongsTo(8)), 'NOT_FOUND');
  const open = Ticket.fromRow(row);
  open.replyAsSupport({ name: 'Soporte' }, { body: 'Mirando', internal: false }, AT);
  assert.deepEqual(open.pullChanges(), { status: 'IN_PROGRESS', last_author_role: 'SUPERADMIN', assigned_to: 'Soporte', updated_at: AT });
  const note = Ticket.fromRow(row);
  note.replyAsSupport({ name: 'Soporte' }, { body: 'nota', internal: true }, AT);
  assert.deepEqual(note.pullChanges(), {}); // una nota interna no cambia el estado
  assert.equal(code(() => Ticket.fromRow({ ...row, status: 'CLOSED' }).replyAsCustomer(user, 'otra', AT)), 'CONFLICT');
  const waiting = Ticket.fromRow({ ...row, status: 'WAITING_CUSTOMER' });
  waiting.replyAsCustomer(user, 'respondo', AT);
  assert.equal(waiting.status, 'OPEN');
});

test('Ticket: solo permite transiciones válidas y emite ticket.updated', () => {
  const t = Ticket.fromRow({ id: 5, tenant_id: 7, status: 'CLOSED' });
  assert.equal(code(() => t.update({ status: 'OPEN' }, AT)), 'UNPROCESSABLE');
  const ok = Ticket.fromRow({ id: 5, tenant_id: 7, status: 'OPEN' });
  ok.update({ status: 'RESOLVED', assignedTo: '' }, AT);
  assert.deepEqual(ok.pullEvents(), [{ type: 'ticket.updated', data: { ticketId: 5, status: 'RESOLVED', assigned_to: null } }]);
  assert.equal(code(() => ok.update({ priority: 'MAXIMA' }, AT)), 'BAD_REQUEST');
});

test('UserAccount: contratación, límites del plan y reglas de la cuenta del dueño', () => {
  const admin = { role: 'ADMINISTRADOR', sub: 1, name: 'Dueño' };
  const ctx = { hash, staff: { active: 1, max: 2 }, now: AT };
  const hired = UserAccount.hireStaff(admin, { tenantId: 7, name: 'Luis', email: 'l@x.pe', role: 'MESERO', password: 'Clave2026' }, ctx);
  assert.equal(hired.toRow().must_change_password, true);
  assert.deepEqual(hired.pullEvents(), [{ type: 'staff.created', data: { role: 'MESERO' } }]);
  assert.equal(code(() => UserAccount.hireStaff(admin, { tenantId: 7, name: 'L', email: 'l@x.pe', role: 'MESERO', password: 'Clave2026' }, { ...ctx, staff: { active: 2, max: 2 } })), 'PLAN_LIMIT');
  assert.equal(code(() => UserAccount.hireStaff(admin, { tenantId: 7, name: 'L', email: 'l@x.pe', role: 'MESERO', password: 'corta' }, ctx)), 'BAD_REQUEST');
  assert.equal(code(() => UserAccount.hireStaff({ role: 'MESERO' }, { tenantId: 7, name: 'L', email: 'l@x.pe', role: 'MESERO', password: 'Clave2026' }, ctx)), 'FORBIDDEN');

  const owner = UserAccount.fromRow({ id: 1, tenant_id: 7, role: 'ADMINISTRADOR', is_owner: true, active: true });
  assert.equal(code(() => owner.updateByAdmin({ role: 'ADMINISTRADOR', sub: 2 }, { role: 'MESERO' }, { hash })), 'FORBIDDEN');
  assert.equal(code(() => owner.updateByAdmin({ role: 'SUPERADMIN', sub: 99 }, { active: false }, { hash })), 'FORBIDDEN');
  const inactive = UserAccount.fromRow({ id: 9, tenant_id: 7, role: 'MESERO', active: false });
  assert.equal(UserAccount.needsCapacityCheck(inactive, { active: true }), true);
  assert.equal(code(() => inactive.updateByAdmin(admin, { active: true }, { hash, staff: { active: 2, max: 2 } })), 'PLAN_LIMIT');
});

test('UserAccount: cambio de contraseña y autenticación; LoginAttempts avisa y bloquea', () => {
  const acc = UserAccount.fromRow({ id: 3, tenant_id: 7, active: true, password_hash: hash('Clave2026') });
  assert.equal(acc.canAuthenticate('Clave2026', verify), true);
  assert.equal(UserAccount.fromRow({ ...acc.toRow(), active: false }).canAuthenticate('Clave2026', verify), false);
  assert.equal(code(() => acc.changePassword({ current: 'mala', next: 'Nueva2026' }, { verify, hash })), 'BAD_REQUEST');
  assert.equal(code(() => acc.changePassword({ current: 'Clave2026', next: 'Clave2026' }, { verify, hash })), 'BAD_REQUEST');
  acc.changePassword({ current: 'Clave2026', next: 'Nueva2026' }, { verify, hash });
  assert.deepEqual(acc.pullChanges(), { password_hash: hash('Nueva2026'), must_change_password: false });

  const now = new Date(AT);
  let state = null;
  let last;
  for (let i = 1; i <= 4; i++) {
    last = LoginAttempts.fromState(state).registerFailure(now);
    state = { failures: last.failures, locked_until: last.lockedUntil };
    if (i === 3) assert.equal(last.warn, true);
  }
  assert.equal(last.locked, true);
  assert.equal(code(() => LoginAttempts.fromState(state).assertNotLocked(now)), 'TOO_MANY_REQUESTS');
  LoginAttempts.fromState(state).assertNotLocked(new Date('2026-01-01T12:00:00.000Z')); // el bloqueo expira
});

test('Tenant: alta con prueba gratuita, ciclo de vida y límite de sucursales activas', () => {
  const plan = { id: 1, code: 'BASICO', active: true };
  const base = { plan, restaurant: { name: 'Mi Chifa', slug: 'mi-chifa' }, owner: { name: 'Ana', email: 'a@a.pe' }, settings: { signupsOpen: true, trialDays: 14 }, now: AT, slugTaken: false };
  const t = Tenant.register(base);
  assert.equal(t.status, 'TRIAL');
  assert.equal(t.trialEndsAt, '2026-01-15T10:00:00.000Z');
  assert.deepEqual(t.pullEvents(), [{ type: 'tenant.registered', data: { slug: 'mi-chifa', plan: 'BASICO' } }]);
  assert.equal(code(() => Tenant.register({ ...base, settings: { signupsOpen: false, trialDays: 14 } })), 'FORBIDDEN');
  assert.equal(code(() => Tenant.register({ ...base, plan: { ...plan, active: false } })), 'BAD_REQUEST');
  assert.equal(code(() => Tenant.register({ ...base, restaurant: { name: 'x', slug: 'admin' } })), 'BAD_REQUEST');
  assert.equal(code(() => Tenant.register({ ...base, slugTaken: true })), 'CONFLICT');

  const active = Tenant.fromRows({ id: 1, status: 'ACTIVE', trial_ends_at: AT });
  assert.equal(code(() => active.changeStatus('TRIAL')), 'UNPROCESSABLE');
  active.changeStatus('SUSPENDED');
  assert.deepEqual(active.pullChanges(), { status: 'SUSPENDED', suspend_reason: 'MANUAL' });
  assert.equal(active.pullEvents()[0].type, 'tenant.status_changed');

  const suspended = Tenant.fromRows({ id: 2, status: 'SUSPENDED', trial_ends_at: '2025-12-01T00:00:00.000Z' });
  const { trialEndsAt } = suspended.applyAdminPatch({ extendTrialDays: 7 }, AT);
  assert.equal(trialEndsAt, '2026-01-08T10:00:00.000Z'); // vencida: se extiende desde hoy
  assert.equal(suspended.status, 'TRIAL');

  const branches = [{ id: 1, name: 'Centro', code: 'C', active: true }, { id: 2, name: 'Sur', code: 'S', active: false }];
  const t2 = Tenant.fromRows({ id: 3, status: 'ACTIVE' }, branches);
  assert.equal(t2.branchCount, 1); // las sedes inactivas no cuentan
  assert.equal(code(() => t2.addBranch({ name: 'Norte' }, { maxBranches: 1 })), 'PLAN_LIMIT');
  assert.equal(t2.addBranch({ name: 'Ñandú Café' }, { maxBranches: 2 }).code, 'NANDU-CAFE');
  assert.equal(code(() => t2.updateBranch(99, { name: 'x' })), 'NOT_FOUND');
});

test('Catálogo: Dish, DiningTable y PaymentMethod protegen sus invariantes', () => {
  assert.equal(code(() => Dish.create({ name: 'A' }, { categoryExists: false, maxDishes: null, activeDishes: 0 })), 'BAD_REQUEST');
  assert.equal(code(() => Dish.create({ name: 'A' }, { categoryExists: true, maxDishes: 3, activeDishes: 3 })), 'PLAN_LIMIT');
  const dish = Dish.fromRow({ id: 1, name: 'Chaufa', price: 20, active: false });
  assert.equal(code(() => dish.update({ active: true }, { categoryExists: true, maxDishes: 1, activeDishes: 1 })), 'PLAN_LIMIT');
  dish.update({ price: 25 }, { categoryExists: true, maxDishes: 1, activeDishes: 1 });
  assert.deepEqual(dish.pullEvents(), [{ type: 'catalog.price_changed', data: { dish: 'Chaufa', from: 20, to: 25 } }]);
  assert.deepEqual(dish.pullChanges(), { price: 25 });

  assert.equal(code(() => DiningTable.create({ number: 1 }, { maxTables: 2, tableCount: 2, numberTaken: false })), 'PLAN_LIMIT');
  assert.equal(code(() => DiningTable.create({ number: 1 }, { maxTables: null, tableCount: 0, numberTaken: true })), 'CONFLICT');
  assert.equal(code(() => DiningTable.fromRow({ id: 1, number: 1, status: 'OCUPADA' }).update({ active: false }, { numberTaken: false })), 'CONFLICT');
  assert.equal(code(() => DiningTable.fromRow({ id: 1, number: 1, status: 'DISPONIBLE' }).update({ number: 2 }, { numberTaken: true })), 'CONFLICT');

  const existing = [{ name: 'Yape' }];
  assert.equal(code(() => PaymentMethod.create({ name: 'Dinero', code: 'D' }, { features: [], existing })), 'PLAN_LIMIT');
  assert.equal(code(() => PaymentMethod.create({ name: 'yape', code: 'Y' }, { features: ['custom_payment_methods'], existing })), 'CONFLICT');
  assert.equal(PaymentMethod.create({ name: 'Plin', code: 'P' }, { features: ['custom_payment_methods'], existing }).toRow().sort_order, 2);
  assert.equal(code(() => PaymentMethod.fromRow({ code: 'EFECTIVO' }).update({ active: false })), 'CONFLICT');
});

test('Caja: CashShift calcula el efectivo esperado y no se cierra dos veces', () => {
  const pays = [{ method_code: 'EFECTIVO', method_name: 'Efectivo', amount: 30 }, { method_code: 'YAPE', method_name: 'Yape', amount: 20 }];
  assert.equal(code(() => CashShift.open({ cashierId: 1, cashierName: 'Caja', openedBy: 'Admin', openingAmount: 100, at: AT }, { alreadyOpen: true })), 'CONFLICT');
  assert.equal(code(() => CashShift.assertCanCollect(null)), 'CONFLICT');
  const opened = CashShift.open({ cashierId: 1, cashierName: 'Caja', openedBy: 'Admin', openingAmount: 100, at: AT }, { alreadyOpen: false });
  assert.deepEqual(opened.pullEvents(), [{ type: 'shift.opened', data: { cashier: 'Caja', openingAmount: 100 } }]);

  const shift = CashShift.fromRow({ id: 4, status: 'ABIERTO', opening_amount: 100, cashier_name: 'Caja' });
  assert.equal(shift.expectedCash(pays), 130); // solo el efectivo entra a la caja
  const view = shift.summary(pays);
  assert.deepEqual(view.byMethod, { Efectivo: 30, Yape: 20 });
  assert.equal(view.totalCollected, 50);
  assert.deepEqual(shift.close({ closingAmount: 125, at: AT }, pays), { at: AT, closing_amount: 125, expected_cash: 130 });
  assert.deepEqual(shift.pullEvents(), [{ type: 'shift.closed', data: { cashier: 'Caja', difference: -5 } }]);
  assert.equal(code(() => shift.close({ closingAmount: 1, at: AT }, pays)), 'CONFLICT');
});

test('Caja: Payment limita los extornos al saldo reembolsable y a Administración', () => {
  assert.equal(code(() => Payment.authorizeRefund({ role: 'CAJERO' }, 'motivo válido')), 'FORBIDDEN');
  assert.equal(code(() => Payment.authorizeRefund({ role: 'ADMINISTRADOR' }, 'ab')), 'BAD_REQUEST');
  Payment.authorizeRefund({ role: 'ADMINISTRADOR' }, 'cliente insatisfecho');
  const pay = Payment.fromRow({ id: 9, order_id: 3, amount: 50 });
  assert.equal(code(() => pay.refund({ reason: 'x' }, { alreadyRefunded: 40 })), 'BAD_REQUEST'); // excede el saldo
  assert.equal(code(() => pay.refund({ reason: 'x', amount: 0 }, { alreadyRefunded: 0 })), 'BAD_REQUEST');
  const r = pay.refund({ reason: 'cliente insatisfecho', amount: 15 }, { alreadyRefunded: 10 });
  assert.equal(r.remaining, 25);
  assert.equal(r.record.amount, 15);
  assert.equal(pay.pullEvents()[0].type, 'payment.refunded');
});
