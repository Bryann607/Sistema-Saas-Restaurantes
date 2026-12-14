-- AdoboSaas · esquema "inventory" (microservicio inventory-service)
-- Archivo generado por scripts/build-pg.js. Es idempotente: se puede ejecutar varias veces.
CREATE SCHEMA IF NOT EXISTS inventory;
SET search_path TO inventory;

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
