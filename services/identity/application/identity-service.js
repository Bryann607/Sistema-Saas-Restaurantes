'use strict';
const { E, password, jwt } = require('../../../packages/kit');
const { ROLES, STAFF_ROLES } = require('../domain/roles');
const P = require('../domain/policies');
const { UserAccount, LoginAttempts } = require('../domain/user-account');
const { randomBytes } = require('node:crypto');

const publicUser = (u) => u && ({
  id: u.id, tenantId: u.tenant_id, branchId: u.branch_id ?? null, email: u.email, name: u.name, role: u.role,
  active: !!u.active, isOwner: !!u.is_owner, mustChangePassword: !!u.must_change_password,
  createdAt: u.created_at, lastLoginAt: u.last_login_at,
});

class IdentityService {
  constructor({ users, attempts, tenants, entitlements, events, jwtSecret, clock = () => new Date() }) {
    Object.assign(this, { users, attempts, tenants, entitlements, events, jwtSecret, clock });
  }

  #token(user, tenant, extra = {}, ttl) {
    return jwt.sign({
      sub: user.id, name: user.name, role: user.role, tenantId: user.tenant_id ?? null, branchId: user.branch_id ?? null,
      tenantSlug: tenant?.slug ?? null, mcp: !!user.must_change_password, ...extra,
    }, this.jwtSecret, ttl);
  }

  async login({ slug, email, password: plain }) {
    const now = this.clock();
    let tenant = null;
    if (slug) {
      tenant = await this.tenants.bySlug(String(slug).toLowerCase());
      if (!tenant) throw E.notFound('No existe un restaurante con ese nombre en AdoboSaas.');
      if (!['ACTIVE', 'TRIAL'].includes(tenant.status))
        throw E.forbidden('El acceso de este restaurante está suspendido. Escribe a soporte de AdoboSaas para reactivarlo.');
    }
    const key = `${tenant?.id ?? 0}:${String(email || '').toLowerCase()}`;
    const attempts = LoginAttempts.fromState(await this.attempts.get(key));
    attempts.assertNotLocked(now);

    const user = await this.users.findByEmail(tenant?.id ?? null, String(email || '').toLowerCase());
    const ok = user && UserAccount.fromRow(user).canAuthenticate(plain, password.verify);
    if (!ok) {
      const next = attempts.registerFailure(now);
      await this.attempts.save(key, next, now.toISOString());
      this.events.publish(next.locked ? 'auth.locked' : 'auth.login_failed', { tenantId: tenant?.id, actor: String(email) });
      if (next.locked) throw E.tooMany(`Cuenta bloqueada ${P.LOCK_MINUTES} minutos por intentos fallidos.`);
      throw E.unauthorized(next.warn ? 'Credenciales incorrectas. Te queda 1 intento antes de bloquear el acceso 15 minutos.' : 'Correo o contraseña incorrectos.');
    }
    if (!tenant && user.role !== ROLES.SUPERADMIN) throw E.unauthorized('Correo o contraseña incorrectos.');
    await this.attempts.clear(key);
    await this.users.touchLogin(user.id, now.toISOString());
    this.events.publish('auth.login', { tenantId: tenant?.id, actor: user.email, data: { role: user.role } });
    return { token: this.#token(user, tenant), user: publicUser(user), tenant };
  }

  async me(actor) {
    if (String(actor.sub).startsWith('sa:')) return { id: actor.sub, name: actor.name, role: actor.role, tenantId: actor.tenantId, impersonatedBy: actor.imp };
    const u = await this.users.findById(Number(actor.sub));
    if (!u || !u.active) throw E.unauthorized();
    return publicUser(u);
  }

  async changePassword(actor, { current, next }) {
    const u = await this.users.findById(Number(actor.sub));
    if (!u) throw E.badRequest('La contraseña actual no es correcta.');
    const account = UserAccount.fromRow(u);
    account.changePassword({ current, next }, { verify: password.verify, hash: password.hash });
    await this.users.update(u.id, account.pullChanges());
    account.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: u.tenant_id, actor: u.email }));
    const fresh = await this.users.findById(u.id);
    const tenant = u.tenant_id ? await this.tenants.byId(u.tenant_id) : null;
    return { token: this.#token(fresh, tenant) };
  }

  // ---- Personal del restaurante ----
  async listStaff(actor, tenantId = actor.tenantId) {
    return (await this.users.listByTenant(tenantId)).map(publicUser);
  }

  async createStaff(actor, { name, email, role, password: plain, branchId = null }) {
    P.assertCanManageStaff(actor);
    const tenantId = actor.tenantId;
    const ent = await this.entitlements.forTenant(tenantId);
    const staff = { active: await this.users.countActive(tenantId), max: ent.limits.maxStaff };
    const account = UserAccount.hireStaff(actor, { tenantId, name, email, role, password: plain, branchId }, { hash: password.hash, staff, now: this.clock().toISOString() });
    if (await this.users.findByEmail(tenantId, email)) throw E.conflict('Ya existe una cuenta con ese correo en tu restaurante.');
    const id = await this.users.insert(account.toRow());
    account.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId, actor: actor.name, data: e.data }));
    return publicUser(await this.users.findById(id));
  }

  async updateStaff(actor, id, patch) {
    const target = await this.users.findById(Number(id));
    if (!target || target.tenant_id !== actor.tenantId) throw E.notFound('No se encontró a esa persona.');
    P.assertCanManageStaff(actor, target);
    const account = UserAccount.fromRow(target);
    const staff = UserAccount.needsCapacityCheck(account, patch)
      ? { active: await this.users.countActive(target.tenant_id), max: (await this.entitlements.forTenant(target.tenant_id)).limits.maxStaff }
      : undefined;
    const changes = account.updateByAdmin(actor, patch, { hash: password.hash, staff });
    if (!Object.keys(changes).length) return publicUser(target);
    await this.users.update(target.id, account.pullChanges());
    account.pullEvents().forEach((e) => this.events.publish(e.type, { tenantId: actor.tenantId, actor: actor.name, data: e.data }));
    return publicUser(await this.users.findById(target.id));
  }

  // ---- Soporte (SUPERADMIN) ----
  async impersonate(actor, { tenantId, reason }) {
    const tenant = await this.tenants.byId(Number(tenantId));
    if (!tenant) throw E.notFound('Ese restaurante no existe.');
    const token = jwt.sign({ sub: `sa:${actor.sub}`, name: `Soporte AdoboSaas (${actor.name})`, role: ROLES.ADMINISTRADOR, tenantId: tenant.id, tenantSlug: tenant.slug, imp: actor.sub, mcp: false }, this.jwtSecret, 30 * 60);
    this.events.publish('support.impersonation', { tenantId: tenant.id, actor: actor.name, data: { reason } });
    return { token, tenant, expiresInMinutes: 30 };
  }

  async resetPasswordBySupport(actor, userId) {
    const u = await this.users.findById(Number(userId));
    if (!u || !u.tenant_id) throw E.notFound('No se encontró a esa persona.');
    const temp = `Tmp${randomBytes(4).toString('hex')}9`;
    const account = UserAccount.fromRow(u);
    account.resetPassword(temp, { hash: password.hash });
    await this.users.update(u.id, account.pullChanges());
    await this.attempts.clear(`${u.tenant_id}:${u.email.toLowerCase()}`);
    this.events.publish('support.password_reset', { tenantId: u.tenant_id, actor: actor.name, data: { userId: u.id } });
    return { temporaryPassword: temp, user: publicUser(u) };
  }

  // ---- Operaciones internas (otros microservicios) ----
  async createOwner({ tenantId, name, email, password: plain }) {
    const account = UserAccount.registerOwner({ tenantId, name, email, password: plain }, { hash: password.hash, now: this.clock().toISOString() });
    if (await this.users.findByEmail(tenantId, email)) throw E.conflict('Ya existe una cuenta con ese correo.');
    const id = await this.users.insert(account.toRow());
    return publicUser(await this.users.findById(id));
  }
  async purgeTenant(tenantId) { await this.users.deleteByTenant(tenantId); }
  async usage(tenantId) { return { staffActive: await this.users.countActive(tenantId) }; }

  async ensureSuperadmin({ email, name, password: plain }) {
    if (await this.users.hasSuperadmin()) return null;
    return this.users.insert(UserAccount.registerSuperadmin({ email, name, password: plain }, { hash: password.hash, now: this.clock().toISOString() }).toRow());
  }
}
module.exports = { IdentityService, publicUser, STAFF_ROLES };
