// Avisos (campana) del restaurante. Cada rol ve solo lo que le toca:
//  · Administración: pagos y plan, límites, soporte, stock y operación del día.
//  · Gerencia: soporte, stock y operación.  · Mesero: platos listos.  · Cocina: comandas y stock.  · Caja: cuentas por cobrar y turno.
import { S, api, can, $$$, HOOKS } from './core.js';
import { fmtDate } from '/shared/lib.js';

const soft = (p) => p.catch(() => null);
const daysTo = (iso) => Math.ceil((new Date(iso) - Date.now()) / 86400000);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function billing(t, out) {
  if (!t) return;
  const st = t.tenant;
  if (st.status === 'TRIAL') {
    const d = daysTo(st.trialEndsAt);
    out.push({ id: `trial-${Math.max(d, 0)}`, tone: d <= 3 ? 'rose' : 'blue', icon: 'clock', title: d <= 0 ? 'Tu prueba gratuita terminó' : `Prueba gratuita: te ${d === 1 ? 'queda' : 'quedan'} ${plural(d, 'día', 'días')}`, text: 'Activa tu plan para seguir operando sin interrupciones.', action: { view: 'plan' } });
  }
  for (const i of t.invoices || []) {
    if (i.status === 'PENDING') {
      const late = new Date(i.dueAt) < new Date();
      out.push({ id: `inv-${i.id}-${late ? 'late' : 'due'}`, tone: late ? 'rose' : 'amber', icon: 'receipt', title: late ? `Factura ${i.number} vencida` : `Factura ${i.number} por pagar`, text: `${$$$(i.amount)} · ${late ? 'venció' : 'vence'} el ${fmtDate(i.dueAt, false)}. ${late ? 'Págala para evitar la suspensión.' : ''}`.trim(), action: { view: 'plan' } });
    } else if (i.status === 'PAID' && i.paidAt && Date.now() - new Date(i.paidAt) < 5 * 86400000) {
      out.push({ id: `paid-${i.id}`, tone: 'green', icon: 'check', title: `Pago recibido · ${i.number}`, text: `${$$$(i.amount)} el ${fmtDate(i.paidAt, false)}. ¡Gracias!`, at: i.paidAt, action: { view: 'plan' } });
    }
  }
  if (st.status === 'ACTIVE' && t.subscription?.periodEnd) {
    const d = daysTo(t.subscription.periodEnd);
    if (d >= 0 && d <= 5) out.push({ id: `renew-${t.subscription.periodEnd}`, tone: 'blue', icon: 'wallet', title: d === 0 ? 'Tu plan se renueva hoy' : `Tu plan se renueva en ${plural(d, 'día', 'días')}`, text: `Próximo cobro: ${$$$(t.subscription.amount)} el ${fmtDate(t.subscription.periodEnd, false)}.`, action: { view: 'plan' } });
  }
  const u = t.usage || {}; const lim = t.plan?.limits || {};
  for (const [k, used, max, label] of [['tables', u.tables, lim.maxTables, 'mesas'], ['staff', u.staffActive, lim.maxStaff, 'cuentas de personal'], ['dishes', u.dishes, lim.maxDishes, 'platillos']]) {
    if (max == null || used == null || max === 0) continue;
    const ratio = used / max;
    if (ratio >= 0.9) out.push({ id: `lim-${k}-${used >= max ? 'full' : 'near'}`, tone: used >= max ? 'rose' : 'amber', icon: 'layers', title: used >= max ? `Llegaste al límite de ${label}` : `Casi alcanzas el límite de ${label}`, text: `Usas ${used} de ${max} en tu plan ${t.plan.name}. Mejora tu plan para agregar más.`, action: { view: 'plan' } });
  }
}

function support(tickets, out) {
  for (const k of tickets || []) {
    if (k.lastAuthorRole === 'SUPERADMIN' && k.status !== 'CLOSED' && Date.now() - new Date(k.updatedAt) < 7 * 86400000) {
      out.push({ id: `tk-${k.id}-${k.updatedAt}`, tone: 'blue', icon: 'mail', title: `Soporte respondió: ${k.subject}`, text: k.status === 'RESOLVED' ? 'Marcaron tu ticket como resuelto.' : 'Revisa la respuesta del equipo de AdoboSaas.', at: k.updatedAt, action: { view: 'soporte' } });
    }
  }
}

