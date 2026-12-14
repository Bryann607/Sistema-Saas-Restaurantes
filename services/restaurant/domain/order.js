'use strict';
// Reglas de comanda heredadas del modelo Luxury. Todo es lógica pura (sin BD ni HTTP), fácil de probar.
const { E } = require('../../../packages/kit');
const { LINE } = require('./states');

const OPEN_STATUSES = ['PENDIENTE', 'EN_PREPARACION', 'LISTO', 'ENTREGADO', 'POR_COBRAR'];
const cents = (n) => Math.round(Number(n) * 100);
const fromCents = (c) => Math.round(c) / 100;

const activeLines = (lines) => lines.filter((l) => l.status !== LINE.CANCELADO);
const totalOf = (lines) => fromCents(activeLines(lines).reduce((s, l) => s + cents(l.unit_price) * l.qty, 0));

// Estado agregado de la comanda a partir del estado de cada producto.
const deriveStatus = (order, lines) => {
  if (['PAGADO', 'CANCELADO'].includes(order.status)) return order.status;
  const act = activeLines(lines);
  if (!act.length) return 'CANCELADO';
  if (order.bill_requested) return 'POR_COBRAR';
  if (act.every((l) => l.status === LINE.ENTREGADO)) return 'ENTREGADO';
  // El progreso lo marca cocina: las bebidas/postres de servicio directo nacen "listos" y no deben adelantar la comanda.
  const kitchen = act.filter((l) => l.station === 'COCINA');
  const basis = (kitchen.length ? kitchen : act).map((l) => l.status);
  if (basis.every((s) => s === LINE.LISTO || s === LINE.ENTREGADO)) return 'LISTO';
  if (basis.some((s) => s !== LINE.PENDIENTE)) return 'EN_PREPARACION';
  return 'PENDIENTE';
};

const assertCanRequestBill = (order, lines) => {
  if (!OPEN_STATUSES.includes(order.status) || order.status === 'POR_COBRAR') throw E.conflict('Esta cuenta ya no se puede solicitar.');
  const act = activeLines(lines);
  if (!act.length) throw E.conflict('La comanda no tiene productos.');
  const ok = order.type === 'MESA' ? act.every((l) => l.status === LINE.ENTREGADO) : act.every((l) => [LINE.LISTO, LINE.ENTREGADO].includes(l.status));
  if (!ok) throw E.conflict(order.type === 'MESA' ? 'Antes de pedir la cuenta, todos los platos deben estar entregados en la mesa.' : 'Antes de cobrar, todo el pedido debe estar listo.');
};

// Reparto del cobro: valida montos (en céntimos) y vueltos en efectivo.
const planPayments = (remainingCents, requested, methods) => {
  if (!Array.isArray(requested) || !requested.length) throw E.badRequest('Indica al menos un pago.');
  let sum = 0;
  const lines = requested.map((p) => {
    const m = methods.find((x) => x.code === p.method || x.name === p.method);
    if (!m || !m.active) throw E.badRequest(`El método de pago "${p.method}" no está disponible.`);
    const amount = cents(p.amount);
    if (!(amount > 0) || Math.abs(Number(p.amount) * 100 - amount) > 1e-6) throw E.badRequest('Cada importe debe ser mayor a 0 y con máximo 2 decimales.');
    const isCash = m.code === 'EFECTIVO';
    let tendered = null; let change = null;
    if (isCash && p.tendered != null) { tendered = cents(p.tendered); if (tendered < amount) throw E.badRequest('El efectivo recibido no cubre el importe.'); change = tendered - amount; }
    const reference = p.reference == null ? null : String(p.reference).trim();
    if (!isCash && (!reference || reference.length < 3 || reference.length > 40)) throw E.badRequest(`Ingresa el código de operación de ${m.name} (3 a 40 caracteres).`);
    sum += amount;
    return { method: m, amount, tendered, change, reference };
  });
  if (sum > remainingCents) throw E.badRequest(`Los pagos (${fromCents(sum).toFixed(2)}) superan el saldo (${fromCents(remainingCents).toFixed(2)}).`);
  return { lines, closes: sum === remainingCents };
};
module.exports = { LINE, OPEN_STATUSES, cents, fromCents, activeLines, totalOf, deriveStatus, assertCanRequestBill, planPayments };
