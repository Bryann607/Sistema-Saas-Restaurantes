# AdoboSaas 🍲

Plataforma **SaaS multi-restaurante**: cualquier restaurante se registra, elige un plan, personaliza su marca y empieza a operar (salón, cocina y caja). Tú, como dueño de la plataforma, administras todo desde un **panel de superadmin**.

El modelo **Luxury** (`Sistema_GestionyControlLuxury.zip`) es la **base del plan básico**: sus roles, estados de comanda, caja con turnos, métodos de pago (Yape/Plin…) y su carta oriental de ejemplo son la plantilla con la que nace cada restaurante nuevo.

## Arrancar

Requisito: **Node.js 22.5 o superior**.

- Para probar con SQLite y datos demo: `node start.js` (no requiere instalar paquetes).
- Para usar Supabase en Windows: completa las variables de `.env` y ejecuta `iniciar.bat`. Si falta `pg`, el lanzador instala las dependencias usando `package-lock.json`; la primera instalación requiere Internet.

```bash
node start.js
```

`iniciar.bat` abre la consola de la aplicación; cuando aparezca la dirección local, visita http://localhost:4000. `start.js` carga `.env` automáticamente y conserva prioridad para las variables que ya estuvieran definidas en el entorno.

> **Privacidad:** usa solo `.env.example` como plantilla y nunca guardes credenciales reales en el repositorio.

### Preparar el ZIP final

No incluyas `node_modules/`, `.runtime-data/`, ningún archivo `*.db`, `*.db-wal` o `*.db-shm`, ni `.env` o archivos `.env.*` con valores reales. Conserva `.env.example`; contiene solo la plantilla de configuración. Estas exclusiones evitan empaquetar dependencias reinstalables, datos locales y secretos.

| Qué | URL |
|---|---|
| Landing + alta de restaurantes (con personalizador en vivo) | http://localhost:4000 |
| **Panel de superadmin** | http://localhost:4000/admin |
| Restaurante demo (Luxury) | http://localhost:4000/app/luxury |
| Carta digital pública (plan Pro+) | http://localhost:4000/menu/sabor-criollo |

### Credenciales de demo (se cargan solas la primera vez)

| Quién | Dónde | Correo | Contraseña |
|---|---|---|---|
| Superadmin | `/admin` | `superadmin@adobosaas.com` | `Adobo2026!` |
| Dueño Luxury (plan Básico) | `/app/luxury` | `admin@luxury.pe` | `Luxury2026!` |
| Gerente / Mesero / Cocina / Caja | `/app/luxury` | `gerente@` · `mesero@` · `cocina@` · `caja@luxury.pe` | `Luxury2026!` |
| Dueños de otros planes | `/app/sabor-criollo` (Pro), `/app/la-cumbre` (Premium), `/app/cafe-marea` (Básico, en prueba) | `admin@<direccion>.pe` | `Luxury2026!` |

> ⚠️ Antes de publicar: define `JWT_SECRET`, `INTERNAL_KEY`, `SUPERADMIN_EMAIL` y `SUPERADMIN_PASSWORD` (ver `.env.example`) y arranca con `SEED_DEMO=0`.

Otros comandos: `npm test` (pruebas end-to-end) · `npm run reset` (borra los datos locales) · `node scripts/build-pg.js` (regenera los scripts de PostgreSQL).

## Fases y patrones

