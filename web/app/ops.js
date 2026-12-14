import { html, $, $$, mount, toast, fmtDate, ago, openModal, ask, pill, TYPE_LABELS, ROLE_LABELS, dishPhoto } from '/shared/lib.js';
import { S, KEY, api, register, can, $$$, header, go, hasFeature } from './core.js';
import { icon, kpiCard, panel, areaChart, donut, progressList, ring, greeting, todayLabel, pct, TONES } from '/shared/charts.js';

const KITCHEN = ['COCINERO', 'JEFE_COCINA', 'ADMINISTRADOR'];
const modules = () => S.brand.modules || {};
const refreshLive = () => go(S.view, { silent: true });

document.addEventListener('error', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.matches('.dish-card-photo img')) return;
  const placeholder = document.createElement('span');
  placeholder.className = 'dish-card-placeholder';
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.textContent = '🍽️';
  image.replaceWith(placeholder);
}, true);

// ---------------- Resumen ----------------
async function dashboard(host) {
  const lima = (back = 0) => new Date(Date.now() - 5 * 3600000 - back * 86400000).toISOString().slice(0, 10);
  const [d, week] = await Promise.all([api.get('/api/restaurant/dashboard'), hasFeature('reports') ? api.get(`/api/restaurant/reports/summary?from=${lima(6)}&to=${lima(0)}`).catch(() => null) : null]);
  const t = d.today; const days = week?.byDay || [];
  const yesterday = days.length > 1 ? days[days.length - 2].sales : null; const salesDelta = yesterday > 0 ? Math.round(((t.sales - yesterday) / yesterday) * 100) : null;
  const methods = Object.entries(t.byMethod).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, display: $$$(value) }));
  const dishes = t.topDishes.slice(0, 6).map((dish) => ({ label: dish.name, value: dish.qty, display: `${dish.qty} uds.`, sub: `Ventas ${$$$(dish.revenue)}`, rank: true }));
  const statuses = Object.entries(d.openByStatus).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label: pill(label), value, display: value, max: d.openOrders }));
  const free = Math.max(0, d.tables.total - d.tables.occupied); const occupancy = pct(d.tables.occupied, d.tables.total);
  const empty = (ic, text) => html`<div class="panel-empty">${icon(ic, 28)}<span>${text}</span></div>`;
  mount(host, html`<div class="dash">
  <div class="dash-hero"><div><h2>${greeting()}, ${S.user.name.split(' ')[0]} 👋</h2><p>Así va el servicio de <b>${S.brand.displayName || 'tu restaurante'}</b> en este momento.</p></div><span class="date-pill">${icon('clock', 16)} ${todayLabel()}</span></div>
  <nav class="quick-actions" aria-label="Accesos rápidos">
    <button data-act="nav" data-v="salon"><span class="quick-icon">▦</span><span><b>Abrir salón</b><small>Mesas y pedidos</small></span><i aria-hidden="true">→</i></button>
    <button data-act="nav" data-v="cocina"><span class="quick-icon">♨</span><span><b>Ver cocina</b><small>Comandas pendientes</small></span><i aria-hidden="true">→</i></button>
    <button data-act="nav" data-v="caja"><span class="quick-icon">▤</span><span><b>Ir a caja</b><small>Cobros y turnos</small></span><i aria-hidden="true">→</i></button>
  </nav>
  <div class="dash-kpis">
    ${kpiCard({ label: 'Ventas cobradas hoy', value: $$$(t.sales), icon: 'wallet', tone: 'green', delta: salesDelta, deltaLabel: 'vs. ayer', hint: 'Cuentas ya pagadas' })}
    ${kpiCard({ label: 'Cuentas pagadas', value: t.orders, icon: 'receipt', tone: 'blue', hint: `${d.tables.toCharge} por cobrar ahora` })}
    ${kpiCard({ label: 'Ticket promedio', value: $$$(t.avgTicket), icon: 'trend', tone: 'violet', hint: 'Por cuenta pagada' })}
    ${kpiCard({ label: 'Pedidos abiertos', value: d.openOrders, icon: 'bag', tone: 'amber', hint: `${d.kitchenQueue} en cocina · ${d.readyToServe} listos` })}
  </div>
  <div class="dash-row">
    <div class="c-8">${week && days.length > 1 ? panel('Ventas de los últimos 7 días', areaChart(days.map((x) => ({ label: x.date.slice(8) + '/' + x.date.slice(5, 7), value: x.sales, show: $$$(x.sales) })), { color: TONES.blue, ariaLabel: 'Ventas diarias' }), { sub: `${$$$(week.sales)} en ${week.orders} cuentas`, right: html`<button class="chip-s" data-act="nav" data-v="reportes">Ver reportes</button>` })
      : panel('Pedidos abiertos por estado', statuses.length ? progressList(statuses) : empty('check', 'Sin pedidos abiertos en este momento.'), { sub: hasFeature('reports') ? 'Aún no hay ventas suficientes para graficar' : 'La gráfica de ventas por día está en el plan Pro' })}</div>
    <div class="c-4">${panel('Cobros por método', methods.length ? donut(methods, { center: $$$(t.sales), sub: 'Cobrado hoy', size: 164 }) : empty('wallet', 'Aún no hay cobros hoy.'), { sub: 'Hoy' })}</div>
  </div>
  <div class="dash-row">
    <div class="c-4">${panel('Ocupación del salón', html`<div class="split">${ring(occupancy, { size: 124, color: occupancy > 85 ? TONES.rose : TONES.green, sub: 'ocupado' })}<div class="stat-pair" style="grid-template-columns:1fr 1fr"><div><b>${d.tables.occupied}</b><span>Ocupadas</span></div><div><b>${free}</b><span>Libres</span></div><div style="grid-column:1/-1"><b>${d.tables.toCharge}</b><span>Esperando cobro</span></div></div></div>`, { sub: `${d.tables.total} mesas en total` })}</div>
    <div class="c-4">${panel('Lo más pedido hoy', dishes.length ? progressList(dishes) : empty('star', 'Cuando se cobre la primera cuenta aparecerán los platillos.'))}</div>
    <div class="c-4">${panel('Cocina en vivo', html`<div class="stat-pair"><div><b>${d.kitchenQueue}</b><span>En cola</span></div><div><b>${d.readyToServe}</b><span>Por entregar</span></div><div><b>${d.openOrders}</b><span>Abiertos</span></div></div>${statuses.length ? progressList(statuses) : empty('check', 'Sin pedidos abiertos.')}`, { sub: 'Estado de los pedidos abiertos', right: html`<button class="chip-s" data-act="nav" data-v="cocina">Abrir</button>` })}</div>
  </div></div>`);
}

