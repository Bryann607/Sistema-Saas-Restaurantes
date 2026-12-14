# Informe operativo de AdoboSaas

## 1. Alcance del informe

Este documento describe el funcionamiento actual del sistema ejecutado en local y en producción, las vistas disponibles, los actores, las rutas principales y el flujo extremo a extremo desde la selección de un plan hasta el cobro y el reporte.

AdoboSaas se ejecuta como una aplicación de microservicios detrás de un API Gateway. Está disponible en:

- Landing: `http://localhost:4000`
- Panel de superadministración: `http://localhost:4000/admin`
- Aplicación de restaurante: `http://localhost:4000/app/<slug>`
- Carta pública: `http://localhost:4000/menu/<slug>`

La ejecución local usa SQLite. La producción usa PostgreSQL. Los datos demo pueden iniciarse con `SEED_DEMO=1`.

## 2. Arquitectura general

```text
Navegador
  |
  | Landing / App restaurante / Admin
  v
API Gateway :4000
  |-- identity :4001
  |-- tenant :4002
  |-- restaurant :4003
  |-- support :4004
  +-- inventory :4005
```

El gateway:

- Sirve las aplicaciones web estáticas.
- Enruta las llamadas `/api/identity/*`, `/api/tenants/*`, `/api/restaurant/*`, `/api/support/*` e `/api/inventory/*`.
- Bloquea las rutas `/internal/*` desde Internet.
- Propaga `x-request-id`.
- Aplica limitación de tasa, CORS mínimo por diseño y cabeceras de seguridad.
- Mantiene la separación entre el navegador y los servicios internos.

### Servicios

| Servicio | Puerto | Responsabilidades |
|---|---:|---|
| Gateway | 4000 | Punto público, archivos web, proxy y seguridad |
| Identity | 4001 | Login, JWT, usuarios, roles y suplantación |
| Tenant | 4002 | Restaurantes, sucursales, planes, suscripciones y exportación |
| Restaurant | 4003 | Carta, mesas, pedidos, cocina, caja y reportes |
| Support | 4004 | Tickets, auditoría, métricas y monitoreo |
| Inventory | 4005 | Insumos, recetas, movimientos y reposiciones |

Cada microservicio mantiene:

```text
index.js          composición raíz
domain/           reglas puras
application/      casos de uso y puertos
adapters/         HTTP, repositorios y clientes remotos
schema.*.sql      SQLite y PostgreSQL
```

## 3. Actores y permisos

| Actor | Acceso principal |
|---|---|
| Superadmin | Panel global, planes, facturas, restaurantes, tickets y monitoreo |
| Administrador del restaurante | Todas las operaciones de su tenant |
| Administrador de sucursal | Operaciones limitadas a su sucursal; no administra planes |
| Gerente | Reportes, personal, operación y aprobación de caja |
| Mesero | Salón, pedidos, entrega y solicitud de cuenta |
| Cocinero / jefe de cocina | Cola y avance de preparación |
| Cajero | Turnos propios y cobros |

La autorización combina:

- Rol de JWT.
- `tenantId` para aislamiento multirrestaurante.
- Estado de la suscripción.
- Estado activo o revocado de la cuenta.
- Tabla declarativa de permisos por rol.
- `branchId` para operaciones asignadas a sucursal, según el tipo de dato.

La revocación de una cuenta o la suspensión del tenant afectan la siguiente solicitud.

## 4. Flujo de alta de un restaurante

1. El usuario abre la landing.
2. Consulta los planes disponibles.
3. Selecciona un plan y una plantilla.
4. Envía nombre, dirección, ciudad, propietario y credenciales.
5. Tenant valida dirección disponible y datos.
6. Tenant crea el restaurante y su suscripción de prueba.
7. Identity crea al propietario.
8. Restaurant crea la carta, mesas y métodos demo.
9. Si falla alguno de los pasos remotos, la operación compensa los datos creados.
10. El sistema abre `/app/<slug>`.

La suscripción comienza como `TRIAL`. Al vencer se genera facturación, aplicando gracia y posterior suspensión según el ciclo configurado.

## 5. Flujo de inicio de sesión

