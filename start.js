'use strict';
// Levanta todos los microservicios en un solo comando: node start.js
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = __dirname;
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const DB_DRIVER = process.env.DB_DRIVER || 'sqlite';
if (!['sqlite', 'postgres'].includes(DB_DRIVER)) throw new Error('DB_DRIVER debe ser "sqlite" o "postgres".');
if (process.env.NODE_ENV === 'production' && DB_DRIVER !== 'postgres') throw new Error('En producción configura DB_DRIVER=postgres.');
const requiredProductionEnv = ['DATABASE_URL', 'JWT_SECRET', 'INTERNAL_KEY', 'SUPERADMIN_EMAIL', 'SUPERADMIN_PASSWORD'];
if (process.env.NODE_ENV === 'production') {
  const missing = requiredProductionEnv.filter((key) => !process.env[key]);
  if (missing.length) throw new Error(`Faltan variables obligatorias para producción: ${missing.join(', ')}.`);
}
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, '.runtime-data');
if (DB_DRIVER === 'sqlite') fs.mkdirSync(DATA_DIR, { recursive: true });
const gatewayPort = Number(process.env.PORT || 4000);
if (!Number.isInteger(gatewayPort) || gatewayPort < 1 || gatewayPort > 65535) throw new Error('PORT debe ser un puerto válido.');
const base = {
  ...process.env,
  DATA_DIR,
  INTERNAL_KEY: process.env.INTERNAL_KEY || 'dev-internal-key-change-me',
  JWT_SECRET: process.env.JWT_SECRET || 'dev-jwt-secret-change-me',
  GATEWAY_URL: process.env.GATEWAY_URL || `http://127.0.0.1:${gatewayPort}`,
  INVENTORY_URL: process.env.INVENTORY_URL || 'http://127.0.0.1:4005',
};
const SERVICES = [
  ['support', 'services/support/index.js', 4004], ['tenant', 'services/tenant/index.js', 4002], ['identity', 'services/identity/index.js', 4001],
  ['restaurant', 'services/restaurant/index.js', 4003], ['gateway', 'services/gateway/index.js', gatewayPort],
  ['inventory', 'services/inventory/index.js', 4005],
];
const COLORS = { gateway: 36, identity: 35, tenant: 33, restaurant: 32, support: 34, inventory: 38 };
const net = require('node:net');
const portBusy = (port) => new Promise((resolve) => {
  const s = net.createServer().once('error', () => resolve(true)).once('listening', () => s.close(() => resolve(false)));
  s.listen(port, '0.0.0.0');
});
async function preflight() {
  const busy = [];
  for (const [name, , port] of SERVICES) if (await portBusy(port)) busy.push(`${name}:${port}`);
  if (busy.length) {
    console.error(`\n  ERROR: puertos ocupados (${busy.join(', ')}). Probablemente hay otra copia de AdoboSaas todavía abierta`);
    console.error('  (y es esa copia, quizá con SQLite, la que atiende el navegador). Ciérrala y vuelve a ejecutar.');
    console.error('  Para cerrarla en PowerShell:  Get-Process node | Stop-Process\n');
    process.exit(1);
  }
  if (DB_DRIVER === 'postgres') {
    if (!process.env.DATABASE_URL) { console.error('\n  ERROR: DB_DRIVER=postgres pero DATABASE_URL está vacío en .env. Pega la URI de Supabase (Session pooler, puerto 5432).\n'); process.exit(1); }
    const r = await require('./packages/kit').checkPostgres(process.env.DATABASE_URL);
    if (!r.ok) { console.error(`\n  ERROR de conexión a Supabase/PostgreSQL: ${r.message}\n`); process.exit(1); }
    console.log(`  Base de datos: PostgreSQL ${r.host}:${r.port} (${r.hasSchemas}/5 esquemas existentes; los que falten se crean al iniciar)`);
  } else console.log('  Base de datos: SQLite local (DB_DRIVER=sqlite). Para usar Supabase pon DB_DRIVER=postgres y DATABASE_URL en .env');
}
preflight().then(launch).catch((e) => { console.error(e); process.exit(1); });

function launch() {
const children = [];
for (const [name, file, port] of SERVICES) {
  const child = spawn(process.execPath, ['--no-warnings', path.join(ROOT, file)], { env: { ...base, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  const prefix = `\x1b[${COLORS[name]}m[${name}]\x1b[0m`;
  const out = (d) => d.toString().split('\n').filter(Boolean).forEach((l) => console.log(l.startsWith('[') ? l : `${prefix} ${l}`));
  child.stdout.on('data', out); child.stderr.on('data', out);
  child.on('exit', (code) => { if (!shuttingDown) { console.error(`${prefix} se detuvo (código ${code})`); shutdown(1); } });
  children.push(child);
}
let shuttingDown = false;
function shutdown(code = 0) { shuttingDown = true; children.forEach((c) => c.kill()); setTimeout(() => process.exit(code), 300); }
process.on('SIGINT', () => shutdown()); process.on('SIGTERM', () => shutdown());

(async () => {
  // Esperar a TODOS los servicios (con Supabase tardan más en conectar que el gateway).
  for (const [, , port] of SERVICES) {
    for (let i = 0; i < 240; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/health`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  await new Promise((r) => setTimeout(r, 300));
  console.log(`\n  AdoboSaas listo\n  Landing y alta de restaurantes: http://localhost:${gatewayPort}\n  Panel de superadmin:            http://localhost:${gatewayPort}/admin\n`);
  const seedDemo = process.env.SEED_DEMO === '1' || (process.env.NODE_ENV !== 'production' && process.env.SEED_DEMO !== '0');
  if (seedDemo) {
    try { await require('./scripts/seed-demo').run(`http://127.0.0.1:${gatewayPort}`); } catch (e) { console.error('No se pudo cargar la demo:', e.message); }
  }
})();
}
