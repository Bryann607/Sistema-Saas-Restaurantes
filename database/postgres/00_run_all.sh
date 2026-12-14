#!/bin/sh
# Ejecuta todos los scripts en orden. Uso: DATABASE_URL=postgres://usuario:clave@host:5432/adobosaas sh database/postgres/00_run_all.sh
set -e
: "${DATABASE_URL:?Define DATABASE_URL}"
cd "$(dirname "$0")"
for f in 01_identity.sql 02_tenant.sql 03_restaurant.sql 04_support.sql 05_inventory.sql 05_roles_y_permisos.sql; do
  echo ">> $f"; psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
echo "Listo. (06_opcional_rls_restaurant.sql es opcional: lee su cabecera antes de ejecutarlo)"
