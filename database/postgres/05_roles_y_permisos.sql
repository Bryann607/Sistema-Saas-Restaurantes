-- AdoboSaas · roles de base de datos por microservicio (database-per-service en un solo clúster).
-- IMPORTANTE: cambia las contraseñas CAMBIAR_* antes de ejecutar en producción.

-- Rol de mínimo privilegio para identity-service: solo ve su propio esquema.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adobo_identity') THEN CREATE ROLE adobo_identity LOGIN PASSWORD 'CAMBIAR_IDENTITY'; END IF; END $$;
GRANT USAGE ON SCHEMA identity TO adobo_identity;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA identity TO adobo_identity;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA identity TO adobo_identity;
ALTER DEFAULT PRIVILEGES IN SCHEMA identity GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adobo_identity;
ALTER DEFAULT PRIVILEGES IN SCHEMA identity GRANT USAGE, SELECT ON SEQUENCES TO adobo_identity;
ALTER ROLE adobo_identity SET search_path TO identity;

-- Rol de mínimo privilegio para tenant-service: solo ve su propio esquema.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adobo_tenant') THEN CREATE ROLE adobo_tenant LOGIN PASSWORD 'CAMBIAR_TENANT'; END IF; END $$;
GRANT USAGE ON SCHEMA tenant TO adobo_tenant;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA tenant TO adobo_tenant;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA tenant TO adobo_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA tenant GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adobo_tenant;
ALTER DEFAULT PRIVILEGES IN SCHEMA tenant GRANT USAGE, SELECT ON SEQUENCES TO adobo_tenant;
ALTER ROLE adobo_tenant SET search_path TO tenant;

-- Rol de mínimo privilegio para restaurant-service: solo ve su propio esquema.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adobo_restaurant') THEN CREATE ROLE adobo_restaurant LOGIN PASSWORD 'CAMBIAR_RESTAURANT'; END IF; END $$;
GRANT USAGE ON SCHEMA restaurant TO adobo_restaurant;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA restaurant TO adobo_restaurant;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA restaurant TO adobo_restaurant;
ALTER DEFAULT PRIVILEGES IN SCHEMA restaurant GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adobo_restaurant;
ALTER DEFAULT PRIVILEGES IN SCHEMA restaurant GRANT USAGE, SELECT ON SEQUENCES TO adobo_restaurant;
ALTER ROLE adobo_restaurant SET search_path TO restaurant;

-- Rol de mínimo privilegio para support-service: solo ve su propio esquema.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adobo_support') THEN CREATE ROLE adobo_support LOGIN PASSWORD 'CAMBIAR_SUPPORT'; END IF; END $$;
GRANT USAGE ON SCHEMA support TO adobo_support;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA support TO adobo_support;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA support TO adobo_support;
ALTER DEFAULT PRIVILEGES IN SCHEMA support GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adobo_support;
ALTER DEFAULT PRIVILEGES IN SCHEMA support GRANT USAGE, SELECT ON SEQUENCES TO adobo_support;
ALTER ROLE adobo_support SET search_path TO support;

-- Rol de mínimo privilegio para inventory-service: solo ve su propio esquema.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adobo_inventory') THEN CREATE ROLE adobo_inventory LOGIN PASSWORD 'CAMBIAR_INVENTORY'; END IF; END $$;
GRANT USAGE ON SCHEMA inventory TO adobo_inventory;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA inventory TO adobo_inventory;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA inventory TO adobo_inventory;
ALTER DEFAULT PRIVILEGES IN SCHEMA inventory GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adobo_inventory;
ALTER DEFAULT PRIVILEGES IN SCHEMA inventory GRANT USAGE, SELECT ON SEQUENCES TO adobo_inventory;
ALTER ROLE adobo_inventory SET search_path TO inventory;
