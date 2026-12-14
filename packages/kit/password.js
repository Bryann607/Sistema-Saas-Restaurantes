'use strict';
const { scryptSync, randomBytes, timingSafeEqual } = require('node:crypto');
const hash = (plain) => {
  const salt = randomBytes(16).toString('hex');
  return `scrypt$${salt}$${scryptSync(plain, salt, 64).toString('hex')}`;
};
const verify = (plain, stored) => {
  const [alg, salt, digest] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !digest) return false;
  const a = scryptSync(String(plain), salt, 64);
  const b = Buffer.from(digest, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};
module.exports = { hash, verify };
