# Contextos delimitados

| Contexto | Servicio | Módulos principales | Agregado raíz | Eventos de dominio que publica | Comunicación |
|---|---|---|---|---|---|
| Tenants e identidad | tenant / identity | alta de restaurante, sucursales, usuarios, roles, login y suplantación | `Tenant` con `Branch` (tenant); `UserAccount` y `LoginAttempts` (identity) | `tenant.registered`, `tenant.closed`, `tenant.export_requested`, `tenant.status_changed`, `branch.created`, `branch.updated`, `branding.updated`, `auth.login`, `auth.login_failed`, `auth.locked`, `auth.password_changed`, `staff.created`, `staff.updated`, `support.impersonation`, `support.password_reset` | HTTP interno y eventos |
| Suscripciones | tenant | planes, suscripción, facturas y ciclo de cobro | `Subscription` | `plan.created`, `plan.updated`, `plan.changed`, `invoice.issued`, `invoice.paid`, `invoice.voided`, `tenant.status_changed` | HTTP interno con entitlements |
| Catálogo | restaurant | categorías, platos, mesas y métodos de pago | `Dish`, `DiningTable` y `PaymentMethod` | `catalog.category_created`, `catalog.dish_created`, `catalog.price_changed` | repositorio propio y HTTP gateway |
| Pedidos | restaurant | pedidos, líneas, estados y comandas | `Order` con `OrderLine` | `order.created`, `order.line_advanced`, `order.line_cancelled`, `order.bill_requested`, `order.cancelled` | dominio local y EventBus |
| Cocina KDS | restaurant | tablero y canal SSE | proyección de lectura (sin agregado por diseño, ver abajo) | no publica eventos de dominio; consume eventos del EventBus para actualizar el canal SSE | Observer/EventBus y polling respaldo |
| Inventario | inventory | insumos, recetas, movimientos y reposiciones | `Ingredient` con sus movimientos | `inventory.minimum_reached` | eventos internos desde restaurant y publicación al servicio de soporte |
| Caja | restaurant | turnos, pagos, comprobantes y extornos | `CashShift` y `Payment` | `order.paid`, `order.partial_payment`, `payment.refunded`, `shift.opened`, `shift.closed` | repositorio propio y eventos |
| Reportes | restaurant / tenant | ventas, uso, métricas y suscripciones | proyección de lectura (sin agregado por diseño, ver abajo) | no publica eventos de dominio | consultas locales y HTTP interno |
| Soporte | support | tickets, bitácora de eventos y monitor de salud | `Ticket` con sus mensajes | `ticket.created`, `ticket.updated`, `monitor.service_down`, `monitor.service_recovered` | HTTP interno y almacenamiento de eventos |

## Agregados por contexto

Todos los agregados siguen la misma forma que `Order`, `Subscription` e `Ingredient`: estado privado, fábricas `create/fromRow(s)`, métodos que protegen las invariantes, eventos de dominio pendientes (`pullEvents()`) y cambios para persistir (`pullChanges()`). El dominio no accede a la base de datos ni a HTTP; los casos de uso cargan el agregado, ejecutan el método y persisten el resultado.

| Agregado | Archivo | Invariantes que protege |
|---|---|---|
| `Tenant` + `Branch` | `services/tenant/domain/tenant-aggregate.js` | altas abiertas, plan disponible, dirección válida y libre, transiciones de estado, motivo de suspensión, ampliación de prueba, límite de sedes activas del plan |
| `Subscription` | `services/tenant/domain/subscription.js` | cambio de plan según uso, cierre, suspensión por falta de pago |
| `UserAccount` | `services/identity/domain/user-account.js` | política de contraseña, rol válido, cuenta del dueño intocable, límite de personal, no desactivarse a uno mismo |
| `LoginAttempts` | `services/identity/domain/user-account.js` | aviso al 3.er fallo, bloqueo al 4.º, expiración del bloqueo |
| `Dish`, `DiningTable`, `PaymentMethod` | `services/restaurant/domain/catalog-aggregates.js` | categoría existente, límites de platos y mesas del plan, número de mesa único, el efectivo no se desactiva, métodos propios solo en Pro, evento de cambio de precio |
| `Order` + `OrderLine` | `services/restaurant/domain/order-aggregate.js` | estados de línea, cuenta solicitada o cerrada, total desde líneas activas |
| `CashShift` | `services/restaurant/domain/cash-aggregates.js` | un solo turno abierto por persona, efectivo esperado, no cerrar dos veces, diferencia de caja |
| `Payment` | `services/restaurant/domain/cash-aggregates.js` | extornos solo de Administración, con motivo y sin superar el saldo reembolsable |
| `Ingredient` | `services/inventory/domain/inventory.js` | stock no negativo, consumo idempotente, reposición solo suma al recibirse |
| `Ticket` + mensajes | `services/support/domain/ticket-aggregate.js` | transiciones válidas, tickets cerrados sin respuestas, aislamiento por tenant, notas internas que no cambian el estado |

Pruebas de dominio puro: `tests/ddd-order.test.js`, `tests/ddd-subscription.test.js`, `tests/ddd-inventory.test.js` y `tests/ddd-aggregates.test.js`.

## Proyecciones de lectura (Cocina KDS y Reportes)

Estos dos contextos no tienen agregado porque **no tienen invariantes que proteger**: no deciden ni cambian estado de negocio, solo proyectan el de otros contextos. Son el lado de consulta (CQRS ligero):

- **Cocina KDS** (`kds-stream.js`): consume los eventos de `Order` por el EventBus, los filtra por tenant y sucursal, elimina duplicados y los emite por SSE. Las transiciones de las líneas las decide `Order`.
- **Reportes** (`report-service.js`): consultas de solo lectura sobre pedidos, pagos y suscripciones. No escribe.

Forzar un agregado en una proyección sin reglas sería modelar por modelar; la regla de DDD es que cada cambio de estado pase por un agregado, y aquí ninguno ocurre.

## Lenguaje ubicuo

- **Comanda:** el pedido que agrupa los productos solicitados y su preparación.
- **Línea:** un producto y su cantidad dentro de una comanda; avanza por sus propios estados.
- **Cuenta:** el importe pendiente del pedido. Solicitarla inicia el cobro, pero no equivale a registrar un pago.
- **Consumo:** salida de insumos calculada desde la receta cuando una línea pasa a preparación; se identifica para evitar duplicados.
- **Reposición:** solicitud de abastecimiento; aprobarla no modifica el stock, recibirla registra la entrada.
- **Entitlement:** conjunto de límites y funciones habilitados por el plan de un tenant, consultado por los demás servicios.