1. El usuario ingresa dirección del restaurante, correo y contraseña.
2. Identity busca al usuario dentro del tenant.
3. Se verifican contraseña, cuenta activa y estado del restaurante.
4. Identity devuelve un JWT con usuario, rol, tenant y sucursal.
5. El navegador guarda el token en la sesión correspondiente.
6. La aplicación carga `/api/tenants/public/tenants/<slug>` y `/api/identity/me`.
7. Según el rol, abre su pantalla inicial:
   - Administrador/Gerente: Resumen.
   - Mesero: Salón.
   - Cocina: KDS.
   - Cajero: Caja.

Una contraseña temporal obliga al usuario a cambiarla antes de operar. Los intentos fallidos llevan a bloqueo temporal al cuarto intento.

## 6. Flujo operacional de un pedido

### 6.1 Apertura de mesa

1. El mesero abre una mesa disponible.
2. Selecciona platillos de la carta.
3. Indica cantidades y notas.
4. Envía el pedido.
5. Restaurant crea o reutiliza la cuenta abierta de la mesa.
6. Las líneas nacen en `PENDIENTE` o `LISTO` si son servicio directo.
7. La mesa pasa a `OCUPADA`.
8. Se publica el evento `order.created`.

Una mesa puede recibir consumos posteriores. Consumir una cuenta ya iniciada por cocina está protegido por concurrencia optimista y versión del pedido.

### 6.2 Preparación

Los estados independientes de preparación son:

```text
REGISTRADO -> CONFIRMADO -> EN_PREPARACION -> LISTO -> ENTREGADO
                                      \-> CANCELADO
```

Permisos:

- Cocinero/Jefe de cocina: inicia o marca como listo.
- Mesero: entrega líneas listas.
- Administrador: puede actuar en los pasos operativos.
- Gerente: puede cancelar conforme a las reglas.

Al pasar una línea a `EN_PREPARACION`, Restaurant publica `order.line_advanced`. El servicio Inventory intenta descontar por receta de forma eventual. Si Inventory no responde, la toma de pedidos no se bloquea.

### 6.3 Cuenta

1. Cocina marca los productos como `LISTO`.
2. El mesero los entrega.
3. Solicita la cuenta.
4. Solo puede cobrar cuando todos los productos aplicables están entregados/listos.
5. El pedido pasa a `POR_COBRAR`.
6. La mesa pasa a `POR_COBRAR`.
7. El pedido entra en la cola de caja.

## 7. Flujo de caja

1. Administración abre el turno del cajero.
2. Caja muestra las cuentas solicitadas.
3. La aplicación calcula subtotal, descuentos y propina antes de repartir pagos.
4. El cajero registra uno o varios métodos.
5. Los pagos pueden ser parciales.
6. Cuando el total queda cubierto:
   - El pedido pasa a `PAGADO`.
   - Se libera la mesa.
   - Se genera un comprobante interno.
7. Si quedan consumos posteriores en la mesa:
   - Se crea una cuenta nueva.
   - No se mezclan con ventas históricas ya cobradas.

Estados independientes de pago:

```text
PENDIENTE -> PARCIAL -> PAGADO
                      \-> ANULADO
```

Los descuentos y propinas están separados del historial histórico de la venta.

### Extornos

- Solo Administrador puede extornar.
- Se debe indicar motivo.
- Puede referenciar al pago original.
- No puede superar el saldo reembolsable.
- Conserva el pago original y crea un registro de extorno separado.
- Publica un evento compensatorio en caja.

## 8. Inventario

El servicio Inventory administra:

- Insumos por tenant.
- Unidad, stock y mínimo.
- Recetas por platillo.
- Cantidad de insumo por receta.
- Entradas, salidas, ajustes y compensaciones.
- Solicitudes de reposición.

### Consumo automático

1. Cocina avanza una línea a `EN_PREPARACION`.
2. Restaurant publica el evento.
3. Inventory busca la receta del platillo.
4. Descuenta cada insumo una vez por pedido/línea/insumo.
5. Crea un movimiento de salida por insumo.
6. Si el stock llega al mínimo, se registra el aviso.

La clave idempotente combina pedido, línea e insumo. La duplicación no descuenta dos veces.

### Reposición

1. Se solicita una reposición.
2. Administración aprueba la solicitud.
3. La aprobación no aumenta el stock.
4. El usuario confirma la recepción.
5. Solo entonces se crea una entrada de inventario.

Una cancelación antes de preparar no genera consumo. Después de iniciado el consumo, una corrección debe hacerse por movimiento compensatorio autorizado, conservando el original.

## 9. Cocina en tiempo real

