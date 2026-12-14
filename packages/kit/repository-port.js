'use strict';

// Patrón Repository: contrato de persistencia para adaptadores tenant-scoped.
class RepositoryPort {
  findById() { throw new Error('RepositoryPort.findById must be implemented.'); }
  save() { throw new Error('RepositoryPort.save must be implemented.'); }
  delete() { throw new Error('RepositoryPort.delete must be implemented.'); }
  existsById() { throw new Error('RepositoryPort.existsById must be implemented.'); }
}

module.exports = { RepositoryPort };
