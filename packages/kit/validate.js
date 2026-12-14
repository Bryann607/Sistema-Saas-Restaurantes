'use strict';
const { E } = require('./http');
const str = (v, name, { min = 1, max = 200, optional = false } = {}) => {
  if (v == null || v === '') { if (optional) return null; throw E.badRequest(`Falta ${name}.`); }
  if (typeof v !== 'string') throw E.badRequest(`${name} debe ser texto.`);
  const t = v.trim();
  if (t.length < min || t.length > max) throw E.badRequest(`${name} debe tener entre ${min} y ${max} caracteres.`);
  return t;
};
const num = (v, name, { min = 0, max = 1e9, integer = false, optional = false } = {}) => {
  if (v == null || v === '') { if (optional) return null; throw E.badRequest(`Falta ${name}.`); }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw E.badRequest(`${name} debe ser un número entre ${min} y ${max}.`);
  if (integer && !Number.isInteger(n)) throw E.badRequest(`${name} debe ser un número entero.`);
  return n;
};
const money = (v, name, opts = {}) => {
  const n = num(v, name, { min: 0, max: 1_000_000, ...opts });
  if (n !== null && Math.abs(n * 100 - Math.round(n * 100)) > 1e-6) throw E.badRequest(`${name} admite máximo 2 decimales.`);
  return n === null ? null : Math.round(n * 100) / 100;
};
const oneOf = (v, name, list, { optional = false } = {}) => {
  if (v == null && optional) return null;
  if (!list.includes(v)) throw E.badRequest(`${name} no es válido. Opciones: ${list.join(', ')}.`);
  return v;
};
const email = (v, name = 'El correo') => {
  const t = str(v, name, { max: 120 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) throw E.badRequest(`${name} no tiene un formato válido.`);
  return t;
};
const url = (v, name, { optional = true } = {}) => {
  if (v == null || v === '') { if (optional) return null; throw E.badRequest(`Falta ${name}.`); }
  const t = String(v).trim();
  if (t.length > 300_000) throw E.badRequest(`${name} es demasiado grande.`);
  if (!/^(https?:\/\/|data:image\/(png|jpeg|webp|svg\+xml|gif);base64,)/i.test(t)) throw E.badRequest(`${name} debe ser una URL http(s) o una imagen en base64.`);
  return t;
};
const hex = (v, name) => {
  if (!/^#[0-9a-fA-F]{6}$/.test(String(v || ''))) throw E.badRequest(`${name} debe ser un color como #1B5E20.`);
  return String(v).toLowerCase();
};
const bool = (v) => v === true || v === 1 || v === '1' || v === 'true';
module.exports = { str, num, money, oneOf, email, url, hex, bool };
