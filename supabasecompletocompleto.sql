-- AdoboSaas · Esquema completo para Supabase PostgreSQL.
-- Generado desde services/*/schema.pg.sql por scripts/build-pg.js.
-- Ejecutar completo desde el SQL Editor de Supabase con el rol administrador del proyecto.
-- En el SQL Editor selecciona solo "Run"; no uses "Run and enable RLS".
-- Crea los esquemas identity, tenant, restaurant, support e inventory, además de los planes iniciales.
-- Las tablas quedan en esquemas propios, no en public; selecciónalos en Table Editor para verlas.
-- El script es idempotente para una base vacía o ya creada con este mismo esquema; no sustituye migraciones.
-- No crea usuarios de base de datos ni activa RLS. El usuario superadmin de la aplicación
-- se crea al iniciar identity con SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD.
-- Mantén DATABASE_URL en el servidor (Render); nunca la publiques en el frontend.
BEGIN;
CREATE SCHEMA IF NOT EXISTS identity;
SET search_path TO identity, public;

CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  branch_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS users_tenant_email ON users ((COALESCE(tenant_id, 0)), (lower(email)));
CREATE INDEX IF NOT EXISTS users_tenant ON users (tenant_id);
CREATE TABLE IF NOT EXISTS login_attempts (
  key TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE SCHEMA IF NOT EXISTS tenant;
SET search_path TO tenant, public;

CREATE TABLE IF NOT EXISTS plans (
  id BIGSERIAL PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  price_monthly NUMERIC(10,2) NOT NULL, currency TEXT NOT NULL DEFAULT 'PEN',
  max_tables INTEGER, max_staff INTEGER, max_dishes INTEGER, max_branches INTEGER,
  features JSONB NOT NULL DEFAULT '[]', active BOOLEAN NOT NULL DEFAULT TRUE, highlight BOOLEAN NOT NULL DEFAULT FALSE, sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tenants (
  id BIGSERIAL PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('TRIAL','ACTIVE','SUSPENDED','CANCELLED')), plan_id BIGINT NOT NULL REFERENCES plans(id),
  owner_name TEXT NOT NULL, owner_email TEXT NOT NULL, phone TEXT, city TEXT, notes TEXT,
  suspend_reason TEXT, trial_ends_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id BIGINT NOT NULL REFERENCES plans(id), status TEXT NOT NULL,
  period_start TIMESTAMPTZ NOT NULL, period_end TIMESTAMPTZ NOT NULL, amount NUMERIC(10,2) NOT NULL, currency TEXT NOT NULL DEFAULT 'PEN', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invoices (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id BIGINT REFERENCES subscriptions(id), number TEXT NOT NULL, concept TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL, currency TEXT NOT NULL DEFAULT 'PEN', status TEXT NOT NULL CHECK (status IN ('PENDING','PAID','VOID')),
  issued_at TIMESTAMPTZ NOT NULL, due_at TIMESTAMPTZ NOT NULL, paid_at TIMESTAMPTZ, method TEXT, reference TEXT
);
CREATE INDEX IF NOT EXISTS invoices_tenant ON invoices (tenant_id, status);
CREATE TABLE IF NOT EXISTS branding (
  tenant_id BIGINT PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL, tagline TEXT, logo_url TEXT, cover_url TEXT, theme_preset TEXT NOT NULL,
  primary_color TEXT NOT NULL, accent_color TEXT NOT NULL, surface_color TEXT NOT NULL, text_color TEXT NOT NULL,
  font_key TEXT NOT NULL, currency_symbol TEXT NOT NULL, tax_rate NUMERIC(5,4) NOT NULL, welcome_message TEXT,
  timezone TEXT NOT NULL, modules JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS branches (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  address TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);
CREATE TABLE IF NOT EXISTS export_requests (
  token TEXT PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  payload JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Planes iniciales (el tenant-service también los crea al arrancar si la tabla está vacía).
INSERT INTO plans (code, name, description, price_monthly, currency, max_tables, max_staff, max_dishes, max_branches, features, active, highlight, sort_order) VALUES
 ('BASICO',  'Básico',  'Pedidos y Cocina para una sede.', 79, 'PEN', 12, 5, 60, 1,
  '["pos","kitchen","takeaway","branding_basic"]', TRUE, FALSE, 1),
 ('PRO',     'Profesional', 'Caja, Insumos y reportes mensuales para hasta 3 sedes.', 159, 'PEN', 30, NULL, 250, 3,
  '["pos","kitchen","cashier","inventory","takeaway","reports","branding_basic","public_menu","custom_payment_methods"]', TRUE, TRUE, 2),
 ('PREMIUM', 'Premium', 'Sedes ilimitadas y reportes avanzados con soporte prioritario.', 299, 'PEN', NULL, NULL, NULL, NULL,
  '["pos","kitchen","cashier","inventory","takeaway","reports","advanced_reports","branding_basic","branding_advanced","public_menu","custom_payment_methods","audit_log","priority_support"]', TRUE, FALSE, 3)
ON CONFLICT (code) DO NOTHING;

CREATE SCHEMA IF NOT EXISTS restaurant;
SET search_path TO restaurant, public;

CREATE TABLE IF NOT EXISTS categories (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS categories_tenant ON categories (tenant_id);
CREATE TABLE IF NOT EXISTS dishes (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, category_id BIGINT NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL, description TEXT, price NUMERIC(10,2) NOT NULL CHECK (price >= 0), photo_url TEXT,
  station TEXT NOT NULL DEFAULT 'COCINA' CHECK (station IN ('COCINA','DIRECTO')),
  active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dishes_tenant ON dishes (tenant_id, category_id);
CREATE TABLE IF NOT EXISTS dining_tables (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, branch_id BIGINT, number INTEGER NOT NULL, capacity INTEGER NOT NULL,
  floor INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'DISPONIBLE' CHECK (status IN ('DISPONIBLE','OCUPADA','POR_COBRAR')),
  active BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (tenant_id, number)
);
CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, branch_id BIGINT, code INTEGER NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('MESA','PARA_LLEVAR')),
  table_id BIGINT REFERENCES dining_tables(id),
  status TEXT NOT NULL CHECK (status IN ('PENDIENTE','EN_PREPARACION','LISTO','ENTREGADO','POR_COBRAR','PAGADO','CANCELADO')),
  waiter_id TEXT NOT NULL, waiter_name TEXT NOT NULL,
  customer_name TEXT, customer_phone TEXT, notes TEXT, total NUMERIC(10,2) NOT NULL DEFAULT 0,
  bill_requested BOOLEAN NOT NULL DEFAULT FALSE, cancel_reason TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (payment_status IN ('PENDIENTE','PARCIAL','PAGADO','ANULADO')),
  pricing_breakdown JSONB,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ,
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS orders_tenant_status ON orders (tenant_id, status);
CREATE INDEX IF NOT EXISTS orders_tenant_closed ON orders (tenant_id, closed_at);
CREATE TABLE IF NOT EXISTS order_lines (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id BIGINT NOT NULL, name TEXT NOT NULL, unit_price NUMERIC(10,2) NOT NULL, qty INTEGER NOT NULL CHECK (qty > 0), notes TEXT,
  station TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('PENDIENTE','EN_PREPARACION','LISTO','ENTREGADO','CANCELADO')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lines_order ON order_lines (order_id);
CREATE INDEX IF NOT EXISTS lines_tenant_status ON order_lines (tenant_id, status);
-- Outbox (RNF10): persiste el consumo antes de confirmar el avance a preparación.
CREATE TABLE IF NOT EXISTS inventory_outbox (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  branch_id BIGINT,
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','DELIVERED')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TIMESTAMPTZ NOT NULL,
  last_attempt_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivered_at TIMESTAMPTZ,
  UNIQUE (tenant_id, event_key)
);
CREATE INDEX IF NOT EXISTS inventory_outbox_due ON inventory_outbox (status, next_attempt_at);
CREATE TABLE IF NOT EXISTS payment_methods (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL CHECK (code ~ '^[A-Z0-9_]+$'),
  active BOOLEAN NOT NULL DEFAULT TRUE, sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_methods_name ON payment_methods (tenant_id, (lower(name)));
CREATE TABLE IF NOT EXISTS cash_shifts (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, branch_id BIGINT, cashier_id TEXT NOT NULL, cashier_name TEXT NOT NULL,
  opened_by TEXT NOT NULL, opened_at TIMESTAMPTZ NOT NULL DEFAULT now(), closed_at TIMESTAMPTZ, opening_amount NUMERIC(10,2) NOT NULL,
  closing_amount NUMERIC(10,2), expected_cash NUMERIC(10,2), status TEXT NOT NULL CHECK (status IN ('ABIERTO','CERRADO'))
);
CREATE INDEX IF NOT EXISTS shifts_tenant ON cash_shifts (tenant_id, cashier_id, status);
CREATE TABLE IF NOT EXISTS payments (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method_code TEXT NOT NULL, method_name TEXT NOT NULL, amount NUMERIC(10,2) NOT NULL CHECK (amount > 0), tendered NUMERIC(10,2), change_given NUMERIC(10,2),
  reference TEXT, cashier_id TEXT NOT NULL, cashier_name TEXT NOT NULL, shift_id BIGINT, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_order ON payments (order_id);
CREATE INDEX IF NOT EXISTS payments_tenant_time ON payments (tenant_id, created_at);
CREATE TABLE IF NOT EXISTS receipts (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, order_id BIGINT NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  series TEXT NOT NULL, number INTEGER NOT NULL, subtotal NUMERIC(10,2) NOT NULL, tax NUMERIC(10,2) NOT NULL, total NUMERIC(10,2) NOT NULL, customer_name TEXT, issued_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS counters (
  tenant_id BIGINT NOT NULL, name TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tenant_id, name)
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
  tenant_id BIGINT NOT NULL,
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  response JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, scope, key)
);
CREATE TABLE IF NOT EXISTS refunds (
  id BIGSERIAL PRIMARY KEY,
  tenant_id BIGINT NOT NULL,
  order_id BIGINT NOT NULL,
  payment_id BIGINT NOT NULL,
  amount NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  reference TEXT,
  cashier_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, reference)
);

CREATE SCHEMA IF NOT EXISTS support;
SET search_path TO support, public;

CREATE TABLE IF NOT EXISTS tickets (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, tenant_slug TEXT NOT NULL,
  subject TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL, priority TEXT NOT NULL,
  created_by_name TEXT NOT NULL, assigned_to TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), last_author_role TEXT
);
CREATE INDEX IF NOT EXISTS tickets_tenant ON tickets (tenant_id, updated_at);
CREATE INDEX IF NOT EXISTS tickets_status ON tickets (status, updated_at);
CREATE TABLE IF NOT EXISTS ticket_messages (
  id BIGSERIAL PRIMARY KEY, ticket_id BIGINT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL, author_role TEXT NOT NULL, body TEXT NOT NULL, internal BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS events (
  id BIGSERIAL PRIMARY KEY, source TEXT NOT NULL, type TEXT NOT NULL, tenant_id BIGINT,
  actor TEXT, data JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_time ON events (created_at);
CREATE INDEX IF NOT EXISTS events_tenant ON events (tenant_id, created_at);
CREATE TABLE IF NOT EXISTS health_checks (
  id BIGSERIAL PRIMARY KEY, service TEXT NOT NULL, status TEXT NOT NULL, latency_ms INTEGER NOT NULL, detail TEXT, checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS health_service ON health_checks (service, checked_at);

CREATE SCHEMA IF NOT EXISTS inventory;
SET search_path TO inventory, public;

CREATE TABLE IF NOT EXISTS ingredients (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, name TEXT NOT NULL, unit TEXT NOT NULL,
  stock NUMERIC(12,3) NOT NULL DEFAULT 0, minimum NUMERIC(12,3) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);
CREATE TABLE IF NOT EXISTS recipes (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, dish_id BIGINT NOT NULL, name TEXT,
  active BOOLEAN NOT NULL DEFAULT TRUE, UNIQUE (tenant_id, dish_id)
);
CREATE TABLE IF NOT EXISTS recipe_details (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, recipe_id BIGINT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  ingredient_id BIGINT NOT NULL REFERENCES ingredients(id), quantity NUMERIC(12,3) NOT NULL,
  UNIQUE (recipe_id, ingredient_id)
);
CREATE TABLE IF NOT EXISTS inventory_movements (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, ingredient_id BIGINT NOT NULL REFERENCES ingredients(id),
  type TEXT NOT NULL CHECK (type IN ('ENTRADA','SALIDA','AJUSTE','COMPENSACION')),
  quantity NUMERIC(12,3) NOT NULL, reason TEXT NOT NULL, responsible TEXT NOT NULL, source_reference TEXT,
  idempotency_key TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS replenishment_requests (
  id BIGSERIAL PRIMARY KEY, tenant_id BIGINT NOT NULL, ingredient_id BIGINT NOT NULL REFERENCES ingredients(id),
  quantity NUMERIC(12,3) NOT NULL, status TEXT NOT NULL DEFAULT 'SOLICITADA', reason TEXT,
  requested_by TEXT, approved_by TEXT, received_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

SET search_path TO public;
COMMIT;
