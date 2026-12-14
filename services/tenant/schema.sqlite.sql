CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  price_monthly REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'PEN',
  max_tables INTEGER, max_staff INTEGER, max_dishes INTEGER, max_branches INTEGER,
  features TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, highlight INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  status TEXT NOT NULL, plan_id INTEGER NOT NULL REFERENCES plans(id),
  owner_name TEXT NOT NULL, owner_email TEXT NOT NULL, phone TEXT, city TEXT, notes TEXT,
  suspend_reason TEXT, trial_ends_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES plans(id), status TEXT NOT NULL,
  period_start TEXT NOT NULL, period_end TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'PEN', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subscription_id INTEGER REFERENCES subscriptions(id), number TEXT NOT NULL, concept TEXT NOT NULL,
  amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'PEN', status TEXT NOT NULL,
  issued_at TEXT NOT NULL, due_at TEXT NOT NULL, paid_at TEXT, method TEXT, reference TEXT
);
CREATE INDEX IF NOT EXISTS invoices_tenant ON invoices (tenant_id, status);
CREATE TABLE IF NOT EXISTS branding (
  tenant_id INTEGER PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL, tagline TEXT, logo_url TEXT, cover_url TEXT, theme_preset TEXT NOT NULL,
  primary_color TEXT NOT NULL, accent_color TEXT NOT NULL, surface_color TEXT NOT NULL, text_color TEXT NOT NULL,
  font_key TEXT NOT NULL, currency_symbol TEXT NOT NULL, tax_rate REAL NOT NULL, welcome_message TEXT,
  timezone TEXT NOT NULL, modules TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  address TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, code)
);
CREATE TABLE IF NOT EXISTS export_requests (
  token TEXT PRIMARY KEY,
  tenant_id INTEGER NOT NULL,
  payload TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
