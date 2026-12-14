CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tenant_id INTEGER NOT NULL, tenant_slug TEXT NOT NULL,
  subject TEXT NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL, priority TEXT NOT NULL,
  created_by_name TEXT NOT NULL, assigned_to TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, last_author_role TEXT
);
CREATE INDEX IF NOT EXISTS tickets_tenant ON tickets (tenant_id, updated_at);
CREATE INDEX IF NOT EXISTS tickets_status ON tickets (status, updated_at);
CREATE TABLE IF NOT EXISTS ticket_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL, author_role TEXT NOT NULL, body TEXT NOT NULL, internal INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, type TEXT NOT NULL, tenant_id INTEGER,
  actor TEXT, data TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_time ON events (created_at);
CREATE INDEX IF NOT EXISTS events_tenant ON events (tenant_id, created_at);
CREATE TABLE IF NOT EXISTS health_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, service TEXT NOT NULL, status TEXT NOT NULL, latency_ms INTEGER NOT NULL, detail TEXT, checked_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS health_service ON health_checks (service, checked_at);
