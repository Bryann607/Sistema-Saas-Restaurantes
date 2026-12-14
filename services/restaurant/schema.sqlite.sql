CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS categories_tenant ON categories (tenant_id);
CREATE TABLE IF NOT EXISTS dishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, category_id INTEGER NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL, description TEXT, price REAL NOT NULL, photo_url TEXT, station TEXT NOT NULL DEFAULT 'COCINA',
  active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_tenant ON dishes (tenant_id, category_id);
CREATE TABLE IF NOT EXISTS dining_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, branch_id INTEGER, number INTEGER NOT NULL, capacity INTEGER NOT NULL,
  floor INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'DISPONIBLE', active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, number)
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, branch_id INTEGER, code INTEGER NOT NULL, type TEXT NOT NULL,
  table_id INTEGER REFERENCES dining_tables(id), status TEXT NOT NULL, waiter_id TEXT NOT NULL, waiter_name TEXT NOT NULL,
  customer_name TEXT, customer_phone TEXT, notes TEXT, total REAL NOT NULL DEFAULT 0,
  bill_requested INTEGER NOT NULL DEFAULT 0, cancel_reason TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDIENTE',
  pricing_breakdown TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, closed_at TEXT,
  UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS orders_tenant_status ON orders (tenant_id, status);
CREATE INDEX IF NOT EXISTS orders_tenant_closed ON orders (tenant_id, closed_at);
CREATE TABLE IF NOT EXISTS order_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  dish_id INTEGER NOT NULL, name TEXT NOT NULL, unit_price REAL NOT NULL, qty INTEGER NOT NULL, notes TEXT,
  station TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lines_order ON order_lines (order_id);
CREATE INDEX IF NOT EXISTS lines_tenant_status ON order_lines (tenant_id, status);
-- Outbox (RNF10): persiste el consumo antes de confirmar el avance a preparación.
CREATE TABLE IF NOT EXISTS inventory_outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  branch_id INTEGER,
  event_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','DELIVERED')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  last_attempt_at TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  UNIQUE (tenant_id, event_key)
);
CREATE INDEX IF NOT EXISTS inventory_outbox_due ON inventory_outbox (status, next_attempt_at);
CREATE TABLE IF NOT EXISTS payment_methods (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, name TEXT NOT NULL, code TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS payment_methods_name ON payment_methods (tenant_id, lower(name));
CREATE TABLE IF NOT EXISTS cash_shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, branch_id INTEGER, cashier_id TEXT NOT NULL, cashier_name TEXT NOT NULL,
  opened_by TEXT NOT NULL, opened_at TEXT NOT NULL, closed_at TEXT, opening_amount REAL NOT NULL,
  closing_amount REAL, expected_cash REAL, status TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS shifts_tenant ON cash_shifts (tenant_id, cashier_id, status);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  method_code TEXT NOT NULL, method_name TEXT NOT NULL, amount REAL NOT NULL, tendered REAL, change_given REAL,
  reference TEXT, cashier_id TEXT NOT NULL, cashier_name TEXT NOT NULL, shift_id INTEGER, created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_order ON payments (order_id);
CREATE INDEX IF NOT EXISTS payments_tenant_time ON payments (tenant_id, created_at);
CREATE TABLE IF NOT EXISTS receipts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  series TEXT NOT NULL, number INTEGER NOT NULL, subtotal REAL NOT NULL, tax REAL NOT NULL, total REAL NOT NULL, customer_name TEXT, issued_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS counters (
  tenant_id INTEGER NOT NULL, name TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (tenant_id, name)
);
CREATE TABLE IF NOT EXISTS idempotency_keys (
  tenant_id INTEGER NOT NULL,
  scope TEXT NOT NULL,
  key TEXT NOT NULL,
  response TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, scope, key)
);
CREATE TABLE IF NOT EXISTS refunds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tenant_id INTEGER NOT NULL,
  order_id INTEGER NOT NULL,
  payment_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  reason TEXT NOT NULL,
  reference TEXT,
  cashier_id TEXT NOT NULL,
  cashier_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (tenant_id, reference)
);
