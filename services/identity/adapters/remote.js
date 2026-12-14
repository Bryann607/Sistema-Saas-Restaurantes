'use strict';
// Adaptadores de salida hacia otros microservicios (con caché corta para no saturar al servicio de tenants).
class TenantDirectory {
  constructor(client, ttlMs = 5000) { this.client = client; this.ttl = ttlMs; this.cache = new Map(); }
  async #cached(key, loader) {
    const hit = this.cache.get(key);
    if (hit && hit.exp > Date.now()) return hit.value;
    let value;
    try { value = await loader(); } catch (e) { if (e.status === 404) value = null; else throw e; }
    this.cache.set(key, { value, exp: Date.now() + this.ttl });
    return value;
  }
  bySlug(slug) { return this.#cached(`s:${slug}`, () => this.client.get(`/internal/tenants/by-slug/${encodeURIComponent(slug)}`)); }
  byId(id) { return this.#cached(`i:${id}`, () => this.client.get(`/internal/tenants/${id}`)); }
}
class Entitlements {
  constructor(client, ttlMs = 10000) { this.client = client; this.ttl = ttlMs; this.cache = new Map(); }
  async forTenant(id) {
    const hit = this.cache.get(id);
    if (hit && hit.exp > Date.now()) return hit.value;
    const value = await this.client.get(`/internal/tenants/${id}/entitlements`);
    this.cache.set(id, { value, exp: Date.now() + this.ttl });
    return value;
  }
}
module.exports = { TenantDirectory, Entitlements };