// ---------------- Salón ----------------
async function salon(host) {
  const [floor, ready] = await Promise.all([api.get('/api/restaurant/floor'), can('MESERO', 'ADMINISTRADOR') ? api.get('/api/restaurant/waiter/ready') : []]);
  const m = modules();
  const tableState = { DISPONIBLE: 'Libre', OCUPADA: 'Ocupada', POR_COBRAR: 'Por cobrar' };
  const statusCounts = { DISPONIBLE: floor.filter((t) => t.status === 'DISPONIBLE').length, OCUPADA: floor.filter((t) => t.status === 'OCUPADA').length, POR_COBRAR: floor.filter((t) => t.status === 'POR_COBRAR').length };
  mount(host, html`${header('Salón', 'Toca una mesa para tomar el pedido o ver su cuenta', can('MESERO', 'ADMINISTRADOR') ? html`${m.takeaway !== false ? html`<button class="btn" data-act="new-order" data-type="PARA_LLEVAR">+ Para llevar</button>` : ''}` : html``)}
  ${ready.length ? html`<div class="bell" role="status"><b>🔔 ${ready.length} producto(s) listo(s) para entregar</b>${ready.map((r) => html`<div class="item"><span class="grow"><b>${r.qty}× ${r.name}</b> · ${r.table ? `Mesa ${r.table}` : TYPE_LABELS[r.type]} <span class="muted small">(#${r.orderCode}, hace ${ago(r.readySince)})</span></span><button class="btn sm primary" data-act="deliver" data-id="${r.lineId}">Entregado</button></div>`)}</div>` : ''}
  ${floor.length ? html`<div class="salon-summary" aria-label="Estado de mesas">
    <span><i class="free"></i>Libres <b>${statusCounts.DISPONIBLE}</b></span><span><i class="busy"></i>Ocupadas <b>${statusCounts.OCUPADA}</b></span><span><i class="paying"></i>Por cobrar <b>${statusCounts.POR_COBRAR}</b></span>
  </div><div class="tables">${floor.map((t) => html`<button class="tbtn ${t.status}" data-act="table" data-id="${t.id}" data-num="${t.number}" data-order="${t.order?.id || ''}" aria-label="Mesa ${t.number}, ${tableState[t.status] || t.status}, ${t.capacity} personas">
    <span class="table-plan" aria-hidden="true"><span class="table-seats" data-count="${Math.min(t.capacity, 8)}">${Array.from({ length: Math.min(t.capacity, 8) }, () => html`<i></i>`)}</span><span class="table-surface"><small>MESA</small><b>${t.number}</b></span></span>
    <span class="table-caption"><span class="table-caption-title"><b>Mesa ${t.number}</b><small>${t.capacity} personas</small></span>
      ${t.order ? html`<span class="table-order"><span>${pill(t.order.status)}<b class="mono">${$$$(t.order.total)}</b></span><small>${t.order.waiter} · ${ago(t.order.since)}</small></span>` : html`<span class="table-state"><i></i>${tableState[t.status] || t.status}</span>`}
    </span></button>`)}</div>` : html`<div class="empty">No hay mesas configuradas. Ve a “Carta y mesas”.</div>`}`);
}

