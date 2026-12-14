'use strict';
const { E } = require('../../../packages/kit');
const { ROLES } = require('./roles');
const P = require('./policies');

// Patrón DDD Aggregate (Identidad): UserAccount protege las reglas de la cuenta de una persona:
// política de contraseña, rol válido, cuenta del dueño intocable, límites de personal del plan
// y desactivación. Recibe las funciones de hash/verificación para mantener el dominio puro.
class UserAccount {
  #row;
  #changes = {};
  #pendingEvents = [];

  constructor(row) { this.#row = { ...row }; }

  static fromRow(row) { return new UserAccount(row); }

  // Alta de personal por un administrador. `staff` = { active, max } para el límite del plan.
  static hireStaff(actor, { tenantId, name, email, role, password, branchId = null }, { hash, staff, now }) {
    P.assertCanManageStaff(actor);
    P.assertValidStaffRole(role);
    P.assertPasswordPolicy(password);
    UserAccount.assertStaffCapacity(staff);
    const account = new UserAccount({
      tenant_id: tenantId, branch_id: branchId, email, name, role, password_hash: hash(password),
      active: true, is_owner: false, must_change_password: true, created_at: now,
    });
    account.#raise('staff.created', { role });
    return account;
  }

  static registerOwner({ tenantId, name, email, password }, { hash, now }) {
    P.assertPasswordPolicy(password);
    return new UserAccount({
      tenant_id: tenantId, email, name, role: ROLES.ADMINISTRADOR, password_hash: hash(password),
      active: true, is_owner: true, must_change_password: false, created_at: now,
    });
  }

  static registerSuperadmin({ email, name, password }, { hash, now }) {
    return new UserAccount({
      tenant_id: null, email: String(email).toLowerCase(), name, role: ROLES.SUPERADMIN, password_hash: hash(password),
      active: true, is_owner: false, must_change_password: false, created_at: now,
    });
  }

  static assertStaffCapacity({ active, max } = {}) {
    if (max != null && active >= max) throw E.planLimit(`Tu plan permite hasta ${max} cuentas de personal. Mejora tu plan para agregar más.`);
  }

  get id() { return this.#row.id; }
  get tenantId() { return this.#row.tenant_id; }
  get isOwner() { return !!this.#row.is_owner; }
  get active() { return !!this.#row.active; }

  #raise(type, data) { this.#pendingEvents.push({ type, data }); }
  #apply(changes) { Object.assign(this.#row, changes); Object.assign(this.#changes, changes); }

  canAuthenticate(plain, verify) { return this.active && verify(plain, this.#row.password_hash); }

  assertBelongsTo(tenantId) {
    if (this.#row.tenant_id !== tenantId) throw E.notFound('No se encontró a esa persona.');
    return this;
  }

  changePassword({ current, next }, { verify, hash }) {
    if (!verify(current, this.#row.password_hash)) throw E.badRequest('La contraseña actual no es correcta.');
    P.assertPasswordPolicy(next);
    if (verify(next, this.#row.password_hash)) throw E.badRequest('La nueva contraseña debe ser distinta a la actual.');
    this.#apply({ password_hash: hash(next), must_change_password: false });
    this.#raise('auth.password_changed', {});
  }

  // Restablecimiento por soporte: contraseña temporal que obliga a cambiarla.
  resetPassword(temp, { hash }) {
    this.#apply({ password_hash: hash(temp), must_change_password: true });
  }

  // Edición de personal por un administrador. `staff` solo hace falta al reactivar una cuenta.
  updateByAdmin(actor, patch, { hash, staff } = {}) {
    P.assertCanManageStaff(actor, this.#row);
    const changes = {};
    if (patch.name) changes.name = patch.name;
    if (patch.branchId !== undefined) {
      if (this.isOwner) throw E.forbidden('El dueño no debe asignarse a una sucursal.');
      changes.branch_id = patch.branchId == null ? null : Number(patch.branchId);
    }
    if (patch.role && patch.role !== this.#row.role) {
      P.assertValidStaffRole(patch.role);
      if (this.isOwner) throw E.forbidden('No se puede cambiar el rol del dueño.');
      changes.role = patch.role;
    }
    if (typeof patch.active === 'boolean' && patch.active !== this.active) {
      if (this.isOwner || this.id === Number(actor.sub)) throw E.forbidden('No puedes desactivar esa cuenta.');
      if (patch.active && staff?.max != null && staff.active >= staff.max) throw E.planLimit('Alcanzaste el límite de personal de tu plan.');
      changes.active = patch.active;
    }
    if (patch.password) { P.assertPasswordPolicy(patch.password); changes.password_hash = hash(patch.password); changes.must_change_password = true; }
    if (!Object.keys(changes).length) return changes;
    this.#apply(changes);
    this.#raise('staff.updated', { userId: this.id, fields: Object.keys(changes).filter((k) => k !== 'password_hash') });
    return changes;
  }

  // ¿Va a necesitar el servicio consultar el límite de personal antes de editar?
  static needsCapacityCheck(account, patch) { return patch.active === true && !account.active; }

  toRow() { return { ...this.#row }; }
  pullChanges() { const c = this.#changes; this.#changes = {}; return c; }
  pullEvents() { const e = this.#pendingEvents; this.#pendingEvents = []; return e; }
}

// Patrón DDD Aggregate (Identidad): contador de intentos fallidos por (restaurante, correo).
// Decide cuándo avisar y cuándo bloquear; el estado persiste con { failures, locked_until }.
class LoginAttempts {
  #state;
  constructor(state) { this.#state = state ? { ...state } : null; }
  static fromState(state) { return new LoginAttempts(state); }

  assertNotLocked(now) {
    if (this.#state?.locked_until && new Date(this.#state.locked_until) > now)
      throw E.tooMany(`Demasiados intentos. Vuelve a intentarlo en ${P.minutesLeft(this.#state.locked_until, now)} minuto(s).`);
  }

  // Devuelve { failures, lockedUntil, warn, locked } listo para persistir.
  registerFailure(now) { return P.registerFailure(this.#state, now); }
}

module.exports = { UserAccount, LoginAttempts };
