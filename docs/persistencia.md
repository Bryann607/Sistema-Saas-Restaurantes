# Persistencia hexagonal y equivalencia con Spring Data JPA

Cada servicio define su contrato de repositorio en `application/ports.js`. Los adaptadores concretos viven en `adapters/repository.js` e implementan:

- `findById(...)`
- `save(...)`
- `delete(...)`
- `existsById(...)`
- consultas adicionales por `tenant_id`

## Equivalencia con el informe 2.3.10 y Tabla 10

| Concepto Spring Data JPA | Adaptador Node.js actual | Nota |
|---|---|---|
| `JpaRepository<T, ID>` | Clase de repositorio con métodos comunes | Contrato de puerto por servicio |
| `findById(id)` | `findById(tenantId, id)` | Incluye tenant para aislamiento |
| `save(entity)` | `save(tenantId, entity)` | Inserta o actualiza |
| `delete(entity)` / `deleteById` | `delete(tenantId, id)` | Operación acotada por tenant |
| `existsById(id)` | `existsById(tenantId, id)` | Consulta acotada por tenant |
| derived query por tenant | método explícito como `findByTenant` | Evita consultas globales |

SQLite y PostgreSQL comparten placeholders `?` mediante el adaptador de base de datos.
