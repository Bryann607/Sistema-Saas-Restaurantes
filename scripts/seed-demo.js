'use strict';
// Carga datos de demostración vía API pública (idempotente). Credenciales en el README.
const PASS = 'Luxury2026!';
const TEMP = 'Temporal2026'; // el personal nace con clave temporal y debe cambiarla (regla del sistema)
async function run(base) {
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${data?.error?.message || ''}`);
    return data;
  };
  const exists = await fetch(`${base}/api/tenants/public/tenants/luxury`).then((r) => r.ok);
  if (exists) { console.log('[seed] demo ya cargada'); return; }
  console.log('[seed] cargando restaurantes de demostración...');

  await call('POST', '/api/tenants/public/register', {
    planCode: 'BASICO', template: 'luxury',
    restaurant: { name: 'Luxury', slug: 'luxury', city: 'Chincha Alta', phone: '956000111' },
    owner: { name: 'Dueño Luxury', email: 'admin@luxury.pe', password: PASS },
    branding: { themePreset: 'oriental', displayName: 'Luxury', tagline: 'Restaurante oriental' },
  });
  const login = (email, slug = 'luxury') => call('POST', '/api/identity/login', { slug, email, password: PASS }).then((r) => r.token);
  const admin = await login('admin@luxury.pe');
  const staff = {};
  for (const [name, email, role] of [['Gabriela Gerente', 'gerente@luxury.pe', 'GERENTE'], ['Mateo Mesero', 'mesero@luxury.pe', 'MESERO'], ['Camila Cocina', 'cocina@luxury.pe', 'COCINERO'], ['Carlos Caja', 'caja@luxury.pe', 'CAJERO']])  {
    staff[role] = await call('POST', '/api/identity/staff', { name, email, role, password: TEMP }, admin);
    const first = await call('POST', '/api/identity/login', { slug: 'luxury', email, password: TEMP });
    await call('POST', '/api/identity/change-password', { current: TEMP, next: PASS }, first.token);
  }
  await call('POST', '/api/tenants/my/billing/pay', { method: 'TARJETA_SIMULADA' }, admin);

  // Un servicio completo: mesa 1 → cocina → entrega → cuenta → cobro con turno abierto
  await call('POST', '/api/restaurant/shifts', { cashierId: staff.CAJERO.id, cashierName: staff.CAJERO.name, openingAmount: 100 }, admin);
  const [mesero, cocina, caja] = await Promise.all([login('mesero@luxury.pe'), login('cocina@luxury.pe'), login('caja@luxury.pe')]);
  const menu = await call('GET', '/api/restaurant/menu', null, mesero);
  const dishes = menu.flatMap((c) => c.dishes);
  const pick = (n) => dishes.find((d) => d.name.startsWith(n)).id;
  let order = await call('POST', '/api/restaurant/orders', { type: 'MESA', tableId: (await call('GET', '/api/restaurant/tables', null, mesero))[0].id, lines: [{ dishId: pick('Arroz chaufa'), qty: 2 }, { dishId: pick('Wantán'), qty: 1 }, { dishId: pick('Chicha'), qty: 1 }] }, mesero);
  for (const l of order.lines.filter((x) => x.station === 'COCINA')) { await call('POST', `/api/restaurant/lines/${l.id}/advance`, {}, cocina); await call('POST', `/api/restaurant/lines/${l.id}/advance`, {}, cocina); }
  for (const l of order.lines) await call('POST', `/api/restaurant/lines/${l.id}/advance`, {}, mesero);
  await call('POST', `/api/restaurant/orders/${order.id}/bill`, {}, mesero);
  order = await call('GET', `/api/restaurant/orders/${order.id}`, null, caja);
  await call('POST', `/api/restaurant/orders/${order.id}/pay`, { payments: [{ method: 'EFECTIVO', amount: order.total, tendered: Math.ceil(order.total / 10) * 10 }] }, caja);
  // Una mesa con consumo abierto y un ticket de soporte
  await call('POST', '/api/restaurant/orders', { type: 'MESA', tableId: (await call('GET', '/api/restaurant/tables', null, mesero))[2].id, lines: [{ dishId: pick('Lomo saltado'), qty: 2 }] }, mesero);
  await call('POST', '/api/support/tickets', { subject: '¿Cómo agrego el logo de mi restaurante?', body: 'Quiero subir mi logo y cambiar los colores. ¿Dónde se hace?', category: 'PERSONALIZACION' }, admin);

  for (const [name, slug, plan, city, pay] of [['Sabor Criollo', 'sabor-criollo', 'PRO', 'Ica', true], ['La Cumbre Grill', 'la-cumbre', 'PREMIUM', 'Lima', true], ['Café Marea', 'cafe-marea', 'BASICO', 'Pisco', false]]) {
    await call('POST', '/api/tenants/public/register', { planCode: plan, template: 'luxury', restaurant: { name, slug, city }, owner: { name: `Dueño ${name}`, email: `admin@${slug}.pe`, password: PASS }, branding: { themePreset: plan === 'PRO' ? 'campestre' : plan === 'PREMIUM' ? 'noche' : 'moderno' } });
    if (pay) await call('POST', '/api/tenants/my/billing/pay', { method: 'YAPE_SIMULADO' }, await login(`admin@${slug}.pe`, slug));
  }
  console.log('[seed] listo. Entra con admin@luxury.pe / ' + PASS + ' en /app/luxury');
}
module.exports = { run };
