'use strict';
// Puertos (contratos) que el núcleo necesita. Los adaptadores en /adapters los implementan.
// UserRepository:    findById, findByEmail(tenantId,email), listByTenant, countActive(tenantId), insert, update, touchLogin, deleteByTenant, hasSuperadmin
// AttemptRepository: get(key), save(key,state), clear(key)
// TenantDirectory:   bySlug(slug), byId(id)           -> {id, slug, name, status} | null
// Entitlements:      forTenant(id)                    -> {limits:{maxStaff,...}, features:[...]}
// EventPublisher:    publish(type, {tenantId, actor, data})
const { RepositoryPort } = require('../../../packages/kit/repository-port');
module.exports = { RepositoryPort };
