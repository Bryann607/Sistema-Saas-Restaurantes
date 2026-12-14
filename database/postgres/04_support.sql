-- AdoboSaas · esquema "support" (microservicio support-service)
-- Archivo generado por scripts/build-pg.js. Es idempotente: se puede ejecutar varias veces.
CREATE SCHEMA IF NOT EXISTS support;
SET search_path TO support;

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
