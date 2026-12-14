'use strict';
// Genera database/postgres/*.sql a partir de los esquemas de cada servicio (fuente única de verdad).
// Uso: node scripts/build-pg.js
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'database', 'postgres');
fs.mkdirSync(OUT, { recursive: true });
const SERVICES = [['identity', '01'], ['tenant', '02'], ['restaurant', '03'], ['support', '04'], ['inventory', '05']];
const banner = (s, extra = '') => `-- AdoboSaas · esquema "${s}" (microservicio ${s}-service)\n-- Archivo generado por scripts/build-pg.js. Es idempotente: se puede ejecutar varias veces.\n${extra}`;
const supabase = [
  '-- AdoboSaas · Esquema completo para Supabase PostgreSQL.',
  '-- Generado desde services/*/schema.pg.sql por scripts/build-pg.js.',
  '-- Ejecutar completo desde el SQL Editor de Supabase con el rol administrador del proyecto.',
  '-- En el SQL Editor selecciona solo "Run"; no uses "Run and enable RLS".',
  '-- Crea los esquemas identity, tenant, restaurant, support e inventory, además de los planes iniciales.',
  '-- Las tablas quedan en esquemas propios, no en public; selecciónalos en Table Editor para verlas.',
  '-- El script es idempotente para una base vacía o ya creada con este mismo esquema; no sustituye migraciones.',
  '-- No crea usuarios de base de datos ni activa RLS. El usuario superadmin de la aplicación',
  '-- se crea al iniciar identity con SUPERADMIN_EMAIL y SUPERADMIN_PASSWORD.',
  '-- Mantén DATABASE_URL en el servidor (Render); nunca la publiques en el frontend.',
  'BEGIN;',
];
const PLANS = `
-- Planes iniciales (el tenant-service también los crea al arrancar si la tabla está vacía).
INSERT INTO plans (code, name, description, price_monthly, currency, max_tables, max_staff, max_dishes, max_branches, features, active, highlight, sort_order) VALUES
 ('BASICO',  'Básico',  'Pedidos y Cocina para una sede.', 79, 'PEN', 12, 5, 60, 1,
  '["pos","kitchen","takeaway","branding_basic"]', TRUE, FALSE, 1),
 ('PRO',     'Profesional', 'Caja, Insumos y reportes mensuales para hasta 3 sedes.', 159, 'PEN', 30, NULL, 250, 3,
  '["pos","kitchen","cashier","inventory","takeaway","reports","branding_basic","public_menu","custom_payment_methods"]', TRUE, TRUE, 2),
 ('PREMIUM', 'Premium', 'Sedes ilimitadas y reportes avanzados con soporte prioritario.', 299, 'PEN', NULL, NULL, NULL, NULL,
  '["pos","kitchen","cashier","inventory","takeaway","reports","advanced_reports","branding_basic","branding_advanced","public_menu","custom_payment_methods","audit_log","priority_support"]', TRUE, FALSE, 3)
ON CONFLICT (code) DO NOTHING;
`;
for (const [svc, n] of SERVICES) {
  const ddl = fs.readFileSync(path.join(ROOT, 'services', svc, 'schema.pg.sql'), 'utf8');
  const head = banner(svc, `CREATE SCHEMA IF NOT EXISTS ${svc};\nSET search_path TO ${svc};\n\n`);
  fs.writeFileSync(path.join(OUT, `${n}_${svc}.sql`), head + ddl + (svc === 'tenant' ? PLANS : ''));
  supabase.push(`CREATE SCHEMA IF NOT EXISTS ${svc};\nSET search_path TO ${svc}, public;\n\n${ddl}${svc === 'tenant' ? PLANS : ''}`);
}
supabase.push('SET search_path TO public;', 'COMMIT;', '');
fs.writeFileSync(path.join(ROOT, 'supabasecompletocompleto.sql'), supabase.join('\n'));
const roles = SERVICES.map(([svc]) => `
-- Rol de mínimo privilegio para ${svc}-service: solo ve su propio esquema.
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'adobo_${svc}') THEN CREATE ROLE adobo_${svc} LOGIN PASSWORD 'CAMBIAR_${svc.toUpperCase()}'; END IF; END $$;
GRANT USAGE ON SCHEMA ${svc} TO adobo_${svc};
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA ${svc} TO adobo_${svc};
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA ${svc} TO adobo_${svc};
ALTER DEFAULT PRIVILEGES IN SCHEMA ${svc} GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO adobo_${svc};
ALTER DEFAULT PRIVILEGES IN SCHEMA ${svc} GRANT USAGE, SELECT ON SEQUENCES TO adobo_${svc};
ALTER ROLE adobo_${svc} SET search_path TO ${svc};`).join('\n');
fs.writeFileSync(path.join(OUT, '05_roles_y_permisos.sql'), `-- AdoboSaas · roles de base de datos por microservicio (database-per-service en un solo clúster).\n-- IMPORTANTE: cambia las contraseñas CAMBIAR_* antes de ejecutar en producción.\n${roles}\n`);
const rls = `-- AdoboSaas · OPCIONAL · Row Level Security como defensa en profundidad para el esquema "restaurant".
-- Hoy el aislamiento entre restaurantes lo garantiza el código (todas las consultas llevan tenant_id).
-- Para activar también la barrera en la base de datos, el servicio debe ejecutar al inicio de cada petición:
--     SELECT set_config('app.tenant_id', '<id del restaurante>', true);   -- dentro de la transacción
-- y luego correr este script. Sin ese cambio en la aplicación, NO lo ejecutes: bloquearía todas las consultas.
SET search_path TO restaurant;
${['categories', 'dishes', 'dining_tables', 'orders', 'order_lines', 'payment_methods', 'cash_shifts', 'payments', 'receipts', 'counters'].map((t) => `ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON ${t};
CREATE POLICY tenant_isolation ON ${t} USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);`).join('\n')}
`;
fs.writeFileSync(path.join(OUT, '06_opcional_rls_restaurant.sql'), rls);
fs.writeFileSync(path.join(OUT, '00_run_all.sh'), `#!/bin/sh
# Ejecuta todos los scripts en orden. Uso: DATABASE_URL=postgres://usuario:clave@host:5432/adobosaas sh database/postgres/00_run_all.sh
set -e
: "\${DATABASE_URL:?Define DATABASE_URL}"
cd "$(dirname "$0")"
for f in 01_identity.sql 02_tenant.sql 03_restaurant.sql 04_support.sql 05_inventory.sql 05_roles_y_permisos.sql; do
  echo ">> $f"; psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
echo "Listo. (06_opcional_rls_restaurant.sql es opcional: lee su cabecera antes de ejecutarlo)"
`);
console.log('Scripts PostgreSQL generados en database/postgres/ y supabasecompletocompleto.sql');
