'use strict';
const { v, E } = require('../../../packages/kit');

function registerRoutes(app, { catalog, orders, cashier, reports, entitlements, kds }) {
  const g = app.guards;
  const ALL = ['ADMINISTRADOR', 'ADMINISTRADOR_SUCURSAL', 'GERENTE', 'JEFE_COCINA', 'COCINERO', 'MESERO', 'CAJERO'];
  // Guard por rol + restaurante vigente (si el plan está suspendido, se corta la operación aunque el token siga vivo).
  const tenant = (...roles) => async (ctx) => {
    g.tenantUser(...(roles.length ? roles : ALL))(ctx);
    ctx.ent = await entitlements.forTenant(ctx.user.tenantId);
    if (!['TRIAL', 'ACTIVE'].includes(ctx.ent.status)) throw E.forbidden('El acceso de este restaurante está suspendido. Contacta a soporte de AdoboSaas.');
  };
  const T = (ctx) => ctx.user.tenantId;
  const id = (ctx, k = 'id') => v.num(ctx.params[k], 'El id', { integer: true, min: 1 });

  // Carta y catálogo
  app.get('/menu', tenant(), (ctx) => catalog.menu(T(ctx), { all: ['ADMINISTRADOR', 'GERENTE'].includes(ctx.user.role) && ctx.query.all === '1' }));
  app.post('/categories', tenant('ADMINISTRADOR'), async (ctx) => { ctx.status(201); return catalog.createCategory(ctx.user, { name: v.str(ctx.body.name, 'El nombre', { min: 2, max: 40 }), sortOrder: v.num(ctx.body.sortOrder ?? 0, 'El orden', { integer: true, min: 0, max: 99 }) }); });
  app.patch('/categories/:id', tenant('ADMINISTRADOR'), (ctx) => catalog.updateCategory(ctx.user, id(ctx), { ...(ctx.body.name ? { name: v.str(ctx.body.name, 'El nombre', { min: 2, max: 40 }) } : {}), ...(typeof ctx.body.active === 'boolean' ? { active: ctx.body.active } : {}), ...(ctx.body.sortOrder != null ? { sort_order: v.num(ctx.body.sortOrder, 'El orden', { integer: true, min: 0, max: 99 }) } : {}) }));
  const dishBody = (b, partial) => {
    const o = {}; const has = (k) => k in b;
    if (!partial || has('name')) o.name = v.str(b.name, 'El nombre', { min: 2, max: 80 });
    if (!partial || has('categoryId')) o.category_id = v.num(b.categoryId, 'La categoría', { integer: true, min: 1 });
    if (!partial || has('price')) o.price = v.money(b.price, 'El precio', { min: 0.01 });
    if (has('description')) o.description = v.str(b.description, 'La descripción', { max: 200, optional: true });
    if (has('photoUrl')) o.photo_url = v.url(b.photoUrl, 'La foto');
    if (!partial || has('station')) o.station = v.oneOf(b.station || 'COCINA', 'La estación', ['COCINA', 'DIRECTO']);
    if (has('active')) o.active = !!b.active;
    return o;
  };
  app.post('/dishes', tenant('ADMINISTRADOR'), async (ctx) => { ctx.status(201); return catalog.createDish(ctx.user, ctx.ent, dishBody(ctx.body, false)); });
  app.patch('/dishes/:id', tenant('ADMINISTRADOR'), (ctx) => catalog.updateDish(ctx.user, ctx.ent, id(ctx), dishBody(ctx.body, true)));

  // Mesas
  app.get('/tables', tenant(), (ctx) => catalog.tables(T(ctx), ctx.user.branchId));
  app.get('/floor', tenant(), (ctx) => orders.floor(T(ctx), ctx.user.branchId));
  app.post('/tables', tenant('ADMINISTRADOR'), async (ctx) => { ctx.status(201); return catalog.createTable(ctx.user, ctx.ent, { number: v.num(ctx.body.number, 'El número', { integer: true, min: 1, max: 999 }), capacity: v.num(ctx.body.capacity, 'La capacidad', { integer: true, min: 1, max: 30 }), floor: v.num(ctx.body.floor ?? 1, 'El piso', { integer: true, min: 1, max: 9 }) }); });
  app.patch('/tables/:id', tenant('ADMINISTRADOR'), (ctx) => catalog.updateTable(ctx.user, id(ctx), { ...(ctx.body.number ? { number: v.num(ctx.body.number, 'El número', { integer: true, min: 1, max: 999 }) } : {}), ...(ctx.body.capacity ? { capacity: v.num(ctx.body.capacity, 'La capacidad', { integer: true, min: 1, max: 30 }) } : {}), ...(ctx.body.floor ? { floor: v.num(ctx.body.floor, 'El piso', { integer: true, min: 1, max: 9 }) } : {}), ...(typeof ctx.body.active === 'boolean' ? { active: ctx.body.active } : {}) }));

  // Métodos de pago
  app.get('/payment-methods', tenant(), (ctx) => catalog.paymentMethods(T(ctx)));
  app.post('/payment-methods', tenant('ADMINISTRADOR'), async (ctx) => { const name = v.str(ctx.body.name, 'El nombre', { min: 2, max: 40 }); ctx.status(201); return catalog.createPaymentMethod(ctx.user, ctx.ent, { name, code: name.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') }); });
  app.patch('/payment-methods/:id', tenant('ADMINISTRADOR'), (ctx) => catalog.updatePaymentMethod(ctx.user, id(ctx), { active: !!ctx.body.active }));

  // Pedidos
  const lineList = (arr) => { if (!Array.isArray(arr) || !arr.length || arr.length > 40) throw E.badRequest('Agrega entre 1 y 40 productos al pedido.'); return arr.map((l) => ({ dishId: v.num(l.dishId, 'El platillo', { integer: true, min: 1 }), qty: v.num(l.qty ?? 1, 'La cantidad', { integer: true, min: 1, max: 50 }), notes: v.str(l.notes, 'La nota', { max: 120, optional: true }) })); };
  app.post('/orders', tenant('MESERO', 'ADMINISTRADOR'), async (ctx) => {
    const b = ctx.body; const c = b.customer || {}; ctx.status(201);
    return orders.create(ctx.user, ctx.ent, { requestId: ctx.id, idempotencyKey: ctx.req.headers['idempotency-key'], expectedVersion: b.expectedVersion, type: v.oneOf(b.type || 'MESA', 'El tipo', ['MESA', 'PARA_LLEVAR']), tableId: b.tableId ? v.num(b.tableId, 'La mesa', { integer: true, min: 1 }) : null, notes: v.str(b.notes, 'La nota', { max: 200, optional: true }), customer: { name: v.str(c.name, 'El cliente', { max: 80, optional: true }), phone: v.str(c.phone, 'El teléfono', { max: 20, optional: true }), address: v.str(c.address, 'La dirección', { max: 160, optional: true }) }, lines: lineList(b.lines) });
  });
  app.get('/orders', tenant('MESERO', 'ADMINISTRADOR', 'GERENTE', 'CAJERO'), (ctx) => orders.list(ctx.user, { scope: ctx.query.scope, status: ctx.query.status }));
  app.get('/orders/:id', tenant('MESERO', 'ADMINISTRADOR', 'GERENTE', 'CAJERO'), (ctx) => orders.get(ctx.user, id(ctx)));
  app.post('/orders/:id/bill', tenant('MESERO', 'ADMINISTRADOR'), (ctx) => orders.requestBill(ctx.user, id(ctx)));
  app.post('/orders/:id/cancel', tenant('MESERO', 'ADMINISTRADOR', 'GERENTE'), (ctx) => orders.cancelOrder(ctx.user, id(ctx), v.str(ctx.body.reason, 'El motivo', { min: 4, max: 120 })));
  app.post('/lines/:id/advance', tenant('COCINERO', 'JEFE_COCINA', 'MESERO', 'ADMINISTRADOR'), (ctx) => orders.advanceLine(ctx.user, id(ctx)));
  app.post('/lines/:id/cancel', tenant('MESERO', 'ADMINISTRADOR', 'GERENTE'), (ctx) => orders.cancelLine(ctx.user, id(ctx), v.str(ctx.body.reason, 'El motivo', { min: 4, max: 120 })));
  app.get('/kitchen/board', tenant('COCINERO', 'JEFE_COCINA', 'ADMINISTRADOR', 'GERENTE'), (ctx) => orders.board(T(ctx), ctx.user.branchId));
  app.get('/kitchen/stream', tenant('COCINERO', 'JEFE_COCINA', 'ADMINISTRADOR', 'GERENTE'), async (ctx) => {
    ctx.res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no', 'X-Request-Id': ctx.id });
    ctx.res.write(': connected\n\n');
    kds.subscribe(T(ctx), ctx.res, ctx.user.branchId);
    await kds.sendSnapshot(T(ctx), ctx.res, ctx.user.branchId);
    const heartbeat = setInterval(() => ctx.res.write(': heartbeat\n\n'), 20_000);
    heartbeat.unref();
    ctx.res.on('close', () => clearInterval(heartbeat));
    return { __sse: true };
  });
  app.get('/waiter/ready', tenant('MESERO', 'ADMINISTRADOR'), (ctx) => orders.ready(ctx.user));

  // Caja
  app.get('/cashier/queue', tenant('CAJERO', 'ADMINISTRADOR', 'GERENTE'), (ctx) => cashier.queue(T(ctx), ctx.user.branchId));
  app.post('/orders/:id/pay', tenant('CAJERO', 'ADMINISTRADOR'), (ctx) => {
    const list = Array.isArray(ctx.body.payments) ? ctx.body.payments : [];
    const discount = ctx.body.discount && typeof ctx.body.discount === 'object' ? { type: v.oneOf(ctx.body.discount.type || 'NINGUNO', 'El tipo de descuento', ['NINGUNO', 'PORCENTAJE', 'MONTO_FIJO']), value: ctx.body.discount.value } : undefined;
    const tip = ctx.body.tip && typeof ctx.body.tip === 'object' ? { type: v.oneOf(ctx.body.tip.type || 'NINGUNA', 'El tipo de propina', ['NINGUNA', 'PORCENTAJE', 'MONTO']), value: ctx.body.tip.value } : undefined;
    const comprobanteKind = ctx.body.comprobanteKind ? v.oneOf(ctx.body.comprobanteKind, 'El comprobante', ['BOLETA', 'NOTA_VENTA']) : 'BOLETA';
    return cashier.pay(ctx.user, ctx.ent, id(ctx), { requestId: ctx.id, idempotencyKey: ctx.req.headers['idempotency-key'], customerName: v.str(ctx.body.customerName, 'El cliente', { max: 80, optional: true }), discount, tip, comprobanteKind, payments: list.map((p) => ({ method: v.str(p.method, 'El método', { max: 40 }), amount: p.amount, tendered: p.tendered, reference: p.reference })) });
  });
  app.post('/payments/:paymentId/refund', tenant('ADMINISTRADOR'), (ctx) => cashier.refund(ctx.user, id(ctx, 'paymentId'), { requestId: ctx.id, reason: v.str(ctx.body.reason, 'El motivo', { min: 4, max: 120 }), amount: ctx.body.amount, reference: ctx.body.reference }));
  app.get('/receipts', tenant('CAJERO', 'ADMINISTRADOR', 'GERENTE'), (ctx) => cashier.receipts(T(ctx), ctx.user.branchId));
  app.get('/receipts/:id', tenant('CAJERO', 'ADMINISTRADOR', 'GERENTE'), (ctx) => cashier.receipt(ctx.user, ctx.ent, id(ctx)));
  app.get('/shifts', tenant('ADMINISTRADOR', 'GERENTE'), (ctx) => cashier.shifts(T(ctx), ctx.user.branchId));
  app.get('/shifts/mine', tenant('CAJERO'), (ctx) => cashier.myShift(ctx.user));
  app.post('/shifts', tenant('ADMINISTRADOR', 'GERENTE'), async (ctx) => { ctx.status(201); return cashier.openShift(ctx.user, { cashierId: v.str(String(ctx.body.cashierId ?? ''), 'El cajero', { max: 20 }), cashierName: v.str(ctx.body.cashierName, 'El nombre del cajero', { max: 80 }), openingAmount: v.money(ctx.body.openingAmount ?? 0, 'El monto inicial') }); });
  app.post('/shifts/:id/close', tenant('ADMINISTRADOR', 'GERENTE'), (ctx) => cashier.closeShift(ctx.user, id(ctx), { closingAmount: v.money(ctx.body.closingAmount, 'El monto contado') }));

  // Reportes y resumen
  app.get('/dashboard', tenant('ADMINISTRADOR', 'GERENTE'), (ctx) => reports.dashboard(ctx.user, ctx.ent));
  app.get('/reports/summary', tenant('ADMINISTRADOR', 'GERENTE'), (ctx) => reports.summary(ctx.user, ctx.ent, { from: ctx.query.from, to: ctx.query.to }));

  // Carta pública (plan Pro+)
  app.get('/public/:slug/menu', async (ctx) => {
    const t = await entitlements.bySlug(ctx.params.slug.toLowerCase()).catch(() => null);
    if (!t || !['TRIAL', 'ACTIVE'].includes(t.status)) throw E.notFound('Esta carta no está disponible.');
    const ent = await entitlements.forTenant(t.id);
    if (!ent.features.includes('public_menu')) throw E.notFound('Este restaurante aún no publica su carta digital.');
    return { name: ent.config.displayName, currencySymbol: ent.config.currencySymbol, categories: (await catalog.menu(t.id)).filter((c) => c.dishes.length) };
  });

  // Internas
  app.post('/internal/bootstrap', g.internal, async (ctx) => { ctx.status(201); return catalog.bootstrap(v.num(ctx.body.tenantId, 'tenantId', { integer: true }), ctx.body.template === 'vacia' ? 'vacia' : 'luxury'); });
  app.delete('/internal/tenants/:tenantId', g.internal, async (ctx) => { await catalog.purge(Number(ctx.params.tenantId)); return { ok: true }; });
  app.get('/internal/tenants/:tenantId/usage', g.internal, (ctx) => catalog.usage(Number(ctx.params.tenantId)));
}
module.exports = { registerRoutes };
