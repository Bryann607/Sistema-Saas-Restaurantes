'use strict';
const http = require('node:http');
const { randomUUID, timingSafeEqual } = require('node:crypto');
const jwt = require('./jwt');

class AppError extends Error {
  constructor(status, code, message, details) { super(message); this.status = status; this.code = code; this.details = details; }
}
const E = {
  badRequest: (m, d) => new AppError(400, 'BAD_REQUEST', m, d),
  unauthorized: (m = 'Tu sesión no es válida. Inicia sesión de nuevo.') => new AppError(401, 'UNAUTHORIZED', m),
  forbidden: (m = 'Tu rol no tiene permiso para hacer esto.') => new AppError(403, 'FORBIDDEN', m),
  notFound: (m = 'No se encontró lo que buscas.') => new AppError(404, 'NOT_FOUND', m),
  conflict: (m) => new AppError(409, 'CONFLICT', m),
  unprocessable: (m, d) => new AppError(422, 'UNPROCESSABLE', m, d),
  planLimit: (m) => new AppError(402, 'PLAN_LIMIT', m),
  tooMany: (m) => new AppError(429, 'TOO_MANY_REQUESTS', m),
  unavailable: (m = 'Servicio no disponible por ahora.') => new AppError(503, 'UNAVAILABLE', m),
};

const compile = (pattern) => {
  const keys = [];
  const re = pattern.replace(/\/:([a-zA-Z_]+)/g, (_, k) => { keys.push(k); return '/([^/]+)'; });
  return { regex: new RegExp(`^${re}/?$`), keys };
};

function createApp({ name, jwtSecret, internalKey, health }) {
  const routes = [];
  const add = (method) => (path, ...handlers) => {
    const { regex, keys } = compile(path);
    routes.push({ method, regex, keys, handlers });
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > 1_048_576) { reject(E.badRequest('El contenido es demasiado grande.')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(E.badRequest('El cuerpo debe ser JSON válido.')); }
    });
    req.on('error', reject);
  });

  const send = (res, status, body, id) => {
    const payload = body === undefined ? '' : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'X-Request-Id': id, 'Cache-Control': 'no-store' });
    res.end(payload);
  };

  const server = http.createServer(async (req, res) => {
    const id = req.headers['x-request-id'] || randomUUID();
    const started = Date.now();
    const url = new URL(req.url, 'http://x');
    let status = 500;
    try {
      if (url.pathname === '/health') {
        const detail = health ? await health() : {};
        status = 200; return send(res, 200, { service: name, status: 'ok', uptime: Math.round(process.uptime()), ...detail }, id);
      }
      const method = req.method;
      const route = routes.find((r) => r.method === method && r.regex.test(url.pathname));
      if (!route) throw E.notFound('Esa ruta no existe.');
      const m = route.regex.exec(url.pathname);
      const params = {}; route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      const auth = (req.headers.authorization || '').replace(/^Bearer /, '') || url.searchParams.get('token') || '';
      const ctx = {
        req, res, id, method, path: url.pathname, params,
        query: Object.fromEntries(url.searchParams), user: auth ? jwt.verify(auth, jwtSecret) : null,
        body: ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? await readBody(req) : {},
        statusCode: 200, status(n) { this.statusCode = n; return this; },
      };
      const handlers = route.handlers;
      for (let i = 0; i < handlers.length - 1; i++) await handlers[i](ctx);
      const result = await handlers[handlers.length - 1](ctx);
      if (result && result.__sse) return;
      status = result === undefined ? 204 : ctx.statusCode;
      send(res, status, result, id);
    } catch (err) {
      if (err instanceof AppError) { status = err.status; send(res, status, { error: { code: err.code, message: err.message, details: err.details } }, id); }
      else { console.error(`[${name}] ${id}`, err); status = 500; send(res, 500, { error: { code: 'INTERNAL', message: 'Ocurrió un error inesperado. Inténtalo de nuevo.' } }, id); }
    } finally {
      if (process.env.LOG_REQUESTS === '1') console.log(`[${name}] ${req.method} ${url.pathname} ${status} ${Date.now() - started}ms`);
    }
  });

  // Guards reutilizables (middleware: lanzan error o no hacen nada)
  const guards = {
    user: (ctx) => { if (!ctx.user) throw E.unauthorized(); },
    roles: (...allowed) => (ctx) => {
      if (!ctx.user) throw E.unauthorized();
      if (!allowed.includes(ctx.user.role)) throw E.forbidden();
    },
    tenantUser: (...allowed) => (ctx) => {
      if (!ctx.user) throw E.unauthorized();
      if (!ctx.user.tenantId) throw E.forbidden('Esta acción es para usuarios de un restaurante.');
      if (allowed.length && !allowed.includes(ctx.user.role)) throw E.forbidden();
    },
    internal: (ctx) => {
      const given = Buffer.from(String(ctx.req.headers['x-internal-key'] || ''));
      const real = Buffer.from(internalKey);
      if (given.length !== real.length || !timingSafeEqual(given, real)) throw E.forbidden('Ruta interna.');
    },
  };

  return {
    get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE'),
    guards, server,
    listen: (port) => new Promise((r) => server.listen(port, '0.0.0.0', () => { console.log(`[${name}] escuchando en :${port}`); r(server); })),
  };
}
module.exports = { createApp, AppError, E };