| Patrón / capacidad | Estado | Archivo principal | Prueba de respaldo | RF/RNF |
|---|---|---|---|---|
| State | Cumple | `services/restaurant/domain/states.js` | `tests/phase1.test.js` | Tabla 7, RF02 |
| Observer / EventBus | Cumple | `services/restaurant/domain/event-bus.js` | `tests/phase1.test.js`, `tests/phase4.test.js` | RF02, RNF09/RNF10 |
| Factory Method | Cumple | `services/restaurant/domain/comprobante-factory.js` | `tests/phase1.test.js` | RF05 |
| Strategy | Cumple | `services/restaurant/domain/pricing-strategies.js` | `tests/phase1.test.js` | RF04 |
| DDD: agregados por contexto | Cumple | `docs/contextos.md`, `services/*/domain/` | `tests/ddd-order.test.js`, `tests/ddd-subscription.test.js`, `tests/ddd-inventory.test.js`, `tests/ddd-aggregates.test.js` | Tabla 10, 2.3 |
| Repositorio / JPA equivalente | Cumple | `docs/persistencia.md`, `packages/kit/repository-port.js` | `tests/repository-port.test.js` | Tabla 10, 2.3.10 |
| Inventario y outbox | Cumple | `services/inventory/index.js`, `services/restaurant/application/inventory-outbox-dispatcher.js` | `tests/phase2.test.js`, `tests/restaurant-outbox.test.js` | RF03/RF13, RNF10 |
| Idempotencia y concurrencia | Parcial | `services/restaurant/adapters/repository.js` | `tests/phase3.test.js` | RF05/RF11, RNF07/RNF09 |
| KDS SSE | Parcial | `services/restaurant/domain/kds-stream.js` | `tests/phase4.test.js` | RF10, RNF08 |
| Sucursales y planes | Cumple | `services/tenant/adapters/repository.js`, `services/restaurant/adapters/repository.js` | `tests/phase5.test.js` | RF20/RF23, RNF11 |
| Auditoría/exportación | Parcial | `services/support/adapters/repository.js`, `services/tenant/application/tenant-service.js` | `tests/phase6.test.js` | RF21/RF22 |

## Cumplimiento final

| Área | Estado | Evidencia de código y pruebas |
|---|---|---|
| Arquitectura hexagonal y microservicios | Parcial | `services/*/index.js`; `tests/e2e.test.js` prueba arranque y flujos, pero no verifica automáticamente la separación de capas |
| SQLite/PostgreSQL | Cumple | `services/*/schema.sqlite.sql`, `services/*/schema.pg.sql`; `npm test` pasa 30/30 con SQLite y `npm run test:pg` pasa 30/30 con PostgreSQL 16. Las pruebas unitarias puras no consultan la base de datos; ninguna fuerza SQLite cuando `DB_DRIVER=postgres`. Guía: [docs/pruebas-postgres.md](docs/pruebas-postgres.md) |
| Pedido, cocina, caja e inventario | Cumple | `services/restaurant/application/order-service.js`, `services/inventory/application/inventory-service.js`; `tests/e2e.test.js`, `tests/phase2.test.js`, `tests/restaurant-outbox.test.js` |
| Sucursales y planes | Cumple | `services/tenant/adapters/repository.js`, `services/restaurant/adapters/repository.js`; `tests/phase5.test.js` prueba aislamiento por sucursal/tenant y límites |
| Delivery fuera de alcance; Mesa y Para llevar conservados | Cumple | `services/restaurant/application/order-service.js`; `tests/e2e.test.js` rechaza DELIVERY y `tests/phase5.test.js` verifica Para llevar |
| WebSocket / tiempo real de cocina | Parcial | `services/restaurant/domain/kds-stream.js` implementa SSE y `tests/phase4.test.js` prueba aislamiento/deduplicación; no implementa WebSocket nativo ni prueba recuperación de cola al reconectar |
| Superadmin aislado de ventas ordinarias | Cumple | rutas de restaurante y `tests/e2e.test.js` comprueban 403 para dashboard ordinario y suplantación auditada |

## Arquitectura

**Microservicios** detrás de un API Gateway; cada uno con **arquitectura hexagonal** (dominio puro → casos de uso → adaptadores) y **su propia base de datos**.

```
                         ┌───────────────┐   /, /admin, /app/:slug, /menu/:slug (webs)
   navegador ──────────▶ │ gateway :4000 │   /api/{identity|tenants|restaurant|support}/*
                         └──────┬────────┘   (bloquea /internal, limita tasa, cabeceras de seguridad)
        ┌───────────────┬───────┴────────┬──────────────────┐
        ▼               ▼                ▼                  ▼
 identity :4001   tenant :4002    restaurant :4003    support :4004
 usuarios, roles  restaurantes,   carta, mesas,       tickets, bitácora de
 login, bloqueo,  planes, facturas comandas, cocina,  eventos, monitor de
 suplantación     marca, ajustes  caja, reportes      salud de los servicios
        └── HTTP interno (x-internal-key) y eventos fire-and-forget hacia support ──┘
```

