'use strict';
const { E } = require('../../../packages/kit');
const RESERVED = new Set(['admin', 'app', 'api', 'www', 'support', 'soporte', 'menu', 'static', 'assets', 'login', 'signup', 'registro', 'adobosaas', 'health', 'web', 'demo-admin']);
const assertSlug = (slug) => {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/.test(slug)) throw E.badRequest('El nombre de la dirección debe tener de 3 a 30 caracteres: minúsculas, números y guiones (sin espacios).');
  if (RESERVED.has(slug)) throw E.badRequest('Ese nombre está reservado. Elige otro.');
};
const slugify = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
const ACTIVE_STATUSES = ['TRIAL', 'ACTIVE'];
const TRANSITIONS = { TRIAL: ['ACTIVE', 'SUSPENDED', 'CANCELLED'], ACTIVE: ['SUSPENDED', 'CANCELLED'], SUSPENDED: ['ACTIVE', 'TRIAL', 'CANCELLED'], CANCELLED: [] };
const assertTransition = (from, to) => {
  if (from === to) return;
  if (!TRANSITIONS[from]?.includes(to)) throw E.unprocessable(`No se puede pasar de ${from} a ${to}.`);
};
const addMonths = (iso, n) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString(); };
const addDays = (iso, n) => new Date(new Date(iso).getTime() + n * 86_400_000).toISOString();
module.exports = { assertSlug, slugify, ACTIVE_STATUSES, assertTransition, addMonths, addDays };
