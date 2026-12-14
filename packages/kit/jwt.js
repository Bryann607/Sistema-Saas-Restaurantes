'use strict';
// JWT HS256 mínimo, sin dependencias. Suficiente para tokens internos del SaaS.
const { createHmac, timingSafeEqual } = require('node:crypto');
const b64 = (b) => Buffer.from(b).toString('base64url');
const sign = (payload, secret, ttlSeconds = 8 * 3600) => {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify({ iat: now, exp: now + ttlSeconds, ...payload }));
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
};
const verify = (token, secret) => {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const expected = createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
};
module.exports = { sign, verify };
