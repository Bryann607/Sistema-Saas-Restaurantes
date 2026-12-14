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
