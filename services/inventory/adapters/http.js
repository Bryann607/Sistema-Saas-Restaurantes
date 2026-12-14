'use strict';
const { v, E } = require('../../../packages/kit');

function registerRoutes(app, { inventory }) {
  const g = app.guards;
  const tenant = (...roles) => async (ctx) => g.tenantUser(...(roles.length ? roles : ['ADMINISTRADOR','GERENTE','MESERO','CAJERO','COCINERO','JEFE_COCINA']))(ctx);
  app.get('/ingredients', tenant(), (ctx) => inventory.ingredients(ctx.user.tenantId));
  app.post('/ingredients', tenant('ADMINISTRADOR','GERENTE'), (ctx) => inventory.createIngredient(ctx.user.tenantId, { name: v.str(ctx.body.name,'El nombre',{min:2,max:80}), unit: v.str(ctx.body.unit,'La unidad',{min:1,max:20}), stock: ctx.body.stock || 0, minimum: ctx.body.minimum || 0 }));
  app.post('/ingredients/:id/adjust', tenant('ADMINISTRADOR','GERENTE'), (ctx) => inventory.adjust(ctx.user.tenantId, ctx.user, Number(ctx.params.id), { type: v.oneOf(ctx.body.type,'El tipo',['ENTRADA','SALIDA','AJUSTE']), quantity: ctx.body.quantity, reason: v.str(ctx.body.reason,'El motivo',{min:3,max:160}), reference: ctx.body.reference, idempotencyKey: ctx.body.idempotencyKey }));
  app.put('/recipes/:dishId', tenant('ADMINISTRADOR','GERENTE'), (ctx) => inventory.saveRecipe(ctx.user.tenantId, { dishId: Number(ctx.params.dishId), name: ctx.body.name, details: (ctx.body.details || []).map((d) => ({ ingredientId: Number(d.ingredientId), quantity: Number(d.quantity) })) }));
  app.get('/movements', tenant('ADMINISTRADOR','GERENTE','COCINERO','JEFE_COCINA'), (ctx) => inventory.movements(ctx.user.tenantId, ctx.query.ingredientId ? Number(ctx.query.ingredientId) : null));
  app.get('/replenishments', tenant('ADMINISTRADOR','GERENTE','COCINERO','JEFE_COCINA'), (ctx) => inventory.replacements(ctx.user.tenantId));
  app.post('/replenishments', tenant('ADMINISTRADOR','GERENTE','COCINERO','JEFE_COCINA'), (ctx) => inventory.requestReplacement(ctx.user.tenantId, ctx.user, { ingredientId: Number(ctx.body.ingredientId), quantity: Number(ctx.body.quantity), reason: ctx.body.reason }));
  app.post('/replenishments/:id/approve', tenant('ADMINISTRADOR','GERENTE'), (ctx) => inventory.approveReplacement(ctx.user.tenantId, ctx.user, Number(ctx.params.id)));
  app.post('/replenishments/:id/receive', tenant('ADMINISTRADOR','GERENTE'), (ctx) => inventory.receiveReplacement(ctx.user.tenantId, ctx.user, Number(ctx.params.id)));
  app.post('/movements/compensate', tenant('ADMINISTRADOR','GERENTE'), (ctx) => inventory.compensate(ctx.user.tenantId, ctx.user, { ingredientId: Number(ctx.body.ingredientId), quantity: Number(ctx.body.quantity), reason: ctx.body.reason, reference: ctx.body.reference, idempotencyKey: ctx.body.idempotencyKey }));

  app.post('/internal/consume', g.internal, (ctx) => inventory.consumePrepared(Number(ctx.body.tenantId), ctx.body));
  app.delete('/internal/tenants/:tenantId', g.internal, async (ctx) => { await inventory.inventory.db.run('DELETE FROM replenishment_requests WHERE tenant_id=?', [Number(ctx.params.tenantId)]); await inventory.inventory.db.run('DELETE FROM inventory_movements WHERE tenant_id=?', [Number(ctx.params.tenantId)]); await inventory.inventory.db.run('DELETE FROM recipe_details WHERE tenant_id=?', [Number(ctx.params.tenantId)]); await inventory.inventory.db.run('DELETE FROM recipes WHERE tenant_id=?', [Number(ctx.params.tenantId)]); await inventory.inventory.db.run('DELETE FROM ingredients WHERE tenant_id=?', [Number(ctx.params.tenantId)]); return { ok: true }; });
}
module.exports = { registerRoutes };