async function loadMenu() { S.menu = await api.get('/api/restaurant/menu'); }
function cartTotal() { return S.cart.lines.reduce((s, l) => s + l.price * l.qty, 0); }
function composerHtml() {
  const c = S.cart; const cat = S.menu.find((x) => x.id === c.cat) || S.menu[0];
  const title = c.type === 'MESA' ? `Mesa ${c.tableNumber}${c.orderCode ? ` · cuenta #${c.orderCode}` : ''}` : TYPE_LABELS[c.type];
  return html`<div class="row between"><h2 style="margin:0">${title}</h2><button class="btn sm" data-act="close-modal" aria-label="Cerrar">✕</button></div>
  <div class="composer" style="margin-top:1rem"><div><div class="category-filters" role="group" aria-label="Filtrar platillos por categoría">${S.menu.map((x) => html`<button type="button" aria-pressed="${x.id === cat?.id}" data-act="cart-cat" data-id="${x.id}">${x.name}</button>`)}</div>
    <div class="menu-grid">${(cat?.dishes || []).map((d) => html`<button class="dish" data-act="cart-add" data-id="${d.id}" aria-label="Agregar ${d.name}, ${$$$(d.price)}">
      <span class="dish-card-photo"><img src="${dishPhoto(d)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
      <span class="dish-card-content"><span class="dish-card-heading"><b>${d.name}</b>${d.station === 'DIRECTO' ? html`<span class="pill">Directo</span>` : ''}</span>
        ${d.description ? html`<span class="dish-card-description">${d.description}</span>` : ''}
        <span class="dish-card-footer"><b class="mono">${$$$(d.price)}</b><span class="dish-card-add" aria-hidden="true">+</span></span>
      </span></button>`)}</div></div>
  <div class="cart"><h3>Pedido</h3>${c.lines.length ? c.lines.map((l) => html`<div class="line"><b>${l.name}</b><span class="mono">${$$$(l.price * l.qty)}</span><span class="qty"><button data-act="cart-qty" data-id="${l.dishId}" data-d="-1" aria-label="Quitar uno">−</button><b>${l.qty}</b><button data-act="cart-qty" data-id="${l.dishId}" data-d="1" aria-label="Agregar uno">+</button></span>
      <input data-change="cart-note" data-id="${l.dishId}" placeholder="Nota (sin ají, bien cocido…)" value="${l.notes || ''}" maxlength="120" style="padding:.3rem .5rem;font-size:.82rem"></div>`) : html`<p class="muted">Toca un plato para agregarlo.</p>`}
    ${c.type !== 'MESA' ? html`<div class="col" style="margin-top:.6rem"><input data-input="cart-field" data-f="name" placeholder="Nombre del cliente" value="${c.customer.name || ''}" maxlength="80">${c.type === 'PARA_LLEVAR' ? html`<input data-input="cart-field" data-f="phone" placeholder="Teléfono (opcional)" value="${c.customer.phone || ''}" maxlength="20">` : ''}</div>` : ''}
    <div class="dashed"></div><div class="row between"><b>Total</b><b class="mono" style="font-size:1.2rem">${$$$(cartTotal())}</b></div>
    <button class="btn primary lg" style="width:100%;margin-top:.7rem" data-act="cart-send" ${c.lines.length ? '' : 'disabled'}>${c.orderCode ? 'Agregar a la cuenta' : 'Enviar pedido'}</button></div></div>`;
}
const repaintCart = () => S.cartOv?.update(composerHtml());
async function openComposer(init) {
  await loadMenu();
  if (!S.menu.length) return toast('La carta está vacía. Agrega platillos en “Carta y mesas”.', 'bad');
  S.cart = { ...init, cat: S.menu[0].id, lines: [], customer: {} };
  S.cartOv = openModal(composerHtml(), { wide: true, onClose: () => { S.cart = null; S.cartOv = null; } });
}

