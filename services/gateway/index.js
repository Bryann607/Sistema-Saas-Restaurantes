'use strict';
// API Gateway: único punto público. Sirve las webs, enruta /api/* a cada microservicio,
// bloquea rutas internas, aplica límites de tasa y cabeceras de seguridad.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const env = (k, d) => process.env[k] ?? d;

const WEB = path.join(__dirname, '..', '..', 'web');
const UPSTREAM = {
  identity: env('IDENTITY_URL', 'http://127.0.0.1:4001'), tenants: env('TENANT_URL', 'http://127.0.0.1:4002'),
  restaurant: env('RESTAURANT_URL', 'http://127.0.0.1:4003'), support: env('SUPPORT_URL', 'http://127.0.0.1:4004'),
  inventory: env('INVENTORY_URL', 'http://127.0.0.1:4005'),
};
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };
const SECURITY = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'",
};

// Limitador de tasa en memoria (por IP). Para varias instancias, usar Redis.
const buckets = new Map();
const hit = (key, limit, windowMs) => {
  const now = Date.now(); const b = buckets.get(key);
  if (!b || b.reset < now) { buckets.set(key, { n: 1, reset: now + windowMs }); return true; }
  return ++b.n <= limit;
};
setInterval(() => { const n = Date.now(); for (const [k, b] of buckets) if (b.reset < n) buckets.delete(k); }, 60_000).unref();

const sendJson = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY }); res.end(JSON.stringify(body)); };

function proxy(req, res, target, rest, id, ip) {
  const url = new URL(target + rest);
  const sse = req.headers.accept === 'text/event-stream';
  const out = http.request({ hostname: url.hostname, port: url.port, path: url.pathname + url.search, method: req.method, headers: { ...req.headers, host: url.host, 'x-request-id': id, 'x-forwarded-for': ip }, timeout: sse ? 0 : 15000 }, (up) => {
    res.writeHead(up.statusCode, { ...up.headers, ...SECURITY });
    up.pipe(res);
  });
  out.on('timeout', () => out.destroy(new Error('timeout')));
  out.on('error', () => { if (!res.headersSent) sendJson(res, 502, { error: { code: 'BAD_GATEWAY', message: 'El servicio no respondió. Inténtalo de nuevo en unos segundos.' } }); else res.end(); });
  req.pipe(out);
}

function serveFile(res, file) {
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY }); return res.end('No encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SECURITY });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const id = String(req.headers['x-request-id'] || randomUUID()); const ip = (req.socket.remoteAddress || '').replace('::ffff:', '');
  const { pathname } = new URL(req.url, 'http://x');

  if (pathname === '/health') return sendJson(res, 200, { service: 'gateway', status: 'ok', uptime: Math.round(process.uptime()) });

  if (pathname.startsWith('/api/')) {
    const [, , svc, ...restParts] = pathname.split('/');
    const rest = '/' + restParts.join('/') + (req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '');
    if (!UPSTREAM[svc]) return sendJson(res, 404, { error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' } });
    if (restParts[0] === 'internal') return sendJson(res, 403, { error: { code: 'FORBIDDEN', message: 'Ruta interna.' } });
    if (!hit(`api:${ip}`, 600, 60_000)) return sendJson(res, 429, { error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiadas peticiones. Espera un momento.' } });
    if (pathname === '/api/identity/login' && !hit(`login:${ip}`, 30, 60_000)) return sendJson(res, 429, { error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiados intentos de inicio de sesión desde tu red. Espera un minuto.' } });
    if (pathname === '/api/tenants/public/register' && !hit(`reg:${ip}`, Number(env('REGISTER_LIMIT_PER_HOUR', 20)), 3_600_000)) return sendJson(res, 429, { error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiados registros desde tu red. Inténtalo más tarde.' } });
    return proxy(req, res, UPSTREAM[svc], rest, id, ip);
  }

  // Webs estáticas
  let file;
  if (pathname === '/') file = 'landing/index.html';
  else if (pathname === '/admin' || pathname === '/admin/') file = 'admin/index.html';
  else if (/^\/app\/[a-z0-9-]+\/?$/.test(pathname)) file = 'app/index.html';
  else if (/^\/menu\/[a-z0-9-]+\/?$/.test(pathname)) file = 'app/menu.html';
  else file = pathname.slice(1);
  const full = path.normalize(path.join(WEB, file));
  if (!full.startsWith(WEB + path.sep)) { res.writeHead(403); return res.end(); }
  serveFile(res, full);
});
server.listen(Number(env('PORT', 4000)), '0.0.0.0', () => console.log(`[gateway] http://localhost:${env('PORT', 4000)}`));