El tablero KDS usa SSE:

```text
GET /api/restaurant/kitchen/stream
```

Al conectarse:

- Valida autenticación y rol.
- Restringe el canal al tenant.
- Envía la cola vigente como `snapshot`.
- Sigue enviando eventos `kds`.
- Mantiene la conexión con latidos.

Si la conexión cae:

- El navegador intenta reconectar.
- Conserva el resto de eventos con la cola actual.
- Deduplica eventos repetidos por línea y estado.
- Mantiene el polling cada cinco segundos como respaldo.

La versión implementada usa SSE porque Node no incluye WebSocket nativo completo sin una dependencia externa.

## 10. Suscripciones, planes y sucursales

### Precios de ejemplo

| Plan | Sedes | Usuarios | Funciones |
|---|---:|---:|---|
| Básico | 1 | 5 | Pedidos y Cocina |
| Profesional | 3 | Ilimitados | Caja, Insumos y reportes mensuales |
| Premium | Ilimitadas | Ilimitados | Reportes avanzados y soporte prioritario |

Los precios son ejemplos editables por el superadministrador.

Estados de suscripción:

- `activa`
- `vencida`
- `suspendida`
- `cancelada`

Los límites se validan en backend. No dependen solo de ocultar controles en la UI.

Delivery está fuera de alcance. El sistema conserva Mesa y Para llevar.

## 11. Auditoría y exportación

### Auditoría

Support conserva eventos de:

- Altas de usuarios.
- Cambios de membresía y rol.
- Cambios de suscripción y plan.
- Operaciones sensibles.
- Suplantación.

Cada evento contiene fuente, tipo, tenant, actor y fecha. No contiene contraseñas ni tokens.

Cada administrador de restaurante ve únicamente eventos de su tenant. El superadmin dispone de auditoría global y puede ver el detalle de soporte.

### Exportación

- Un administrador solicita exportación.
- El sistema genera un token único.
- El enlace expira a las 24 horas.
- La respuesta contiene datos generales de tenant, plan, suscripción, branding, sucursales y facturas.

El cierre solicitado deja el tenant como `CANCELLED` y conserva el registro de suscripción.

## 12. Superadministración

El superadmin gestiona:

- Restaurantes.
- Estados.
- Planes.
- Facturas y cobros simulados.
- Configuración de la plataforma.
- Tickets.
- Soporte.
- Salud de servicios.
- Métricas y bitácora.

El superadmin no puede consultar órdenes o ventas de un restaurante por las rutas ordinarias. La suplantación es una excepción temporal de 30 minutos que requiere motivo y queda auditada.

## 13. Vistas ejecutadas

### 13.1 Landing

Permite:

- Conocer la plataforma.
- Consultar planes.
- Ver el estado de la plataforma.
- Dar de alta un restaurante.
- Entrar a una carta pública.

### 13.2 Inicio de sesión de restaurante

Incluye:

- Fondo y marca personalizable.
- Nombre del restaurante.
- Eslogan y mensaje de bienvenida.
- Cambio obligatorio de contraseña temporal.
- Mensajes de bloqueo o acceso suspendido.

### 13.3 Panel del restaurante

Las vistas disponibles dependen del rol:

#### Resumen

- Ventas de hoy.
- Cuentas pagadas.
- Mesas ocupadas.
- Pedidos por cobrar.
- Cola de cocina.
- Productos listos.
- Cobros por método.
- Productos más pedidos.

#### Salón

- Estado de mesas.
- Ocupadas, libres y por cobrar.
- Consumos abiertos.
- Pedido para llevar.
- Productos listos por entregar.

#### Pedidos

- Lista de pedidos abiertos o de las últimas 24 horas.
- Mesa/tipo.
- Mesero.
- Estado.
- Total.
- Detalle de líneas y pagos.
- Agregar consumo.
- Solicitar cuenta.
- Anular línea o pedido.

#### Cocina

- Tres columnas: pendientes, en preparación y listos.
- Tiempo desde creación.
- Mesa o tipo de pedido.
- Número de comanda.
- Notas de línea y pedido.
- Alerta roja después de 15 minutos.
- Acciones de iniciar y marcar listo.
- Actualización SSE más respaldo por polling.

#### Caja

- Turno abierto.
- Cobros esperados.
- Cola de cuentas por cobrar.
- Pago único o dividido.
- Vuelto.
- Referencia de operación.
- Comprobante imprimible.
- Turnos abiertos y cerrados.

