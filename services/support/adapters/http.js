'use strict';
const { v, E } = require('../../../packages/kit');
const D = require('../domain/tickets');

function registerRoutes(app, { support, monitor, entitlements }) {
  const g = app.guards; const SA = g.roles('SUPERADMIN'); const OWNERS = g.tenantUser('ADMINISTRADOR', 'GERENTE');

  // Restaurante
  app.post('/tickets', OWNERS, async (ctx) => { ctx.status(201); return support.createTicket(ctx.user, { subject: v.str(ctx.body.subject, 'El asunto', { min: 4, max: 120 }), body: v.str(ctx.body.body, 'El mensaje', { min: 5, max: 4000 }), category: v.oneOf(ctx.body.category || 'CONSULTA', 'La categoría', D.CATEGORIES) }); });
  app.get('/tickets', OWNERS, (ctx) => support.listForTenant(ctx.user));
  app.get('/tickets/:id', OWNERS, (ctx) => support.getForTenant(ctx.user, ctx.params.id));
  app.post('/tickets/:id/messages', OWNERS, (ctx) => support.replyAsTenant(ctx.user, ctx.params.id, v.str(ctx.body.body, 'El mensaje', { min: 1, max: 4000 })));
  // Auditoría del propio restaurante (función del plan Premium)
  app.get('/tenant/audit', OWNERS, async (ctx) => {
    const ent = await entitlements.forTenant(ctx.user.tenantId);
    if (!ent.features.includes('audit_log')) throw E.planLimit('La auditoría de movimientos está disponible en el plan Premium.');
    return support.listEvents({ tenantId: ctx.user.tenantId, type: ctx.query.type, limit: 200 });
  });

  // Superadmin
  app.get('/admin/tickets', SA, (ctx) => support.adminList({ status: ctx.query.status || undefined, tenantId: ctx.query.tenantId ? Number(ctx.query.tenantId) : undefined, q: ctx.query.q || undefined }));
  app.get('/admin/tickets/:id', SA, (ctx) => support.adminGet(ctx.params.id));
  app.post('/admin/tickets/:id/messages', SA, (ctx) => support.adminReply(ctx.user, ctx.params.id, { body: v.str(ctx.body.body, 'El mensaje', { min: 1, max: 4000 }), internal: !!ctx.body.internal }));
  app.patch('/admin/tickets/:id', SA, (ctx) => support.adminUpdate(ctx.user, ctx.params.id, { status: ctx.body.status ? v.oneOf(ctx.body.status, 'El estado', D.STATUSES) : undefined, priority: ctx.body.priority ? v.oneOf(ctx.body.priority, 'La prioridad', D.PRIORITIES) : undefined, assignedTo: ctx.body.assignedTo }));
  app.get('/admin/events', SA, (ctx) => support.listEvents({ tenantId: ctx.query.tenantId ? Number(ctx.query.tenantId) : undefined, type: ctx.query.type || undefined, limit: ctx.query.limit }));
  app.get('/admin/metrics', SA, () => support.metrics());
  app.get('/admin/health', SA, () => monitor.snapshot());
  app.post('/admin/health/check', SA, async () => { await monitor.checkAll(); return monitor.snapshot(); });

  // Interno
  app.post('/internal/events', g.internal, async (ctx) => { await support.record({ source: v.str(ctx.body.source, 'source', { max: 30 }), type: v.str(ctx.body.type, 'type', { max: 60 }), tenantId: ctx.body.tenantId ?? null, actor: ctx.body.actor ?? null, data: ctx.body.data || {} }); ctx.status(202); return { accepted: true }; });
}
module.exports = { registerRoutes };