function stock(items, out, view) {
  const low = (items || []).filter((x) => x.active !== false && Number(x.minimum) > 0 && Number(x.stock) <= Number(x.minimum));
  for (const x of low.slice(0, 4)) out.push({ id: `stock-${x.id}-${x.stock}`, tone: Number(x.stock) <= 0 ? 'rose' : 'amber', icon: 'bag', title: Number(x.stock) <= 0 ? `Sin stock: ${x.name}` : `Stock bajo: ${x.name}`, text: `Quedan ${x.stock} ${x.unit || 'uds.'} (mínimo ${x.minimum}).`, ...(view ? { action: { view } } : {}) });
  if (low.length > 4) out.push({ id: `stock-more-${low.length}`, tone: 'amber', icon: 'bag', title: `${low.length - 4} insumos más con stock bajo`, text: 'Revisa el inventario para reponerlos.' });
}

HOOKS.fetch = async () => {
  const out = []; if (S.support) return out; const role = S.user.role;
  if (can('ADMINISTRADOR', 'GERENTE')) {
    const [t, tickets, ing, dash] = await Promise.all([soft(api.get('/api/tenants/my/tenant')), soft(api.get('/api/support/tickets')), soft(api.get('/api/inventory/ingredients')), soft(api.get('/api/restaurant/dashboard'))]);
    if (can('ADMINISTRADOR')) billing(t, out);
    support(tickets, out); stock(ing, out);
    if (dash?.tables?.toCharge > 0) out.push({ id: `charge-${dash.tables.toCharge}`, tone: 'amber', icon: 'cash', title: `${plural(dash.tables.toCharge, 'cuenta espera', 'cuentas esperan')} cobro`, text: 'Los clientes ya pidieron la cuenta.', action: { view: 'caja' } });
    if (dash?.readyToServe > 0) out.push({ id: `ready-${dash.readyToServe}`, tone: 'green', icon: 'check', title: `${plural(dash.readyToServe, 'plato listo', 'platos listos')} para entregar`, text: 'Cocina ya terminó de prepararlos.', action: { view: 'salon' } });
    if (dash?.kitchenQueue > 0) out.push({ id: `kq-${dash.kitchenQueue}`, tone: 'blue', icon: 'flame', title: `${plural(dash.kitchenQueue, 'plato', 'platos')} en cola de cocina`, text: 'Pendientes de preparar.', action: { view: 'cocina' } });
  } else if (role === 'MESERO') {
    const ready = await soft(api.get('/api/restaurant/waiter/ready'));
    if (ready?.length) out.push({ id: `ready-${ready.length}-${ready[0].id}`, tone: 'green', icon: 'check', title: `${plural(ready.length, 'plato listo', 'platos listos')} para entregar`, text: 'Llévalos a la mesa para poder pedir la cuenta.', action: { view: 'salon' } });
  } else if (role === 'COCINERO' || role === 'JEFE_COCINA') {
    const [board, ing] = await Promise.all([soft(api.get('/api/restaurant/kitchen/board')), soft(api.get('/api/inventory/ingredients'))]);
    const pending = board?.pending?.length || 0;
    if (pending) out.push({ id: `kq-${pending}-${board.pending[0].id ?? ''}`, tone: 'blue', icon: 'flame', title: `${plural(pending, 'comanda pendiente', 'comandas pendientes')}`, text: 'Esperan que las empieces a preparar.', action: { view: 'cocina' } });
    stock(ing, out);
  } else if (role === 'CAJERO') {
    const [queue, shift] = await Promise.all([soft(api.get('/api/restaurant/cashier/queue')), soft(api.get('/api/restaurant/shifts/mine'))]);
    if (queue?.length) out.push({ id: `charge-${queue.length}-${queue[0].id}`, tone: 'amber', icon: 'cash', title: `${plural(queue.length, 'cuenta espera', 'cuentas esperan')} cobro`, text: 'Ya pidieron la cuenta.', action: { view: 'caja' } });
    if (!shift) out.push({ id: 'noshift', tone: 'rose', icon: 'alert', title: 'No tienes un turno de caja abierto', text: 'Pide a Administración que lo abra para poder cobrar.', action: { view: 'caja' } });
  }
  return out;
};