#### Carta y mesas

- Categorías.
- Platillos.
- Servicio directo o cocina.
- Imágenes.
- Mesas y pisos.
- Métodos de pago.
- Límites del plan.

#### Personal

- Cuenta y correo.
- Rol.
- Actividad.
- Último ingreso.
- Creador/edición de cuentas.
- Cambio de rol y contraseña.

#### Marca

- Nombre y eslogan.
- Logo y portada.
- Paleta desbloqueable por pago.
- Tipografía.
- Mensajes de bienvenida.
- Vista previa en vivo.
- Para llevar.

#### Mi plan

- Plan y suscripción vigente.
- Consumo de mesas, personal y platillos.
- Facturas.
- Cambio de plan.
- Pago mensual simulada.

#### Reportes

- Ventas.
- Cuentas cobradas.
- Ticket promedio.
- Anulaciones.
- Ventas por día.
- Cobros por método.
- Mesero.
- Productos más vendidos.

#### Soporte

- Creación de tickets.
- Conversación con soporte.
- Categoría y estado.

### 13.4 Panel de superadministración

El panel contiene:

#### Resumen

- Restaurantes totales.
- Activos, prueba y suspendidos.
- MRR.
- Facturas pendientes.
- Tickets abiertos.
- Logins fallidos.
- Altas semanales.
- Pruebas próximas a vencer.
- Restaurantes más activos.

#### Restaurantes

- Búsqueda y filtro por estado.
- Datos generales.
- Plan.
- Estado de suscripción.
- Suspensión, reactivación y extensión de prueba.
- Impersonación auditada.

#### Planes

- Crear, editar y ocultar planes.
- Ejemplo de precio mensual.
- Límites de mesas, personal y platillos.
- Funciones incluidas.
- Límites de sedes para la operación.

#### Facturación

- Facturas pendientes, pagadas y anuladas.
- Registrar pago.
- Anular factura.
- Ejecutar ciclo de cobro.

#### Soporte

- Tickets por estado.
- Prioridad.
- Responsable.
- Conversación.
- Notas internas.

#### Monitoreo

- Estado de los seis componentes públicos/internos supervisados.
- Latencia.
- Disponibilidad.
- Bitácora.
- Eventos.
- Seguridad y bloqueos.

#### Plataforma

- Marca de AdoboSaas.
- Colores de landing.
- Titular y subtítulo.
- Aviso global.
- Mantenimiento.
- Días de prueba y gracia.
- Apertura o cierre de altas.

## 14. Persistencia y consistencia

- Los repositorios incluyen `tenant_id` en las consultas de tenant.
- Los esquemas tienen índices por tenant y estado.
- SQLite se usa en desarrollo.
- PostgreSQL se usa en producción.
- Los cambios de esquema se realizan primero en `schema.sqlite.sql` y `schema.pg.sql`.
- El consolidado PostgreSQL se genera con `node scripts/build-pg.js`.
- Los pagos y pedidos usan idempotencia.
- Los pedidos usan versión optimista.
- Los eventos desacoplan Inventory y Support.
- Las operaciones entre servicios usan consistencia eventual cuando el servicio adicional no es crítico.

## 15. Seguridad y operación

- JWT firmado con secreto.
- Sesión local por restaurante.
- Contraseñas con hash scrypt.
- Cambio obligatorio de contraseñas temporales.
- Bloqueo temporal por intentos fallidos.
- Clave interna para comunicación entre servicios.
- Rutas internas prohibidas por el gateway.
- Cabeceras de seguridad.
- `x-request-id` propagado.
- Registros de solicitudes con estado y duración opcional.
- No almacenar contraseñas ni tokens en auditoría.

## 16. Estado visible al cierre

El sistema ejecutado quedó disponible en local con:

- Gateway operativo.
- Identity operativo.
- Tenant operativo.
- Restaurant operativo.
- Support operativo.
- Inventory operativo.
- 21 pruebas completas aprobadas.

Las siguientes áreas tienen implementación parcial o de backend y requieren completar superficies UI en una iteración visual posterior:

- Gestión visual completa de sucursales.
- Inventario visual completo.
- Exportación visual con descarga y vencimiento.
- Cierre visual del servicio.
- Extornos visibles desde la caja.
- Administración visual de descuentos y propinas.
