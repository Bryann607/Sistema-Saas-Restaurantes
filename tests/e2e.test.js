'use strict';
// Prueba de integración: levanta los 5 servicios en puertos de prueba con BD temporal y recorre los flujos clave.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const ROOT = path.join(__dirname, '..');
const P = { gateway: 5400, identity: 5401, tenant: 5402, restaurant: 5403, support: 5404, inventory: 5405 };
const BASE = `http://127.0.0.1:${P.gateway}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adobo-'));
const procs = [];

const api = async (method, p, body, token, extraHeaders = {}) => {
  const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extraHeaders }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
};
const ok = async (...a) => { const r = await api(...a); assert.ok(r.status < 300, `${a[0]} ${a[1]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = (slug, email, password = 'Prueba2026') => ok('POST', '/api/identity/login', { slug, email, password }).then((r) => r.token);

before(async () => {
  const env = { ...process.env, DATA_DIR: dataDir, INTERNAL_KEY: 'test-internal', JWT_SECRET: 'test-secret', SUPERADMIN_EMAIL: 'sa@test.pe', SUPERADMIN_PASSWORD: 'Superadmin2026', HEALTH_EVERY_MS: '1000',
    IDENTITY_URL: `http://127.0.0.1:${P.identity}`, TENANT_URL: `http://127.0.0.1:${P.tenant}`, RESTAURANT_URL: `http://127.0.0.1:${P.restaurant}`, SUPPORT_URL: `http://127.0.0.1:${P.support}`, INVENTORY_URL: `http://127.0.0.1:${P.inventory}`, GATEWAY_URL: BASE };
  for (const s of ['support', 'tenant', 'identity', 'restaurant', 'inventory', 'gateway']) {
    const c = spawn(process.execPath, ['--no-warnings', path.join(ROOT, 'services', s, 'index.js')], { env: { ...env, PORT: String(P[s]) }, stdio: 'inherit' });
    procs.push(c);
  }
  for (let i = 0; i < 80; i++) { try { if ((await fetch(`${BASE}/health`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 150)); }
  await new Promise((r) => setTimeout(r, 600));
});
after(async () => {
  procs.forEach((p) => p.kill());
  await new Promise((resolve) => setTimeout(resolve, 300));
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch (e) { console.warn('[test] limpieza temporal:', e.message); }
});

let S = {}; // estado compartido entre pruebas

test('registro de restaurante con marca personalizada y plantilla Luxury', async () => {
  const plans = await ok('GET', '/api/tenants/public/plans');
  assert.deepEqual(plans.map((p) => p.code), ['BASICO', 'PRO', 'PREMIUM']);
  assert.equal((await ok('GET', '/api/tenants/public/slug-available/mi-chifa')).available, true);
  const r = await ok('POST', '/api/tenants/public/register', { planCode: 'BASICO', template: 'luxury', restaurant: { name: 'Mi Chifa', slug: 'mi-chifa', city: 'Ica' }, owner: { name: 'Ana', email: 'ana@chifa.pe', password: 'Prueba2026' }, branding: { themePreset: 'oriental', primaryColor: '#8b1a1a', tagline: 'Sabor de la casa' } });
  assert.equal(r.tenant.status, 'TRIAL');
  assert.equal(r.tenant.branding.primaryColor, '#8b1a1a');
  assert.equal((await api('GET', '/api/tenants/public/slug-available/mi-chifa')).data.available, false);
  assert.equal((await api('POST', '/api/tenants/public/register', { planCode: 'BASICO', restaurant: { name: 'X', slug: 'admin' }, owner: { name: 'Ana', email: 'a@a.pe', password: 'Prueba2026' } })).status, 400);
  S.admin = await login('mi-chifa', 'ana@chifa.pe');
  const menu = await ok('GET', '/api/restaurant/menu', null, S.admin);
  assert.equal(menu.length, 5); assert.ok(menu.flatMap((c) => c.dishes).length >= 15);
});

test('registro y acceso de cuentas nuevas en los tres planes', async () => {
  for (const planCode of ['BASICO', 'PRO', 'PREMIUM']) {
    const slug = `alta-${planCode.toLowerCase()}`;
    const email = `admin@${slug}.test`;
    await ok('POST', '/api/tenants/public/register', {
      planCode,
      template: 'luxury',
      restaurant: { name: `Restaurante ${planCode}`, slug, city: 'Ica' },
      owner: { name: `Dueño ${planCode}`, email, password: 'Prueba2026' },
      branding: {
        themePreset: 'moderno',
        primaryColor: '#2563eb',
        accentColor: '#22c3a6',
        displayName: `Restaurante ${planCode}`,
        tagline: 'Sabor de la casa',
      },
    });

    const token = await login(slug, email);
    const account = await ok('GET', '/api/tenants/my/tenant', null, token);
    assert.equal(account.plan.code, planCode);
    assert.equal(account.tenant.status, 'TRIAL');
    assert.ok((await ok('GET', '/api/restaurant/menu', null, token)).length > 0);
  }
});

test('marca: personalizar la paleta requiere pagar y las opciones avanzadas dependen del plan', async () => {
  const unpaid = await api('PUT', '/api/tenants/my/branding', { accentColor: '#ffaa00' }, S.admin);
  assert.equal(unpaid.status, 402);
  await ok('POST', '/api/tenants/my/billing/pay', { method: 'YAPE_SIMULADO' }, S.admin);
  await ok('PUT', '/api/tenants/my/branding', { accentColor: '#ffaa00', displayName: 'Mi Chifa Real' }, S.admin);
  const adv = await api('PUT', '/api/tenants/my/branding', { fontKey: 'moderna' }, S.admin);
  assert.equal(adv.status, 402);
  const bad = await api('PUT', '/api/tenants/my/branding', { primaryColor: '#f5f0eb' }, S.admin);
  assert.equal(bad.status, 422);
});

test('personal: límites del plan, política de contraseña y bloqueo por intentos', async () => {
  const roles = { MESERO: 'mesero@chifa.pe', COCINERO: 'cocina@chifa.pe', CAJERO: 'caja@chifa.pe', GERENTE: 'gerente@chifa.pe' };
  for (const [role, email] of Object.entries(roles)) await ok('POST', '/api/identity/staff', { name: role, email, role, password: 'Prueba2026' }, S.admin);
  assert.equal((await api('POST', '/api/identity/staff', { name: 'x', email: 'weak@chifa.pe', role: 'MESERO', password: 'abc' }, S.admin)).status, 400);
  S.mesero = await login('mi-chifa', 'mesero@chifa.pe'); S.cocina = await login('mi-chifa', 'cocina@chifa.pe'); S.caja = await login('mi-chifa', 'caja@chifa.pe');
  assert.equal((await api('POST', '/api/identity/staff', { name: 'x', email: 'x@chifa.pe', role: 'MESERO', password: 'Prueba2026' }, S.mesero)).status, 403);
  const r1 = await api('POST', '/api/identity/login', { slug: 'mi-chifa', email: 'gerente@chifa.pe', password: 'mala1' });
  const r2 = await api('POST', '/api/identity/login', { slug: 'mi-chifa', email: 'gerente@chifa.pe', password: 'mala2' });
  const r3 = await api('POST', '/api/identity/login', { slug: 'mi-chifa', email: 'gerente@chifa.pe', password: 'mala3' });
  const r4 = await api('POST', '/api/identity/login', { slug: 'mi-chifa', email: 'gerente@chifa.pe', password: 'mala4' });
  assert.deepEqual([r1.status, r2.status, r3.status, r4.status], [401, 401, 401, 429]);
  assert.match(r3.data.error.message, /1 intento/);
  assert.equal((await api('POST', '/api/identity/login', { slug: 'mi-chifa', email: 'gerente@chifa.pe', password: 'Prueba2026' })).status, 429);
});

test('flujo completo: mesa → cocina → entrega → cuenta → turno → cobro → comprobante', async () => {
  const tables = await ok('GET', '/api/restaurant/tables', null, S.mesero);
  const menu = (await ok('GET', '/api/restaurant/menu', null, S.mesero)).flatMap((c) => c.dishes);
  const chaufa = menu.find((d) => d.name.startsWith('Arroz chaufa')); const chicha = menu.find((d) => d.name.startsWith('Chicha'));
  let order = await ok('POST', '/api/restaurant/orders', { type: 'MESA', tableId: tables[0].id, lines: [{ dishId: chaufa.id, qty: 2 }, { dishId: chicha.id, qty: 1 }] }, S.mesero);
  assert.equal(order.total, 76); assert.equal(order.status, 'PENDIENTE');
  assert.equal(order.lines.find((l) => l.station === 'DIRECTO').status, 'LISTO'); // bebidas no pasan por cocina
  // el mesero no puede cocinar; cocina no puede entregar
  const cl = order.lines.find((l) => l.station === 'COCINA');
  assert.equal((await api('POST', `/api/restaurant/lines/${cl.id}/advance`, {}, S.mesero)).status, 403);
  await ok('POST', `/api/restaurant/lines/${cl.id}/advance`, {}, S.cocina);
  assert.equal((await ok('GET', '/api/restaurant/kitchen/board', null, S.cocina)).preparing.length, 1);
  await ok('POST', `/api/restaurant/lines/${cl.id}/advance`, {}, S.cocina);
  assert.equal((await api('POST', `/api/restaurant/lines/${cl.id}/advance`, {}, S.cocina)).status, 403);
  // no se puede pedir la cuenta antes de entregar
  assert.equal((await api('POST', `/api/restaurant/orders/${order.id}/bill`, {}, S.mesero)).status, 409);
  assert.equal((await ok('GET', '/api/restaurant/waiter/ready', null, S.mesero)).length, 2);
  for (const l of order.lines) await ok('POST', `/api/restaurant/lines/${l.id}/advance`, {}, S.mesero);
  // consumo adicional en la misma cuenta
  order = await ok('POST', '/api/restaurant/orders', { type: 'MESA', tableId: tables[0].id, lines: [{ dishId: chicha.id, qty: 1 }] }, S.mesero);
  assert.equal(order.lines.length, 3); assert.equal(order.total, 92);
  await ok('POST', `/api/restaurant/lines/${order.lines[2].id}/advance`, {}, S.mesero);
  order = await ok('POST', `/api/restaurant/orders/${order.id}/bill`, {}, S.mesero);
  assert.equal(order.status, 'POR_COBRAR');
  assert.equal((await ok('GET', '/api/restaurant/floor', null, S.mesero))[0].status, 'POR_COBRAR');
  // cajero sin turno no cobra
  const noShift = await api('POST', `/api/restaurant/orders/${order.id}/pay`, { payments: [{ method: 'EFECTIVO', amount: 92 }] }, S.caja);
  assert.equal(noShift.status, 409);
  const staff = await ok('GET', '/api/identity/staff', null, S.admin);
  const cashier = staff.find((s) => s.role === 'CAJERO');
  await ok('POST', '/api/restaurant/shifts', { cashierId: cashier.id, cashierName: cashier.name, openingAmount: 50 }, S.admin);
  // pago dividido: Yape exige código; efectivo con vuelto
  assert.equal((await api('POST', `/api/restaurant/orders/${order.id}/pay`, { payments: [{ method: 'YAPE', amount: 40 }] }, S.caja)).status, 400);
  assert.equal((await api('POST', `/api/restaurant/orders/${order.id}/pay`, { payments: [{ method: 'EFECTIVO', amount: 100 }] }, S.caja)).status, 400); // excede saldo
  const partial = await ok('POST', `/api/restaurant/orders/${order.id}/pay`, { payments: [{ method: 'YAPE', amount: 40, reference: 'OP123456' }] }, S.caja);
  assert.equal(partial.order.status, 'POR_COBRAR'); assert.equal(partial.order.remaining, 52);
  const paid = await ok('POST', `/api/restaurant/orders/${order.id}/pay`, { payments: [{ method: 'EFECTIVO', amount: 52, tendered: 60 }] }, S.caja);
  assert.equal(paid.order.status, 'PAGADO'); assert.equal(paid.order.payments[1].change, 8);
  assert.match(paid.receipt.number, /^B001-000001$/); assert.equal(paid.receipt.subtotal + paid.receipt.tax, 92);
  assert.equal((await ok('GET', '/api/restaurant/floor', null, S.mesero))[0].status, 'DISPONIBLE');
  const shift = await ok('GET', '/api/restaurant/shifts/mine', null, S.caja);
  assert.equal(shift.expectedCash, 102); assert.equal(shift.totalCollected, 92);
  const closed = await ok('POST', `/api/restaurant/shifts/${shift.id}/close`, { closingAmount: 100 }, S.admin);
  assert.equal(closed.difference, -2);
  const dash = await ok('GET', '/api/restaurant/dashboard', null, S.admin);
  assert.equal(dash.today.sales, 92); assert.equal(dash.today.orders, 1);
});

test('anulaciones: mesero solo antes de cocina; admin con motivo', async () => {
  const tables = await ok('GET', '/api/restaurant/tables', null, S.mesero);
  const menu = (await ok('GET', '/api/restaurant/menu', null, S.mesero)).flatMap((c) => c.dishes);
  const o = await ok('POST', '/api/restaurant/orders', { type: 'MESA', tableId: tables[1].id, lines: [{ dishId: menu[0].id, qty: 1 }, { dishId: menu[1].id, qty: 1 }] }, S.mesero);
  await ok('POST', `/api/restaurant/lines/${o.lines[0].id}/advance`, {}, S.cocina);
  assert.equal((await api('POST', `/api/restaurant/lines/${o.lines[0].id}/cancel`, { reason: 'Cliente cambió' }, S.mesero)).status, 403);
  const c1 = await ok('POST', `/api/restaurant/lines/${o.lines[0].id}/cancel`, { reason: 'Cliente cambió de opinión' }, S.admin);
  assert.equal(c1.total, o.lines[1].unitPrice);
  const c2 = await ok('POST', `/api/restaurant/lines/${o.lines[1].id}/cancel`, { reason: 'No hay insumo' }, S.mesero);
  assert.equal(c2.status, 'CANCELADO');
  assert.equal((await ok('GET', '/api/restaurant/floor', null, S.mesero))[1].status, 'DISPONIBLE');
});

test('límites del plan: mesas y delivery fuera de alcance', async () => {
  for (let n = 9; n <= 12; n++) await ok('POST', '/api/restaurant/tables', { number: n, capacity: 4 }, S.admin);
  const over = await api('POST', '/api/restaurant/tables', { number: 13, capacity: 4 }, S.admin);
  assert.equal(over.status, 402);
  const tables = await ok('GET', '/api/restaurant/tables', null, S.mesero);
  const dish = (await ok('GET', '/api/restaurant/menu', null, S.mesero))[0].dishes[0];
  assert.equal((await api('POST', '/api/restaurant/orders', { type: 'DELIVERY', customer: { name: 'Luis', phone: '999', address: 'Av. 1' }, lines: [{ dishId: dish.id }] }, S.mesero)).status, 400);
  assert.equal((await api('GET', '/api/restaurant/reports/summary?from=2026-01-01&to=2026-01-31', null, S.admin)).status, 402);
});

test('aislamiento entre restaurantes (multi-tenant)', async () => {
  await ok('POST', '/api/tenants/public/register', { planCode: 'PRO', restaurant: { name: 'Otro Local', slug: 'otro-local' }, owner: { name: 'Beto', email: 'beto@otro.pe', password: 'Prueba2026' } });
  const otro = await login('otro-local', 'beto@otro.pe');
  const otroMenu = (await ok('GET', '/api/restaurant/menu', null, otro)).flatMap((c) => c.dishes);
  const miOrder = (await ok('GET', '/api/restaurant/orders?scope=today', null, S.admin))[0];
  // un restaurante no ve pedidos del otro, ni puede pedir platillos o mesas ajenas
  assert.equal((await api('GET', `/api/restaurant/orders/${miOrder.id}`, null, otro)).status, 404);
  assert.equal((await ok('GET', '/api/restaurant/orders?scope=today', null, otro)).length, 0);
  const miTable = (await ok('GET', '/api/restaurant/tables', null, S.mesero))[0];
  assert.equal((await api('POST', '/api/restaurant/orders', { type: 'MESA', tableId: miTable.id, lines: [{ dishId: otroMenu[0].id }] }, S.mesero)).status, 400);
  assert.equal((await api('POST', `/api/restaurant/lines/${(await ok('GET', `/api/restaurant/orders/${miOrder.id}`, null, S.admin)).lines[0].id}/cancel`, { reason: 'intento cruzado' }, otro)).status, 404);
  // el personal tampoco se mezcla
  assert.equal((await ok('GET', '/api/identity/staff', null, otro)).length, 1);
  // y el login exige el restaurante correcto
  assert.equal((await api('POST', '/api/identity/login', { slug: 'otro-local', email: 'ana@chifa.pe', password: 'Prueba2026' })).status, 401);
});

test('superadmin: panel, planes, suspensión, impersonación y soporte', async () => {
  assert.equal((await api('POST', '/api/identity/login', { email: 'ana@chifa.pe', password: 'Prueba2026' })).status, 401); // dueño no entra como superadmin
  const sa = await login(undefined, 'sa@test.pe', 'Superadmin2026');
  assert.equal((await api('GET', '/api/restaurant/dashboard', null, sa)).status, 403); // superadmin no lee ventas por rutas ordinarias
  assert.equal((await api('GET', '/api/tenants/admin/stats', null, S.admin)).status, 403);
  const stats = await ok('GET', '/api/tenants/admin/stats', null, sa);
  assert.ok(stats.totals.tenants >= 1);
  const tenants = await ok('GET', '/api/tenants/admin/tenants?q=chifa', null, sa);
  const t = tenants.find((x) => x.slug === 'mi-chifa');
  // ticket del cliente atendido por soporte
  const tk = await ok('POST', '/api/support/tickets', { subject: 'Ayuda con mi logo', body: 'No sé cómo subirlo', category: 'PERSONALIZACION' }, S.admin);
  await ok('POST', `/api/support/admin/tickets/${tk.id}/messages`, { body: 'Nota interna: revisar plan', internal: true }, sa);
  const reply = await ok('POST', `/api/support/admin/tickets/${tk.id}/messages`, { body: 'Hola Ana, en Marca puedes pegar la URL del logo.' }, sa);
  assert.equal(reply.status, 'IN_PROGRESS');
  const asClient = await ok('GET', `/api/support/tickets/${tk.id}`, null, S.admin);
  assert.equal(asClient.messages.length, 2); // la nota interna no se ve
  // editar plan desde el panel
  const plans = await ok('GET', '/api/tenants/admin/plans', null, sa);
  const basico = plans.find((p) => p.code === 'BASICO');
  const upd = await ok('PUT', `/api/tenants/admin/plans/${basico.id}`, { limits: { maxTables: 20 } }, sa);
  assert.equal(upd.limits.maxTables, 20);
  await new Promise((r) => setTimeout(r, 9000)); // expira caché de entitlements
  await ok('POST', '/api/restaurant/tables', { number: 13, capacity: 4 }, S.admin);
  // impersonación auditada
  const imp = await ok('POST', '/api/identity/admin/impersonate', { tenantId: t.id, reason: 'Ayuda con ticket' }, sa);
  assert.ok((await ok('GET', '/api/restaurant/menu', null, imp.token)).length > 0);
  // suspensión corta el acceso aunque el token siga vivo
  await ok('PATCH', `/api/tenants/admin/tenants/${t.id}`, { status: 'SUSPENDED', reason: 'MANUAL' }, sa);
  assert.equal((await api('POST', '/api/identity/login', { slug: 'mi-chifa', email: 'ana@chifa.pe', password: 'Prueba2026' })).status, 403);
  await new Promise((r) => setTimeout(r, 8500));
  assert.equal((await api('GET', '/api/restaurant/menu', null, S.mesero)).status, 403);
  await ok('PATCH', `/api/tenants/admin/tenants/${t.id}`, { status: 'ACTIVE' }, sa);
  const events = await ok('GET', '/api/support/admin/events?type=support.impersonation', null, sa);
  assert.ok(events.length >= 1);
  assert.equal((await api('GET', '/api/identity/internal/owners', null)).status, 403); // rutas internas no salen por el gateway
});

test('facturación: la prueba vencida genera factura y la falta de pago suspende', async () => {
  const sa = await login(undefined, 'sa@test.pe', 'Superadmin2026');
  await ok('POST', '/api/tenants/public/register', { planCode: 'BASICO', restaurant: { name: 'Moroso SAC', slug: 'moroso' }, owner: { name: 'Mo', email: 'mo@moroso.pe', password: 'Prueba2026' } });
  const far = new Date(Date.now() + 16 * 86_400_000).toISOString();
  const r1 = await ok('POST', '/api/tenants/admin/billing/run', { asOf: far }, sa);
  assert.ok(r1.invoicesCreated >= 1);
  const later = new Date(Date.now() + 25 * 86_400_000).toISOString();
  const r2 = await ok('POST', '/api/tenants/admin/billing/run', { asOf: later }, sa);
  assert.ok(r2.suspended >= 1);
  const t = (await ok('GET', '/api/tenants/admin/tenants?q=moroso', null, sa))[0];
  assert.equal(t.status, 'SUSPENDED'); assert.equal(t.suspendReason, 'NO_PAGO');
  const inv = (await ok('GET', '/api/tenants/admin/invoices?status=PENDING', null, sa)).find((i) => i.tenantSlug === 'moroso');
  await ok('POST', `/api/tenants/admin/invoices/${inv.id}/pay`, { method: 'TRANSFERENCIA', reference: 'BCP-1' }, sa);
  assert.equal((await ok('GET', '/api/tenants/admin/tenants?q=moroso', null, sa))[0].status, 'ACTIVE');
});

test('monitor de salud', async () => {
  const sa = await login(undefined, 'sa@test.pe', 'Superadmin2026');
  const h = await ok('POST', '/api/support/admin/health/check', {}, sa);
  assert.equal(h.length, 6); assert.ok(h.every((x) => x.status === 'up'), JSON.stringify(h));
  const m = await ok('GET', '/api/support/admin/metrics', null, sa);
  assert.ok(m.ranking.length >= 1);
});
