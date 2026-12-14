-- AdoboSaas · OPCIONAL · Row Level Security como defensa en profundidad para el esquema "restaurant".
-- Hoy el aislamiento entre restaurantes lo garantiza el código (todas las consultas llevan tenant_id).
-- Para activar también la barrera en la base de datos, el servicio debe ejecutar al inicio de cada petición:
--     SELECT set_config('app.tenant_id', '<id del restaurante>', true);   -- dentro de la transacción
-- y luego correr este script. Sin ese cambio en la aplicación, NO lo ejecutes: bloquearía todas las consultas.
SET search_path TO restaurant;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON categories;
CREATE POLICY tenant_isolation ON categories USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE dishes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON dishes;
CREATE POLICY tenant_isolation ON dishes USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE dining_tables ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON dining_tables;
CREATE POLICY tenant_isolation ON dining_tables USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON orders;
CREATE POLICY tenant_isolation ON orders USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE order_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON order_lines;
CREATE POLICY tenant_isolation ON order_lines USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE payment_methods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payment_methods;
CREATE POLICY tenant_isolation ON payment_methods USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE cash_shifts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON cash_shifts;
CREATE POLICY tenant_isolation ON cash_shifts USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON payments;
CREATE POLICY tenant_isolation ON payments USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON receipts;
CREATE POLICY tenant_isolation ON receipts USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
ALTER TABLE counters ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON counters;
CREATE POLICY tenant_isolation ON counters USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::bigint);
