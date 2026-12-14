-- AdoboSaas · esquema "restaurant" (microservicio restaurant-service)
-- Archivo generado por scripts/build-pg.js. Es idempotente: se puede ejecutar varias veces.
CREATE SCHEMA IF NOT EXISTS restaurant;
SET search_path TO restaurant;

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
