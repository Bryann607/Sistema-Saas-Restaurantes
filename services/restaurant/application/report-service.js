'use strict';
const { E } = require('../../../packages/kit');
const O = require('../domain/order');
const LIMA_H = 5; // Perú no tiene horario de verano: UTC−5 todo el año.
const limaDate = (iso) => new Date(new Date(iso).getTime() - LIMA_H * 3600_000).toISOString().slice(0, 10);
const today = () => limaDate(new Date().toISOString());
const dayStartUtc = (ymd) => new Date(`${ymd}T00:00:00-05:00`).toISOString();
const nextDay = (ymd) => new Date(new Date(`${ymd}T00:00:00-05:00`).getTime() + 86_400_000).toISOString();

class ReportService {
  constructor({ orders, catalog }) { Object.assign(this, { orders, catalog }); }

  async summary(user, ent, { from, to }) {
    const t = user.tenantId; const branchId = user.branchId ?? null; const day = today();
    const ranged = ent.features.includes('reports');
    if (!ranged && ((from && from !== day) || (to && to !== day))) throw E.planLimit('Los reportes por rango de fechas están en el plan Pro o superior. Tu plan muestra el resumen de hoy.');
    from = from || day; to = to || from;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw E.badRequest('El rango de fechas no es válido.');
    if ((new Date(to) - new Date(from)) / 86_400_000 > 366) throw E.badRequest('El rango máximo es de un año.');
    const start = dayStartUtc(from); const end = nextDay(to);
    const [paid, payments, cancelled] = await Promise.all([this.orders.paidOrders(t, start, end, branchId), this.orders.paymentsBetween(t, start, end, branchId), this.orders.cancelledCount(t, start, end, branchId)]);
    const lines = await this.orders.linesOfOrders(t, paid.map((o) => o.id));

    const sum = (arr, f) => O.fromCents(arr.reduce((s, x) => s + O.cents(f(x)), 0));
    const sales = sum(paid, (o) => o.total);
    const byMethod = {}; for (const p of payments) byMethod[p.method_name] = O.fromCents(O.cents(byMethod[p.method_name] || 0) + O.cents(p.amount));
    const byType = {}; for (const o of paid) { const k = o.type; byType[k] = byType[k] || { orders: 0, sales: 0 }; byType[k].orders++; byType[k].sales = O.fromCents(O.cents(byType[k].sales) + O.cents(o.total)); }
    const days = new Map(); for (const o of paid) { const d = limaDate(o.closed_at); const x = days.get(d) || { date: d, sales: 0, orders: 0 }; x.sales = O.fromCents(O.cents(x.sales) + O.cents(o.total)); x.orders++; days.set(d, x); }
    const byDay = []; for (let d = from; d <= to; d = limaDate(nextDay(d))) byDay.push(days.get(d) || { date: d, sales: 0, orders: 0 });
    const dishes = new Map(); for (const l of lines) { const x = dishes.get(l.name) || { name: l.name, qty: 0, revenue: 0 }; x.qty += l.qty; x.revenue = O.fromCents(O.cents(x.revenue) + O.cents(l.unit_price) * l.qty); dishes.set(l.name, x); }
    const byWaiter = {}; for (const o of paid) { byWaiter[o.waiter_name] = O.fromCents(O.cents(byWaiter[o.waiter_name] || 0) + O.cents(o.total)); }
    return { from, to, ranged, sales, orders: paid.length, avgTicket: paid.length ? O.fromCents(Math.round(O.cents(sales) / paid.length)) : 0, cancelled, byMethod, byType, byDay, byWaiter, topDishes: [...dishes.values()].sort((a, b) => b.qty - a.qty).slice(0, 10) };
  }

  async dashboard(user, ent) {
    const t = user.tenantId;
    const branchId = user.branchId ?? null;
    const [today_, open, floor, ready, kitchen] = await Promise.all([this.summary(user, ent, {}), this.orders.list(t, { statuses: O.OPEN_STATUSES, branchId }), this.catalog.tables(t, branchId), this.orders.readyLines(t, { branchId }), this.orders.kitchenLines(t, ['PENDIENTE', 'EN_PREPARACION'], { branchId })]);
    const byStatus = {}; for (const o of open) byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    return { today: today_, openOrders: open.length, openByStatus: byStatus, tables: { total: floor.length, occupied: floor.filter((x) => x.status !== 'DISPONIBLE').length, toCharge: floor.filter((x) => x.status === 'POR_COBRAR').length }, readyToServe: ready.length, kitchenQueue: kitchen.length };
  }
}
module.exports = { ReportService };
