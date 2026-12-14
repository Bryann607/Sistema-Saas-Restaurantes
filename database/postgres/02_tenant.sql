-- AdoboSaas · esquema "tenant" (microservicio tenant-service)
-- Archivo generado por scripts/build-pg.js. Es idempotente: se puede ejecutar varias veces.
CREATE SCHEMA IF NOT EXISTS tenant;
SET search_path TO tenant;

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