// ---------------- Detalle de pedido ----------------
const NEXT_LABEL = { PENDIENTE: 'Iniciar', EN_PREPARACION: 'Marcar listo', LISTO: 'Entregar' };
function lineActions(o, l) {
  const open = !['POR_COBRAR', 'PAGADO', 'CANCELADO'].includes(o.status); const out = [];
  const kitchenStep = ['PENDIENTE', 'EN_PREPARACION'].includes(l.status) && l.station === 'COCINA' && can(...KITCHEN);
  const serveStep = l.status === 'LISTO' && can('MESERO', 'ADMINISTRADOR');
  if (open && (kitchenStep || serveStep)) out.push(html`<button class="btn sm primary" data-act="advance" data-id="${l.id}">${NEXT_LABEL[l.status]}</button>`);
  if (open && ['PENDIENTE', 'EN_PREPARACION', 'LISTO'].includes(l.status) && can('MESERO', 'ADMINISTRADOR', 'GERENTE')) out.push(html`<button class="btn sm danger" data-act="cancel-line" data-id="${l.id}" data-name="${l.name}">Anular</button>`);
  return out;
}
function orderHtml(o) {
  const open = !['POR_COBRAR', 'PAGADO', 'CANCELADO'].includes(o.status); const live = !['PAGADO', 'CANCELADO'].includes(o.status);
  return html`<div class="row between"><div><h2 style="margin:0">${o.table ? `Mesa ${o.table.number}` : TYPE_LABELS[o.type]} <span class="mono muted">#${o.code}</span></h2><span class="muted small">${o.waiter.name} · ${fmtDate(o.createdAt)}${o.customer.name ? ` · ${o.customer.name}` : ''}</span></div><div class="row">${pill(o.status)}<button class="btn sm" data-act="close-modal" aria-label="Cerrar">✕</button></div></div>
  ${o.customer.address ? html`<p class="small">📍 ${o.customer.address} · ☎ ${o.customer.phone}</p>` : ''}${o.cancelReason ? html`<p class="pill bad">Anulado: ${o.cancelReason}</p>` : ''}
  <div class="ticket" style="margin:1rem 0">${o.lines.map((l) => html`<div class="line" style="${l.status === 'CANCELADO' ? 'opacity:.5;text-decoration:line-through' : ''}"><span><b>${l.qty}× ${l.name}</b> ${pill(l.status)}${l.notes ? html`<div class="muted small">${l.notes}</div>` : ''}</span><span class="mono">${$$$(l.qty * l.unitPrice)}</span><span class="row wrap">${lineActions(o, l)}</span></div>`)}
    <div class="dashed"></div><div class="row between"><b>Total</b><b class="mono" style="font-size:1.2rem">${$$$(o.total)}</b></div>${o.paid ? html`<div class="row between small"><span>Pagado</span><span class="mono">${$$$(o.paid)}</span></div><div class="row between small"><b>Saldo</b><b class="mono">${$$$(o.remaining)}</b></div>` : ''}</div>
  ${o.payments.length ? html`<div class="small muted" style="margin-bottom:.8rem">${o.payments.map((p) => `${p.method} ${$$$(p.amount)}${p.reference ? ` (${p.reference})` : ''}`).join(' · ')}</div>` : ''}
  <div class="row wrap">${open && o.type === 'MESA' && can('MESERO', 'ADMINISTRADOR') ? html`<button class="btn" data-act="add-more" data-id="${o.id}">+ Agregar consumo</button>` : ''}
    ${live && o.status !== 'POR_COBRAR' && can('MESERO', 'ADMINISTRADOR') ? html`<button class="btn accent" data-act="bill" data-id="${o.id}">Pedir la cuenta</button>` : ''}
    ${o.status === 'POR_COBRAR' && can('CAJERO', 'ADMINISTRADOR') ? html`<button class="btn primary" data-act="pay" data-id="${o.id}">Cobrar ${$$$(o.remaining)}</button>` : ''}
    ${o.status === 'PAGADO' ? html`<button class="btn" data-act="receipt" data-id="${o.id}">Ver comprobante</button>` : ''}
    ${live && can('MESERO', 'ADMINISTRADOR', 'GERENTE') ? html`<button class="btn danger" data-act="cancel-order" data-id="${o.id}">Anular pedido</button>` : ''}</div>`;
}
async function showOrder(id) {
  const o = await api.get(`/api/restaurant/orders/${id}`);
  if (S.orderOv && document.body.contains(S.orderOv)) S.orderOv.update(orderHtml(o)); else S.orderOv = openModal(orderHtml(o), { wide: true, onClose: () => { S.orderOv = null; refreshLive(); } });
  S.orderId = id; return o;
}
const afterOrderChange = async () => { if (S.orderOv) await showOrder(S.orderId); };

