'use strict';
// Adaptador de entrada: HTTP -> casos de uso.
const { v } = require('../../../packages/kit');
const { ROLES } = require('../domain/roles');

function registerRoutes(app, svc) {
  const g = app.guards;
  app.post('/login', async (ctx) => {
    const b = ctx.body;
    return svc.login({ slug: b.slug ? v.str(b.slug, 'El restaurante', { max: 40 }) : null, email: v.str(b.email, 'El correo', { max: 120 }), password: v.str(b.password, 'La contraseña', { max: 100 }) });
  });
  app.get('/me', g.user, (ctx) => svc.me(ctx.user));
  app.post('/change-password', g.user, (ctx) => svc.changePassword(ctx.user, { current: v.str(ctx.body.current, 'La contraseña actual', { max: 100 }), next: v.str(ctx.body.next, 'La nueva contraseña', { max: 100 }) }));

  app.get('/staff', g.tenantUser(ROLES.ADMINISTRADOR, ROLES.GERENTE), (ctx) => svc.listStaff(ctx.user));
  app.post('/staff', g.tenantUser(ROLES.ADMINISTRADOR), async (ctx) => {
    const b = ctx.body;
    ctx.status(201);
    return svc.createStaff(ctx.user, { name: v.str(b.name, 'El nombre', { min: 2, max: 80 }), email: v.email(b.email), role: v.str(b.role, 'El rol', { max: 30 }), password: v.str(b.password, 'La contraseña', { max: 100 }), branchId: b.branchId ? v.num(b.branchId,'La sucursal',{integer:true,min:1}) : null });
  });
  app.patch('/staff/:id', g.tenantUser(ROLES.ADMINISTRADOR), (ctx) => {
    const b = ctx.body;
    return svc.updateStaff(ctx.user, ctx.params.id, {
      name: b.name ? v.str(b.name, 'El nombre', { min: 2, max: 80 }) : undefined,
      role: b.role, active: typeof b.active === 'boolean' ? b.active : undefined,
      branchId: b.branchId !== undefined ? (b.branchId == null ? null : v.num(b.branchId,'La sucursal',{integer:true,min:1})) : undefined,
      password: b.password ? v.str(b.password, 'La contraseña', { max: 100 }) : undefined,
    });
  });

  // Soporte
  app.post('/admin/impersonate', g.roles(ROLES.SUPERADMIN), (ctx) => svc.impersonate(ctx.user, { tenantId: v.num(ctx.body.tenantId, 'El restaurante', { integer: true, min: 1 }), reason: v.str(ctx.body.reason, 'El motivo', { min: 5, max: 200 }) }));
  app.get('/admin/tenants/:tenantId/staff', g.roles(ROLES.SUPERADMIN), (ctx) => svc.listStaff(ctx.user, Number(ctx.params.tenantId)));
  app.post('/admin/users/:id/reset-password', g.roles(ROLES.SUPERADMIN), (ctx) => svc.resetPasswordBySupport(ctx.user, ctx.params.id));

  // Internas
  app.post('/internal/owners', g.internal, async (ctx) => { ctx.status(201); return svc.createOwner({ tenantId: v.num(ctx.body.tenantId, 'tenantId', { integer: true }), name: v.str(ctx.body.name, 'El nombre', { min: 2, max: 80 }), email: v.email(ctx.body.email), password: v.str(ctx.body.password, 'La contraseña', { max: 100 }) }); });
  app.delete('/internal/tenants/:tenantId', g.internal, async (ctx) => { await svc.purgeTenant(Number(ctx.params.tenantId)); return { ok: true }; });
  app.get('/internal/tenants/:tenantId/usage', g.internal, (ctx) => svc.usage(Number(ctx.params.tenantId)));
}
module.exports = { registerRoutes };
