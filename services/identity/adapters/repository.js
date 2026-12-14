'use strict';
// Adaptador de salida: repositorios sobre el adaptador de BD (SQLite o PostgreSQL).
const { RepositoryPort } = require('../application/ports');

// Patrón Repository (RNF01): las operaciones del puerto agregan tenant_id a cada acceso scoped.
class UserRepository extends RepositoryPort {
  constructor(db) { super(); this.db = db; }
  findById(tenantId, id) {
    if (arguments.length === 1) return this.db.get('SELECT * FROM users WHERE id = ?', [tenantId]);
    return tenantId == null
      ? this.db.get('SELECT * FROM users WHERE tenant_id IS NULL AND id = ?', [id])
      : this.db.get('SELECT * FROM users WHERE tenant_id = ? AND id = ?', [tenantId, id]);
  }
  async save(tenantId, user) {
    if (user.id != null) {
      const allowed = new Set(['email', 'name', 'role', 'password_hash', 'active', 'is_owner', 'must_change_password', 'branch_id', 'last_login_at']);
      const changes = Object.fromEntries(Object.entries(user).filter(([key]) => allowed.has(key)));
      const cols = Object.keys(changes);
      if (cols.length) {
        const scope = tenantId == null ? 'tenant_id IS NULL' : 'tenant_id = ?';
        const params = [...cols.map((key) => changes[key]), user.id, ...(tenantId == null ? [] : [tenantId])];
        await this.db.run(`UPDATE users SET ${cols.map((key) => `${key} = ?`).join(', ')} WHERE id = ? AND ${scope}`, params);
      }
      return user.id;
    }
    return this.insert({ ...user, tenant_id: tenantId });
  }
  async delete(tenantId, id) {
    if (tenantId == null) return this.db.run('DELETE FROM users WHERE tenant_id IS NULL AND id = ?', [id]);
    return this.db.run('DELETE FROM users WHERE tenant_id = ? AND id = ?', [tenantId, id]);
  }
  async existsById(tenantId, id) {
    const row = tenantId == null
      ? await this.db.get('SELECT 1 AS ok FROM users WHERE tenant_id IS NULL AND id = ?', [id])
      : await this.db.get('SELECT 1 AS ok FROM users WHERE tenant_id = ? AND id = ?', [tenantId, id]);
    return !!row;
  }
  findByEmail(tenantId, email) {
    return tenantId == null
      ? this.db.get('SELECT * FROM users WHERE tenant_id IS NULL AND lower(email) = lower(?)', [email])
      : this.db.get('SELECT * FROM users WHERE tenant_id = ? AND lower(email) = lower(?)', [tenantId, email]);
  }
  listByTenant(tenantId) { return this.db.all('SELECT * FROM users WHERE tenant_id = ? ORDER BY is_owner DESC, name', [tenantId]); }
  async countActive(tenantId) { return (await this.db.get('SELECT COUNT(*) AS n FROM users WHERE tenant_id = ? AND active = ?', [tenantId, true])).n; }
  insert(u) {
    return this.db.insert(
      'INSERT INTO users (tenant_id, branch_id, email, name, role, password_hash, is_owner, must_change_password, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      [u.tenant_id, u.branch_id ?? null, u.email, u.name, u.role, u.password_hash, !!u.is_owner, !!u.must_change_password, u.created_at]);
  }
  async update(id, changes) {
    const cols = Object.keys(changes);
    await this.db.run(`UPDATE users SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...cols.map((c) => changes[c]), id]);
  }
  touchLogin(id, at) { return this.db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [at, id]); }
  deleteByTenant(tenantId) { return this.db.run('DELETE FROM users WHERE tenant_id = ?', [tenantId]); }
  async hasSuperadmin() { return !!(await this.db.get('SELECT id FROM users WHERE role = ? LIMIT 1', ['SUPERADMIN'])); }
}
class AttemptRepository {
  constructor(db) { this.db = db; }
  get(key) { return this.db.get('SELECT * FROM login_attempts WHERE key = ?', [key]); }
  save(key, s, at) {
    return this.db.run(
      'INSERT INTO login_attempts (key, failures, locked_until, updated_at) VALUES (?,?,?,?) ON CONFLICT (key) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until, updated_at = excluded.updated_at',
      [key, s.failures, s.lockedUntil, at]);
  }
  clear(key) { return this.db.run('DELETE FROM login_attempts WHERE key = ?', [key]); }
}
module.exports = { UserRepository, AttemptRepository };