```
services/<servicio>/
  domain/        reglas puras del negocio (sin BD ni HTTP)
  application/   casos de uso; reciben sus dependencias (puertos) por constructor
  adapters/      http.js (entrada) · repository.js / remote.js (salida)
  index.js       raíz de composición: aquí se enlaza todo
  schema.*.sql   esquema SQLite (dev) y PostgreSQL (prod)
packages/kit/    http mínimo, JWT, scrypt, adaptador SQLite/PostgreSQL, cliente entre servicios, validación
web/             landing · admin (superadmin) · app (restaurante) — JS nativo, sin build
database/postgres/   scripts SQL de producción (generados desde los esquemas)
tests/           pruebas end-to-end (levantan los 5 servicios)
```

### Qué hace cada servicio

- **identity**: login por restaurante, JWT, roles (`ADMINISTRADOR, GERENTE, JEFE_COCINA, COCINERO, MESERO, CAJERO` + `SUPERADMIN`), bloqueo 15 min al 4.º intento fallido (aviso al 3.º), clave temporal obligatoria de cambiar, límite de personal según plan, restablecimiento de clave y **suplantación de soporte** (30 min, con motivo, auditada).
- **tenant**: alta de restaurantes (saga con compensación si algo falla), **planes editables**, suscripción y **ciclo de cobro** (factura al terminar la prueba → gracia → suspensión por no pago), **personalización de marca**, ajustes de plataforma (landing, avisos, mantenimiento, días de prueba).
- **restaurant**: carta, mesas, pedidos (mesa / para llevar), consumos adicionales a la misma cuenta, tablero de cocina, bebidas y postres de “servicio directo”, anulaciones con permisos, caja con turnos, pagos divididos, vuelto, comprobantes internos y reportes. Todo filtrado por `tenant_id`.
- **support**: tickets (con notas internas), bitácora de eventos de toda la plataforma, métricas de actividad y **monitor de salud** de los 6 componentes supervisados.

### Planes (editables desde el panel)

| | Básico S/79 | Pro S/159 | Premium S/299 |
|---|---|---|---|
| Mesas / personal / platillos | 12 / 8 / 60 | 30 / 20 / 250 | ilimitado |
| Salón, cocina, caja, para llevar | ✓ | ✓ | ✓ |
| Marca: nombre, logo, colores, estilo | ✓ | ✓ | ✓ |
| Delivery, reportes por fecha, marca avanzada, carta pública, métodos de pago propios | – | ✓ | ✓ |
| Auditoría y soporte prioritario | – | – | ✓ |

Los límites y funciones se aplican en el servidor (no solo ocultando botones).

## Base de datos

- **Desarrollo/demo**: SQLite (`node:sqlite`, integrado en Node 22) → archivos en `.runtime-data/`, cero configuración.
- **Producción**: PostgreSQL. Para Supabase, el script consolidado `supabasecompletocompleto.sql` crea todos los esquemas, tablas, índices y los tres planes iniciales. Se puede regenerar desde las definiciones de cada servicio:
  ```bash
  node scripts/build-pg.js
  ```
- Cada cambio que afecte la base de datos (esquemas, índices o datos iniciales) debe actualizar primero sus fuentes y regenerar `supabasecompletocompleto.sql` con ese comando. No mantengas el consolidado editándolo a mano.
- Los scripts por servicio para PostgreSQL autoadministrado también están en `database/postgres/`:
  `01_identity.sql · 02_tenant.sql · 03_restaurant.sql · 04_support.sql · 05_roles_y_permisos.sql · 06_opcional_rls_restaurant.sql`
  ```bash
  DATABASE_URL=postgres://usuario:clave@host:5432/adobosaas sh database/postgres/00_run_all.sh
  npm install                     # instala el driver `pg`
  DB_DRIVER=postgres DATABASE_URL=... node start.js
  ```
  `05_roles_y_permisos.sql` crea roles de aplicación con contraseñas de marcador: cámbialas antes de usarlo y no lo ejecutes en Supabase. Para Supabase usa el archivo consolidado de la raíz, que no crea roles gestionados por el proveedor.
  Cada servicio conserva su propio esquema dentro de una base PostgreSQL. También hay `docker-compose.yml` (PostgreSQL + un contenedor por servicio).

### Prueba de despliegue con Render + Supabase

El archivo `render.yaml` configura un servicio web de Render con Docker. El contenedor ejecuta el gateway y los cuatro servicios internos; en producción el gateway escucha el puerto `PORT` asignado por Render y el resto de servicios se comunican dentro del contenedor. El arranque falla con un mensaje explícito si faltan credenciales o variables de base de datos.

