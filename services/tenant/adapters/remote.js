'use strict';
// Adaptadores de salida hacia identity y restaurant (puertos IdentityGateway / RestaurantGateway / UsageProvider).
class IdentityGateway {
  constructor(c) { this.c = c; }
  createOwner(p) { return this.c.post('/internal/owners', p); }
  purge(tenantId) { return this.c.delete(`/internal/tenants/${tenantId}`); }
  usage(tenantId) { return this.c.get(`/internal/tenants/${tenantId}/usage`); }
}
class RestaurantGateway {
  constructor(c) { this.c = c; }
  bootstrap(p) { return this.c.post('/internal/bootstrap', p); }
  purge(tenantId) { return this.c.delete(`/internal/tenants/${tenantId}`); }
  usage(tenantId) { return this.c.get(`/internal/tenants/${tenantId}/usage`); }
}
class UsageProvider {
  constructor(identity, restaurant) { this.identity = identity; this.restaurant = restaurant; }
  async of(tenantId) {
    const [i, r] = await Promise.allSettled([this.identity.usage(tenantId), this.restaurant.usage(tenantId)]);
    return { staffActive: 0, tables: 0, dishes: 0, orders30d: 0, ...(i.value || {}), ...(r.value || {}), partial: i.status === 'rejected' || r.status === 'rejected' };
  }
}
module.exports = { IdentityGateway, RestaurantGateway, UsageProvider };