// ---------------- Pedidos ----------------
async function pedidos(host) {
  const scope = S.pedScope || 'open';
  const rows = await api.get(`/api/restaurant/orders?scope=${scope}`);
  mount(host, html`${header('Pedidos', scope === 'open' ? 'Cuentas abiertas ahora' : 'Últimas 24 horas', html`<select data-change="ped-scope" aria-label="Filtro"><option value="open" ${scope === 'open' ? 'selected' : ''}>Abiertos</option><option value="today" ${scope === 'today' ? 'selected' : ''}>Últimas 24 h</option></select>`)}
  <div class="card scroll-x">${rows.length ? html`<table class="tbl"><thead><tr><th>#</th><th>Mesa / tipo</th><th>Mesero</th><th>Estado</th><th>Total</th><th>Hora</th></tr></thead><tbody>${rows.map((o) => html`<tr class="click" data-act="show-order" data-id="${o.id}"><td class="mono">${o.code}</td><td>${o.table ? `Mesa ${o.table}` : TYPE_LABELS[o.type]}${o.customer ? html`<div class="muted small">${o.customer}</div>` : ''}</td><td>${o.waiter}</td><td>${pill(o.status)}</td><td class="mono">${$$$(o.total)}</td><td class="muted small">${fmtDate(o.createdAt)}</td></tr>`)}</tbody></table>` : html`<div class="empty">No hay pedidos en esta vista.</div>`}</div>`);
}

// ---------------- Cocina ----------------
async function cocina(host) {
  const b = await api.get('/api/restaurant/kitchen/board'); const canAdv = can(...KITCHEN);
  if (!S.kdsSource) {
    const token = (S.support ? sessionStorage : localStorage).getItem(KEY);
    if (token) {
      S.kdsSource = new EventSource(`/api/restaurant/kitchen/stream?token=${encodeURIComponent(token)}`);
      const refreshFromKds = () => { if (S.view === 'cocina') go('cocina', { silent: true }); };
      S.kdsSource.addEventListener('snapshot', refreshFromKds);
      S.kdsSource.addEventListener('kds', (event) => {
        const id = event.lastEventId;
        if (id && S.kdsSeen.has(id)) return;
        if (id) S.kdsSeen.add(id);
        refreshFromKds();
      });
      S.kdsSource.onerror = () => {
        // Polling cada 5 segundos en core.js permanece como respaldo RNF08.
      };
    }
  }
  const col = (title, items, cls, action) => html`<section aria-label="${title}"><h3>${title} <span class="pill">${items.length}</span></h3>${items.length ? items.map((c) => html`<article class="kcard ${cls} ${cls !== 'ready' && Date.now() - new Date(c.since) > 15 * 60000 ? 'late' : ''}"><div class="row between"><span><b class="q">${c.qty}×</b><b>${c.name}</b></span><span class="muted small">${ago(c.since)}</span></div>
    <div class="small muted">${c.table ? `Mesa ${c.table}` : TYPE_LABELS[c.type]} · #${c.orderCode} · ${c.waiter}</div>${c.notes ? html`<div class="pill warn" style="margin-top:.3rem;white-space:normal">⚠ ${c.notes}</div>` : ''}${c.orderNotes ? html`<div class="small">📝 ${c.orderNotes}</div>` : ''}
    ${action && canAdv ? html`<button class="btn sm primary" style="margin-top:.5rem;width:100%" data-act="advance" data-id="${c.lineId}">${action}</button>` : ''}</article>`) : html`<p class="muted small" style="margin-top:.8rem">Nada por aquí.</p>`}</section>`;
  mount(host, html`${header('Cocina', 'Tiempo real SSE · respaldo de polling cada 5 segundos · rojo = más de 15 min esperando')}<div class="board">${col('Pendientes', b.pending, '', 'Iniciar')}${col('En preparación', b.preparing, 'prep', 'Marcar listo')}${col('Listos', b.ready, 'ready', null)}</div>`);
}

// ---------------- Caja ----------------
function shiftCard(s) {
  return html`<div class="card"><div class="row between"><h3 style="margin:0">${s.cashierName}</h3>${pill(s.status === 'ABIERTO' ? 'ACTIVE' : 'CLOSED')}</div><div class="muted small">Abierto ${fmtDate(s.openedAt)}${s.closedAt ? ` · cerrado ${fmtDate(s.closedAt)}` : ''}</div>
    <div class="grid g3" style="margin:.7rem 0;gap:.6rem"><div class="kpi"><b style="font-size:1.2rem">${$$$(s.openingAmount)}</b><span>Inicial</span></div><div class="kpi"><b style="font-size:1.2rem">${$$$(s.totalCollected)}</b><span>Cobrado</span></div><div class="kpi"><b style="font-size:1.2rem">${$$$(s.expectedCash)}</b><span>Efectivo esperado</span></div></div>
    ${Object.keys(s.byMethod).length ? html`<div class="small muted">${Object.entries(s.byMethod).map(([k, v]) => `${k}: ${$$$(v)}`).join(' · ')}</div>` : ''}
    ${s.status === 'CERRADO' ? html`<div class="small" style="margin-top:.4rem">Contado ${$$$(s.closingAmount)} · diferencia <b style="color:var(--${s.difference === 0 ? 'good' : 'bad'})">${$$$(s.difference)}</b></div>` : can('ADMINISTRADOR', 'GERENTE') ? html`<button class="btn sm danger" style="margin-top:.6rem" data-act="close-shift" data-id="${s.id}" data-name="${s.cashierName}" data-exp="${s.expectedCash}">Cerrar turno</button>` : ''}</div>`;
}
async function caja(host) {
  const isCashier = can('CAJERO'); const manage = can('ADMINISTRADOR', 'GERENTE');
  const [queue, receipts, mine, shifts] = await Promise.all([api.get('/api/restaurant/cashier/queue'), api.get('/api/restaurant/receipts'), isCashier ? api.get('/api/restaurant/shifts/mine') : null, manage ? api.get('/api/restaurant/shifts') : []]);
  mount(host, html`${header('Caja', 'Cuentas por cobrar, turnos y comprobantes', manage ? html`<button class="btn primary" data-act="open-shift">Abrir turno</button>` : html``)}
  ${isCashier ? (mine ? html`<div style="margin-bottom:1rem">${shiftCard(mine)}</div>` : html`<div class="card" style="margin-bottom:1rem;border-color:var(--warn)"><b>Sin turno abierto.</b> Pide a Administración que abra tu turno para poder cobrar.</div>`) : ''}
  <h3>Por cobrar (${queue.length})</h3>${queue.length ? html`<div class="grid g3">${queue.map((o) => html`<div class="ticket"><div class="row between"><b>${o.table ? `Mesa ${o.table.number}` : TYPE_LABELS[o.type]}</b><span class="mono muted">#${o.code}</span></div><div class="muted small">${o.waiter.name}${o.customer.name ? ` · ${o.customer.name}` : ''}</div><div class="dashed"></div><div class="row between"><span>${o.lines.filter((l) => l.status !== 'CANCELADO').length} ítems</span><b class="mono" style="font-size:1.2rem">${$$$(o.remaining)}</b></div>
    <div class="row" style="margin-top:.6rem"><button class="btn sm" data-act="show-order" data-id="${o.id}">Ver</button>${can('CAJERO', 'ADMINISTRADOR') ? html`<button class="btn sm primary grow" data-act="pay" data-id="${o.id}">Cobrar</button>` : ''}</div></div>`)}</div>` : html`<div class="empty">No hay cuentas por cobrar.</div>`}
  ${manage ? html`<h3 style="margin-top:1.5rem">Turnos</h3>${shifts.length ? html`<div class="grid g2">${shifts.slice(0, 6).map(shiftCard)}</div>` : html`<div class="empty">Aún no hay turnos. Abre uno para tu cajero.</div>`}` : ''}
  <h3 style="margin-top:1.5rem">Últimos comprobantes</h3><div class="card scroll-x">${receipts.length ? html`<table class="tbl"><tbody>${receipts.slice(0, 10).map((r) => html`<tr class="click" data-act="receipt" data-id="${r.id}"><td class="mono">#${r.code}</td><td>${r.table ? `Mesa ${r.table}` : TYPE_LABELS[r.type]}</td><td class="mono">${$$$(r.total)}</td><td class="muted small">${fmtDate(r.closedAt)}</td></tr>`)}</tbody></table>` : html`<p class="muted">Todavía no hay cuentas cobradas.</p>`}</div>`);
}
const payRow = (methods, amount = '', first = false) => html`<div class="payrow card flat" style="padding:.7rem"><div class="grid g3" style="gap:.5rem"><label class="f">Método<select name="method" data-change="pay-method">${methods.map((m) => html`<option value="${m.code}">${m.name}</option>`)}</select></label><label class="f">Monto<input name="amount" type="number" step="0.01" min="0.01" value="${amount}" required></label><label class="f"><span data-lbl>Efectivo recibido (opcional)</span><input name="extra" autocomplete="off" ${first ? '' : ''}></label></div></div>`;
async function openPay(id) {
  const [o, methods] = await Promise.all([api.get(`/api/restaurant/orders/${id}`), api.get('/api/restaurant/payment-methods')]); const act = methods.filter((m) => m.active); S.payMethods = act;
  const ov = openModal(html`<div class="row between"><h2 style="margin:0">Cobrar #${o.code}</h2><button class="btn sm" data-act="close-modal">✕</button></div><p>Saldo por cobrar: <b class="mono" style="font-size:1.3rem">${$$$(o.remaining)}</b></p>
    <form class="col" data-submit="pay-submit" data-id="${o.id}" data-total="${o.remaining}"><div id="payRows">${payRow(act, o.remaining, true)}</div><div class="row between"><button type="button" class="btn sm" data-act="pay-split">+ Dividir con otro método</button><label class="f" style="max-width:240px"><span class="hint">Nombre en el comprobante (opcional)</span><input name="customerName" maxlength="80" value="${o.customer.name || ''}"></label></div>
    <p class="small muted">Si los pagos suman menos que el saldo, queda como pago parcial. Yape, Plin y tarjeta piden el código de operación.</p><button class="btn primary lg" type="submit">Registrar cobro</button></form>`, { wide: false });
  S.payOv = ov;
}
function receiptHtml(r) {
  const o = r.order; const b = r.business;
  return html`<div class="receipt"><div style="text-align:center"><b style="font-size:1.1rem">${b.name}</b><div>Comprobante ${r.number}</div><div>${fmtDate(r.issuedAt)}</div>${r.customer ? html`<div>Cliente: ${r.customer}</div>` : ''}<div>${o.table ? `Mesa ${o.table.number}` : TYPE_LABELS[o.type]} · Pedido #${o.code}</div></div><div class="dashed"></div>
    ${o.lines.filter((l) => l.status !== 'CANCELADO').map((l) => html`<div class="row between"><span>${l.qty}× ${l.name}</span><span>${$$$(l.qty * l.unitPrice)}</span></div>`)}<div class="dashed"></div>
    <div class="row between"><span>Subtotal</span><span>${$$$(r.subtotal)}</span></div><div class="row between"><span>IGV (${Math.round(b.taxRate * 100)}%)</span><span>${$$$(r.tax)}</span></div><div class="row between"><b>TOTAL</b><b>${$$$(r.total)}</b></div><div class="dashed"></div>
    ${o.payments.map((p) => html`<div class="row between"><span>${p.method}${p.reference ? ` ${p.reference}` : ''}</span><span>${$$$(p.amount)}</span></div>${p.change ? html`<div class="row between"><span>Vuelto</span><span>${$$$(p.change)}</span></div>` : ''}`)}<div class="dashed"></div><div style="text-align:center">¡Gracias por su visita!</div></div>`;
}
async function showReceipt(orderId) { const r = await api.get(`/api/restaurant/receipts/${orderId}`); openModal(html`${receiptHtml(r)}<div class="row right no-print" style="margin-top:1rem"><button class="btn" data-act="close-modal">Cerrar</button><button class="btn primary" data-act="print">Imprimir</button></div>`); }

register({ dashboard, salon, pedidos, cocina, caja }, {
  'ped-scope': (el) => { S.pedScope = el.value; go('pedidos'); },
  table: async (el) => { const order = el.dataset.order; if (order) return showOrder(Number(order)); if (!can('MESERO', 'ADMINISTRADOR')) return toast('Mesa libre', ''); await openComposer({ type: 'MESA', tableId: Number(el.dataset.id), tableNumber: el.dataset.num }); },
  'new-order': (el) => openComposer({ type: el.dataset.type }),
  'add-more': async (el) => { const o = await api.get(`/api/restaurant/orders/${el.dataset.id}`); S.orderOv?.close(); await openComposer({ type: 'MESA', tableId: o.table.id, tableNumber: o.table.number, orderCode: o.code }); },
  'show-order': (el) => showOrder(Number(el.dataset.id)),
  'cart-cat': (el) => { S.cart.cat = Number(el.dataset.id); repaintCart(); },
  'cart-add': (el) => { const id = Number(el.dataset.id); const d = S.menu.flatMap((c) => c.dishes).find((x) => x.id === id); const l = S.cart.lines.find((x) => x.dishId === id); if (l) l.qty++; else S.cart.lines.push({ dishId: id, name: d.name, price: d.price, qty: 1, notes: '' }); repaintCart(); },
  'cart-qty': (el) => { const l = S.cart.lines.find((x) => x.dishId === Number(el.dataset.id)); l.qty += Number(el.dataset.d); if (l.qty < 1) S.cart.lines = S.cart.lines.filter((x) => x !== l); repaintCart(); },
  'cart-note': (el) => { S.cart.lines.find((x) => x.dishId === Number(el.dataset.id)).notes = el.value; },
  'cart-field': (el) => { S.cart.customer[el.dataset.f] = el.value; },
  'cart-send': async () => {
    const c = S.cart; const o = await api.post('/api/restaurant/orders', { type: c.type, tableId: c.tableId, customer: c.customer, lines: c.lines.map((l) => ({ dishId: l.dishId, qty: l.qty, notes: l.notes || undefined })) });
    S.cartOv.close(); toast(c.orderCode ? 'Consumo agregado a la cuenta' : `Pedido #${o.code} enviado`, 'good'); await showOrder(o.id);
  },
  advance: async (el) => { await api.post(`/api/restaurant/lines/${el.dataset.id}/advance`); if (S.orderOv) await afterOrderChange(); else await refreshLive(); },
  deliver: async (el) => { await api.post(`/api/restaurant/lines/${el.dataset.id}/advance`); toast('Entregado ✔', 'good'); await refreshLive(); },
  'cancel-line': async (el) => { const v = await ask(`Anular “${el.dataset.name}”`, [{ name: 'reason', label: 'Motivo', required: true, max: 120 }], { submit: 'Anular producto', danger: true }); if (!v) return; await api.post(`/api/restaurant/lines/${el.dataset.id}/cancel`, v); toast('Producto anulado'); await showOrder(S.orderId); },
  'cancel-order': async (el) => { const v = await ask('Anular pedido completo', [{ name: 'reason', label: 'Motivo', required: true, max: 120 }], { submit: 'Anular pedido', danger: true }); if (!v) return; await api.post(`/api/restaurant/orders/${el.dataset.id}/cancel`, v); toast('Pedido anulado'); await showOrder(Number(el.dataset.id)); },
  bill: async (el) => { await api.post(`/api/restaurant/orders/${el.dataset.id}/bill`); toast('Cuenta enviada a caja', 'good'); await showOrder(Number(el.dataset.id)); },
  pay: async (el) => { S.orderOv?.close(); await openPay(Number(el.dataset.id)); },
  'pay-split': () => { $('#payRows').insertAdjacentHTML('beforeend', payRow(S.payMethods, '').s); },
  'pay-method': (el) => { const row = el.closest('.payrow'); $('[data-lbl]', row).textContent = el.value === 'EFECTIVO' ? 'Efectivo recibido (opcional)' : 'Código de operación'; const i = $('[name=extra]', row); i.required = el.value !== 'EFECTIVO'; i.value = ''; i.placeholder = el.value === 'EFECTIVO' ? 'Ej. 100' : 'Ej. 12345678'; },
  'pay-submit': async (f, _e, fd) => {
    const payments = $$('.payrow', f).map((r) => { const method = $('[name=method]', r).value; const amount = Number($('[name=amount]', r).value); const extra = $('[name=extra]', r).value.trim(); return method === 'EFECTIVO' ? { method, amount, tendered: extra ? Number(extra) : undefined } : { method, amount, reference: extra }; });
    const r = await api.post(`/api/restaurant/orders/${f.dataset.id}/pay`, { payments, customerName: fd.customerName || undefined });
    S.payOv?.close();
    if (r.order.status === 'PAGADO') { toast('Cuenta cobrada ✔', 'good'); openModal(html`${receiptHtml(r.receipt)}<div class="row right no-print" style="margin-top:1rem"><button class="btn" data-act="close-modal">Cerrar</button><button class="btn primary" data-act="print">Imprimir</button></div>`, { onClose: refreshLive }); }
    else { toast(`Pago parcial registrado. Saldo: ${$$$(r.order.remaining)}`, 'good'); await showOrder(r.order.id); }
  },
  receipt: (el) => showReceipt(Number(el.dataset.id)), print: () => window.print(),
  'open-shift': async () => {
    const staff = (await api.get('/api/identity/staff')).filter((s) => s.role === 'CAJERO' && s.active);
    if (!staff.length) return toast('Primero crea una cuenta con rol Caja en “Personal”.', 'bad');
    const v = await ask('Abrir turno de caja', [{ name: 'cashierId', label: 'Cajero', type: 'select', options: staff.map((s) => ({ value: s.id, label: s.name })) }, { name: 'amount', label: 'Efectivo inicial en caja', type: 'number', step: '0.01', min: 0, value: '100', required: true }], { submit: 'Abrir turno' }); if (!v) return;
    await api.post('/api/restaurant/shifts', { cashierId: v.cashierId, cashierName: staff.find((s) => String(s.id) === v.cashierId).name, openingAmount: Number(v.amount) }); toast('Turno abierto', 'good'); go('caja');
  },
  'close-shift': async (el) => { const v = await ask(`Cerrar turno de ${el.dataset.name}`, [{ name: 'amount', label: 'Efectivo contado en caja', type: 'number', step: '0.01', min: 0, required: true, hint: `El sistema espera ${$$$(el.dataset.exp)}` }], { submit: 'Cerrar turno', danger: true }); if (!v) return; const r = await api.post(`/api/restaurant/shifts/${el.dataset.id}/close`, { closingAmount: Number(v.amount) }); toast(r.difference === 0 ? 'Turno cuadrado ✔' : `Turno cerrado. Diferencia: ${$$$(r.difference)}`, r.difference === 0 ? 'good' : ''); go('caja'); },
}, ['dashboard', 'salon', 'pedidos', 'cocina', 'caja']);