1. Crea un proyecto PostgreSQL en Supabase y ejecuta el contenido de `supabasecompletocompleto.sql` desde **SQL Editor**, usando solo **Run**. No uses **Run and enable RLS**: las tablas se crean en esquemas propios (`identity`, `tenant`, `restaurant`, `support`), no en `public`, y la aplicación aún no configura el contexto necesario para RLS. Si no las ves en **Table Editor**, cambia el selector de esquema. El servicio también crea sus esquemas/tablas al iniciar y asegura los planes iniciales.
2. En Render, crea un **Blueprint** desde este repositorio y completa las variables marcadas para configurar manualmente:
   - `DATABASE_URL`: copia la URI de **Session pooler** en Supabase → **Connect** (puerto `5432`) y pégala completa. Es la opción IPv4 para el proceso persistente de Render; no uses Transaction pooler. Codifica como URL los caracteres especiales de la contraseña. Si usas conexión directa, Render debe tener conectividad IPv6 o la opción IPv4 de Supabase.
   - `SUPERADMIN_EMAIL` y `SUPERADMIN_PASSWORD`: credenciales nuevas y seguras para el superadmin.
   - Render genera `JWT_SECRET` e `INTERNAL_KEY`; no los copies al código ni al frontend.
3. Mantén `DB_DRIVER=postgres` y `SEED_DEMO=0` en el despliegue. No publiques `DATABASE_URL` ni otras variables secretas.

La aplicación conecta desde el servidor a PostgreSQL con el driver `pg` (incluido en la imagen Docker) y activa TLS para hosts de Supabase. No usa Supabase Auth ni la Data API: no configures `SUPABASE_URL`, la clave `anon`/publishable ni `service_role` en el frontend o en Render. El frontend solo llama a la API de AdoboSaas.

El script consolidado no crea roles de base de datos ni activa RLS: Supabase administra sus roles y la aplicación todavía no configura `app.tenant_id` por transacción. No ejecutes `06_opcional_rls_restaurant.sql` sin implementar primero ese contexto. Los planes se insertan de forma idempotente y la cuenta superadmin se crea desde las variables de entorno al iniciar identity.

Este perfil gratuito es para pruebas, no producción: Render puede dormir el servicio y su sistema de archivos local no es persistente; por eso producción usa PostgreSQL remoto en lugar de SQLite. Los proyectos gratuitos de Supabase también tienen límites y pueden pausarse por inactividad.

## Probado y no probado (sé honesto contigo)

✅ **Probado de verdad aquí**: 10 pruebas end-to-end (registro, marca, límites del plan, roles y permisos, flujo mesa→cocina→caja→comprobante, pago dividido, turnos, anulaciones, aislamiento entre restaurantes, suspensión, impersonación, facturación y monitoreo) y las tres webs recorridas en un navegador real (Chromium) con cada rol.

⚠️ **No probado aquí** (no había red ni PostgreSQL ni Docker): el adaptador de **PostgreSQL**, los scripts `.sql` y el `docker-compose.yml`. Están escritos con SQL portable y revisados, pero pueden necesitar algún ajuste menor al primer arranque en Postgres. El esquema SQLite sí está probado.

## Lo que falta para producción (siguientes pasos)

1. **Pasarela de pago real** (Culqi, Niubiz, Mercado Pago…): hoy el cobro de la suscripción es una **simulación** (`/my/billing/pay`).
2. **HTTPS y dominio** delante del gateway (Caddy/Nginx/Cloudflare) + dominios/subdominios propios por restaurante.
3. **Correos** (bienvenida, factura, recuperar contraseña): hoy no se envían.
4. **Facturación electrónica SUNAT**: los comprobantes son internos (serie `B001`), no electrónicos.
5. **Subida de imágenes**: logo/portada/fotos se pegan por URL.
6. Rate-limit y caché **distribuidos** (Redis) si hay varias instancias; revocación de tokens; copias de seguridad.
7. **App Flutter de Luxury como plantilla white-label**: AdoboSaas expone la marca de cada restaurante en `GET /api/tenants/public/tenants/:slug` y la misma API, así que la app Flutter puede conectarse a cualquier restaurante cambiando solo el `slug`. No la integré en este paquete.
