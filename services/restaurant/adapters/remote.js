'use strict';
class Entitlements { // puerto: plan, límites y configuración vigentes del restaurante (caché corta)
  constructor(client, ttlMs = 8000) { this.client = client; this.ttl = ttlMs; this.cache = new Map(); }
  async forTenant(id) {
    const hit = this.cache.get(id);
    if (hit && hit.exp > Date.now()) return hit.value;
    const value = await this.client.get(`/internal/tenants/${id}/entitlements`);
    this.cache.set(id, { value, exp: Date.now() + this.ttl });
    return value;
  }
  async bySlug(slug) { return this.client.get(`/internal/tenants/by-slug/${encodeURIComponent(slug)}`); }
}
module.exports = { Entitlements };
