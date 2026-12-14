import { html, raw, $, $$, mount, mountQuietly, esc, createApi, bindActions, toast, money, fmtDate, ago, debounce, applyTheme, openModal, ask, pill, sparkline, bars, ROLE_LABELS, FEATURE_LABELS, limitText, initial, PRESETS } from '/shared/lib.js';
import { icon, kpiCard, panel, areaChart, donut, progressList, badge, avatar, greeting, todayLabel, pct, TONES } from '/shared/charts.js';
import { net, quiet } from '/shared/lib.js';
import '/shared/feedback.js';
import { topbar, setTopbarTitle, startNotifications, stopNotifications } from '/shared/notifications.js';

const KEY = 'adobo_sa';
const api = createApi(KEY, { onAuthFail: () => logout() });
const S = { user: null, view: 'resumen', filter: { q: '', status: '' }, ticketStatus: '', timer: null, drawer: null, tenantNames: new Map() };
const app = $('#app');
const NAV = [['resumen', 'dashboard', 'Resumen'], ['restaurantes', 'store', 'Restaurantes'], ['planes', 'layers', 'Planes'], ['facturacion', 'receipt', 'Facturación'], ['soporte', 'support', 'Soporte'], ['monitoreo', 'pulse', 'Monitoreo'], ['plataforma', 'sliders', 'Plataforma']];
const EV = { 'order.created': 'Pedidos creados', 'order.paid': 'Cuentas cobradas', 'auth.login': 'Inicios de sesión', 'auth.login_failed': 'Logins fallidos', 'auth.locked': 'Cuentas bloqueadas', 'tenant.registered': 'Altas nuevas', 'ticket.created': 'Tickets nuevos', 'payment.refunded': 'Extornos', 'order.line_advanced': 'Avances en cocina', 'auth.password_changed': 'Cambios de contraseña', 'staff.created': 'Personal creado', 'invoice.paid': 'Facturas pagadas', 'invoice.issued': 'Facturas emitidas', 'order.partial_payment': 'Pagos parciales' };
const SB = { ACTIVE: ['Activo', 'green'], TRIAL: ['En prueba', 'blue'], SUSPENDED: ['Suspendido', 'amber'], CANCELLED: ['Cancelado', 'slate'], PENDING: ['Pendiente', 'amber'], PAID: ['Pagada', 'green'], VOID: ['Anulada', 'slate'], OPEN: ['Abierto', 'rose'], IN_PROGRESS: ['En curso', 'blue'], WAITING_CUSTOMER: ['Esperando cliente', 'violet'], RESOLVED: ['Resuelto', 'green'], CLOSED: ['Cerrado', 'slate'] };
const sbadge = (st) => badge(...(SB[st] || [st, 'slate']));
const confirmAsk = (title, intro, submit = 'Confirmar', danger = true) => ask(title, [], { intro, submit, danger });
const refreshTenantNames = async () => { const t = await api.get('/api/tenants/admin/tenants'); S.tenantNames = new Map(t.map((x) => [x.id, x.name])); return t; };
const tname = (id) => S.tenantNames.get(id) || `#${id}`;

// ---------- Acceso ----------
function loginScreen(error = '') {
  mount(app, html`<div class="login admin-login"><section class="admin-login-hero"><div class="admin-login-brand"><span class="logo-mark">A</span><div><b>AdoboSaas</b><span>Control de plataforma</span></div></div>
    <div class="admin-login-copy"><span class="admin-eyebrow"><i></i> ESPACIO DE ADMINISTRACIÓN</span><h1>Tu operación,<br>en una sola vista.</h1><p>Gestiona restaurantes, planes y el crecimiento de tu plataforma desde un centro de control seguro.</p>
      <div class="admin-login-highlights"><span><b>01</b> Clientes y suscripciones</span><span><b>02</b> Operación en tiempo real</span></div></div><div class="admin-login-orbit" aria-hidden="true"><i></i><i></i><i></i></div></section>
    <section class="admin-login-form-wrap"><a class="admin-login-back" href="/">← Volver a la página principal</a><form class="admin-login-form col" data-submit="login" autocomplete="off"><div><span class="admin-eyebrow">BIENVENIDO DE VUELTA</span><h2>Inicia sesión</h2><p class="muted">Ingresa con tu cuenta de superadministrador.</p></div>
    ${error ? html`<div class="pill bad" role="alert">${error}</div>` : ''}
    <label class="f">Correo electrónico<input type="email" name="email" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="admin@tudominio.com"></label><label class="f">Contraseña<input type="password" name="password" required autocomplete="off" placeholder="Tu contraseña"></label>
    <button class="btn primary lg" type="submit">Entrar al panel <span aria-hidden="true">→</span></button><span class="admin-login-secure"><i></i> Acceso privado y protegido</span></form><span class="admin-login-footer">AdoboSaas <span>·</span> Panel de superadministración</span></section></div>`);
}
function logout() { stopNotifications(); localStorage.removeItem(KEY); clearInterval(S.timer); S.user = null; loginScreen(); }
async function boot() {
  if (!localStorage.getItem(KEY)) return loginScreen();
  try { S.user = await api.get('/api/identity/me'); if (S.user.role !== 'SUPERADMIN') throw new Error(); } catch { localStorage.removeItem(KEY); return loginScreen(); }
  mount(app, html`<div class="shell"><aside class="side"><div class="logo"><span class="logo-mark">A</span><div><b>AdoboSaas</b><small>Centro de control</small></div></div>
    <nav class="nav" aria-label="Secciones">${NAV.map(([k, i, l]) => html`<button data-act="nav" data-v="${k}"><span class="ico" aria-hidden="true">${icon(i, 19)}</span>${l}</button>`)}</nav><a class="admin-home-link" href="/">← Página principal</a>
    <div class="who"><b>${S.user.name}</b><span>${S.user.email}</span><div class="who-actions"><button class="btn sm" data-act="pwd">Contraseña</button><button class="btn sm" data-act="logout">Salir</button></div></div></aside><div class="shell-col">${topbar({ crumb: 'AdoboSaas', title: 'Resumen', user: S.user.name, sub: 'Superadmin' })}<main class="main" id="view"></main></div></div>`);
  startNotifications({ scope: 'sa', fetcher: adminNotifications, onAction: adminNotifAction });
  go(location.hash.slice(1) || 'resumen');
}
async function go(view) {
  if (!VIEWS[view]) view = 'resumen'; S.view = view; location.hash = view; clearInterval(S.timer);
  $$('.nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.v === view ? 'page' : 'false'));
  setTopbarTitle(NAV.find((n) => n[0] === view)?.[2] || 'Resumen');
  const host = $('#view'); mount(host, html`<p class="muted">Cargando…</p>`);
  net.hint = `Cargando ${(NAV.find((n) => n[0] === view)?.[2] || 'la sección').toLowerCase()}…`;
  try { await VIEWS[view](host); } catch (e) { mount(host, html`<div class="empty">No se pudo cargar: ${e.message}</div>`); } finally { net.hint = ''; }
}
const header = (title, sub, right = html``) => html`<header><div><h2>${title}</h2><p class="muted" style="margin:0">${sub}</p></div><div class="row wrap">${right}</div></header>`;

// ---------- Vistas ----------
const VIEWS = {
  async resumen(host) {
    const [stats, metrics, health, tenants, open] = await Promise.all([api.get('/api/tenants/admin/stats'), api.get('/api/support/admin/metrics'), api.get('/api/support/admin/health'), refreshTenantNames(), api.get('/api/support/admin/tickets?status=OPEN')]);
    const t = stats.totals; const down = health.filter((h) => h.status !== 'up');
    const weeks = stats.signupsByWeek; const last = weeks[weeks.length - 1]?.signups || 0; const prev = weeks[weeks.length - 2]?.signups || 0;
    const weekDelta = prev > 0 ? Math.round(((last - prev) / prev) * 100) : null; const signups8 = weeks.reduce((n, w) => n + w.signups, 0);
    const plans = Object.entries(stats.byPlan); const planTotal = plans.reduce((n, [, v]) => n + v, 0);
    const activity = Object.entries(metrics.last24h).sort((x, y) => y[1] - x[1]).slice(0, 6);
    mount(host, html`<div class="dash">
      <div class="dash-hero"><div><h2>${greeting()}, ${S.user.name.split(' ')[0]} 👋</h2><p>Así va AdoboSaas hoy: clientes, ingresos y salud de la plataforma.</p></div><span class="date-pill">${icon('clock', 16)} ${todayLabel()}</span></div>
      ${down.length ? html`<div class="dash-note">${icon('alert', 18)}<span>Servicios con problemas: <b>${down.map((d) => d.service).join(', ')}</b> — <a href="#monitoreo">ver monitoreo</a></span></div>` : ''}
      <div class="dash-kpis">
        ${kpiCard({ label: 'Restaurantes', value: t.tenants, icon: 'store', tone: 'blue', hint: `${t.active} activos · ${t.trial} en prueba` })}
        ${kpiCard({ label: 'Ingreso mensual (MRR)', value: money(stats.mrr), icon: 'wallet', tone: 'green', hint: stats.mrrPotentialFromTrials ? `+ ${money(stats.mrrPotentialFromTrials)} potencial en pruebas` : 'Solo cuentas activas' })}
        ${kpiCard({ label: 'Facturas por cobrar', value: money(stats.pendingInvoices.amount), icon: 'receipt', tone: 'amber', hint: `${stats.pendingInvoices.count} pendientes` })}
        ${kpiCard({ label: 'Tickets abiertos', value: open.counts.OPEN || 0, icon: 'support', tone: 'violet', hint: `${metrics.failedLogins24h} logins fallidos en 24 h` })}
      </div>
      <div class="dash-row">
        <div class="c-8">${panel('Altas por semana', areaChart(weeks.map((w) => ({ label: w.weekStart.slice(5).replace('-', '/'), value: w.signups, show: `${w.signups} ${w.signups === 1 ? 'alta' : 'altas'}` })), { color: TONES.blue, ariaLabel: 'Altas de restaurantes por semana' }), { sub: `${signups8} altas en las últimas 8 semanas`, right: weekDelta == null ? '' : html`<span class="delta ${weekDelta >= 0 ? 'up' : 'down'}">${weekDelta >= 0 ? '▲' : '▼'} ${Math.abs(weekDelta)}% vs. semana previa</span>` })}</div>
        <div class="c-4">${panel('Restaurantes por estado', donut([{ label: 'Activos', value: t.active, color: TONES.green }, { label: 'En prueba', value: t.trial, color: TONES.blue }, { label: 'Suspendidos', value: t.suspended, color: TONES.amber }, { label: 'Cancelados', value: t.cancelled, color: TONES.rose }], { center: t.tenants, sub: 'Restaurantes', size: 168, empty: 'Sin restaurantes' }))}</div>
      </div>
      <div class="dash-row">
        <div class="c-4">${panel('Distribución por plan', progressList(plans.map(([k, v], i) => ({ label: k, value: v, max: planTotal, display: `${v} · ${pct(v, planTotal)}%`, icon: 'layers' })), { empty: 'Aún no hay restaurantes.' }), { sub: 'Clientes que no están cancelados' })}</div>
        <div class="c-4">${panel('Salud de los servicios', progressList(health.map((h) => ({ label: h.service.charAt(0).toUpperCase() + h.service.slice(1), value: h.uptimePct ?? 100, max: 100, display: `${h.uptimePct ?? '—'}% · ${h.latencyMs ?? '—'} ms`, color: h.status === 'up' ? TONES.green : h.status === 'degraded' ? TONES.amber : TONES.rose, icon: 'pulse' })), { empty: 'Sin datos de salud.' }), { sub: 'Disponibilidad y latencia', right: html`<a class="chip-s" href="#monitoreo">Ver todo</a>` })}</div>
        <div class="c-4">${panel('Pruebas por vencer', stats.trialEndingSoon.length ? html`<ul class="feed">${stats.trialEndingSoon.map((x) => html`<li class="click" data-act="open-tenant" data-id="${x.id}" style="cursor:pointer">${avatar(x.name, 38)}<div class="feed-main"><b>${x.name}</b><small>/${x.slug}</small></div>${badge(fmtDate(x.trialEndsAt, false), 'amber')}</li>`)}</ul>` : html`<div class="panel-empty">${icon('check', 28)}<span>Ninguna prueba vence en los próximos 3 días.</span></div>`, { sub: 'Próximos 3 días' })}</div>
      </div>
      <div class="dash-row">
        <div class="c-8">${panel('Restaurantes más activos', metrics.ranking.length ? html`<div class="scroll-x"><table class="dtable"><thead><tr><th>Restaurante</th><th class="num">Pedidos</th><th class="num">Ventas</th><th>Actividad</th></tr></thead><tbody>${metrics.ranking.slice(0, 6).map((r) => html`<tr class="click" data-act="open-tenant" data-id="${r.tenantId}"><td><span class="cell-who">${avatar(tname(r.tenantId))}${tname(r.tenantId)}</span></td><td class="num">${r.orders7d}</td><td class="num">${money(r.sales7d)}</td><td>${badge('hace ' + ago(r.lastActivity), 'green')}</td></tr>`)}</tbody></table></div>` : html`<div class="panel-empty">${icon('trend', 28)}<span>Todavía no hay actividad en los últimos 7 días.</span></div>`, { sub: 'Últimos 7 días' })}</div>
        <div class="c-4">${panel('Actividad en 24 h', progressList(activity.map(([k, n]) => ({ label: EV[k] || k, value: n, rank: true, display: n })), { empty: 'Sin eventos en las últimas 24 horas.' }), { sub: 'Eventos más frecuentes' })}</div>
      </div></div>`);
  },

  async restaurantes(host) {
    const stats = await api.get('/api/tenants/admin/stats'); const t = stats.totals;
    mount(host, html`${header('Restaurantes', 'Todos los clientes que alquilan el sistema')}
    <div class="dash">
      <div class="dash-kpis">
        ${kpiCard({ label: 'Restaurantes', value: t.tenants, icon: 'store', tone: 'blue', hint: 'Registrados en total' })}
        ${kpiCard({ label: 'Activos (pagan)', value: t.active, icon: 'check', tone: 'green', hint: `${money(stats.mrr)} al mes` })}
        ${kpiCard({ label: 'En prueba', value: t.trial, icon: 'clock', tone: 'cyan', hint: `${stats.trialEndingSoon.length} vencen en 3 días` })}
        ${kpiCard({ label: 'Suspendidos o cancelados', value: t.suspended + t.cancelled, icon: 'alert', tone: 'amber', hint: `${t.suspended} suspendidos · ${t.cancelled} cancelados` })}
      </div>
      ${panel('Todos los restaurantes', html`<div class="toolbar"><input id="q" data-input="filter-q" placeholder="Buscar por nombre, dirección o correo" style="max-width:340px" value="${S.filter.q}">
        <select data-change="filter-status" style="max-width:200px" aria-label="Estado"><option value="">Todos los estados</option>${['TRIAL', 'ACTIVE', 'SUSPENDED', 'CANCELLED'].map((s) => html`<option value="${s}" ${S.filter.status === s ? 'selected' : ''}>${{ TRIAL: 'En prueba', ACTIVE: 'Activos', SUSPENDED: 'Suspendidos', CANCELLED: 'Cancelados' }[s]}</option>`)}</select></div>
        <div class="scroll-x" id="tenantTable"></div>`, { sub: 'Toca una fila para abrir su ficha' })}
    </div>`);
    await loadTenantTable();
  },

  async planes(host) {
    const [plans, features, stats] = await Promise.all([api.get('/api/tenants/admin/plans'), api.get('/api/tenants/admin/features'), api.get('/api/tenants/admin/stats')]);
    const arpu = stats.totals.active ? stats.mrr / stats.totals.active : 0; const TONE = [TONES.blue, TONES.violet, TONES.amber, TONES.green, TONES.rose];
    mount(host, html`${header('Planes', 'Lo que ofreces y cuánto cuesta. Los cambios aplican de inmediato a los restaurantes de ese plan.', html`<button class="btn primary" data-act="plan-new">+ Nuevo plan</button>`)}
    <div class="dash">
      <div class="dash-kpis">
        ${kpiCard({ label: 'Planes publicados', value: plans.filter((p) => p.active).length, icon: 'layers', tone: 'blue', hint: `${plans.length} en total` })}
        ${kpiCard({ label: 'Clientes de pago', value: stats.totals.active, icon: 'check', tone: 'green', hint: `${stats.totals.trial} más en prueba` })}
        ${kpiCard({ label: 'Ingreso mensual (MRR)', value: money(stats.mrr), icon: 'wallet', tone: 'violet', hint: 'Solo cuentas activas' })}
        ${kpiCard({ label: 'Ingreso por cliente', value: money(arpu), icon: 'trend', tone: 'amber', hint: 'Promedio mensual' })}
      </div>
      <div class="plan-grid">${plans.map((p, i) => html`<form class="panel plan-edit" data-submit="plan-save" data-id="${p.id}">
        <div class="plan-top"><span class="pl-lead" style="--c:${TONE[i % TONE.length]}">${icon('layers', 20)}</span><div class="grow"><h3>${p.name}</h3><span class="mono sub">${p.code}</span></div>${p.active ? badge('Visible', 'green') : badge('Oculto', 'slate')}</div>
        <div class="plan-price"><b>${money(p.priceMonthly)}</b><span>/ mes</span><em>${stats.byPlan[p.name] || 0} clientes</em></div>
        <label class="f">Nombre<input name="name" value="${p.name}" required></label><label class="f">Descripción<input name="description" value="${p.description}" maxlength="160"></label>
        <label class="f">Precio mensual (S/)<input name="price" type="number" step="0.01" min="0" value="${p.priceMonthly}" required></label>
        <div class="grid g3" style="gap:.5rem"><label class="f">Mesas<input name="maxTables" type="number" min="0" value="${p.limits.maxTables ?? ''}" placeholder="∞"></label><label class="f">Personal<input name="maxStaff" type="number" min="0" value="${p.limits.maxStaff ?? ''}" placeholder="∞"></label><label class="f">Platillos<input name="maxDishes" type="number" min="0" value="${p.limits.maxDishes ?? ''}" placeholder="∞"></label></div>
        <fieldset class="feat"><legend class="small muted">Funciones incluidas</legend>${Object.entries(features).map(([k, label]) => html`<label class="check"><input type="checkbox" name="features" value="${k}" ${p.features.includes(k) ? 'checked' : ''}> ${label}</label>`)}</fieldset>
        <div class="row wrap"><label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Visible al público</label><label class="check"><input type="checkbox" name="highlight" ${p.highlight ? 'checked' : ''}> Destacado</label></div>
        <button class="btn primary" type="submit">Guardar plan</button></form>`)}</div>
    </div>`);
  },

  async facturacion(host) {
    await refreshTenantNames();
    const status = S.invStatus || '';
    const all = await api.get('/api/tenants/admin/invoices');
    const inv = status ? all.filter((i) => i.status === status) : all;
    const total = (st) => all.filter((i) => i.status === st).reduce((n, i) => n + i.amount, 0); const count = (st) => all.filter((i) => i.status === st).length;
    mount(host, html`${header('Facturación', 'Mensualidades de los restaurantes (pasarela de pago simulada)', html`<select data-change="inv-status" aria-label="Estado">${[['', 'Todas'], ['PENDING', 'Pendientes'], ['PAID', 'Pagadas'], ['VOID', 'Anuladas']].map(([v, l]) => html`<option value="${v}" ${status === v ? 'selected' : ''}>${l}</option>`)}</select><button class="btn" data-act="billing-run">Ejecutar ciclo de cobro</button>`)}
    <div class="dash">
      <div class="dash-kpis">
        ${kpiCard({ label: 'Por cobrar', value: money(total('PENDING')), icon: 'receipt', tone: 'amber', hint: `${count('PENDING')} facturas pendientes` })}
        ${kpiCard({ label: 'Cobrado', value: money(total('PAID')), icon: 'wallet', tone: 'green', hint: `${count('PAID')} facturas pagadas` })}
        ${kpiCard({ label: 'Anuladas', value: count('VOID'), icon: 'alert', tone: 'rose', hint: money(total('VOID')) + ' en total' })}
        ${kpiCard({ label: 'Facturas emitidas', value: all.length, icon: 'receipt', tone: 'blue', hint: 'Últimas 200' })}
      </div>
      ${panel('Facturas', inv.length ? html`<div class="scroll-x"><table class="dtable"><thead><tr><th>N.º</th><th>Restaurante</th><th>Concepto</th><th class="num">Monto</th><th>Vence</th><th>Estado</th><th></th></tr></thead><tbody>${inv.map((i) => html`<tr><td class="mono">${i.number}</td><td><a class="cell-who" href="#" data-act="open-tenant" data-id="${i.tenantId}">${avatar(i.tenantName, 30)}${i.tenantName}</a></td><td>${i.concept}</td><td class="num">${money(i.amount)}</td><td>${fmtDate(i.dueAt, false)}</td><td>${sbadge(i.status)}</td>
        <td><div class="row" style="justify-content:flex-end">${i.status === 'PENDING' ? html`<button class="btn sm primary" data-act="inv-pay" data-id="${i.id}">Registrar pago</button><button class="btn sm danger" data-act="inv-void" data-id="${i.id}">Anular</button>` : i.paidAt ? html`<span class="muted small">${fmtDate(i.paidAt, false)} · ${i.method}</span>` : ''}</div></td></tr>`)}</tbody></table></div>` : html`<div class="panel-empty">${icon('receipt', 28)}<span>No hay facturas con ese filtro.</span></div>`, { sub: status ? 'Filtradas por estado' : 'Todas las mensualidades' })}
    </div>`);
  },

  async soporte(host) {
    await refreshTenantNames();
    const r = await api.get(`/api/support/admin/tickets${S.ticketStatus ? `?status=${S.ticketStatus}` : ''}`);
    const c = r.counts; const PRIO = { LOW: ['Baja', 'slate'], NORMAL: ['Normal', 'blue'], HIGH: ['Alta', 'amber'], URGENT: ['Urgente', 'rose'] };
    mount(host, html`${header('Soporte', 'Tickets de los restaurantes')}
    <div class="dash">
      <div class="dash-kpis">
        ${kpiCard({ label: 'Abiertos', value: c.OPEN || 0, icon: 'ticket', tone: 'rose', hint: 'Esperan respuesta del equipo' })}
        ${kpiCard({ label: 'En curso', value: c.IN_PROGRESS || 0, icon: 'clock', tone: 'blue', hint: 'Se están atendiendo' })}
        ${kpiCard({ label: 'Esperando cliente', value: c.WAITING_CUSTOMER || 0, icon: 'mail', tone: 'violet', hint: 'Falta su respuesta' })}
        ${kpiCard({ label: 'Resueltos', value: c.RESOLVED || 0, icon: 'check', tone: 'green', hint: `${c.CLOSED || 0} cerrados` })}
      </div>
      ${panel('Tickets', html`<div class="tabs" role="tablist">${[['', 'Todos'], ['OPEN', 'Abiertos'], ['IN_PROGRESS', 'En curso'], ['WAITING_CUSTOMER', 'Esperando cliente'], ['RESOLVED', 'Resueltos']].map(([v, l]) => html`<button role="tab" aria-selected="${S.ticketStatus === v}" data-act="ticket-tab" data-v="${v}">${l}${v && c[v] ? ` (${c[v]})` : ''}</button>`)}</div>
      ${r.tickets.length ? html`<div class="scroll-x"><table class="dtable"><thead><tr><th>#</th><th>Asunto</th><th>Restaurante</th><th>Prioridad</th><th>Estado</th><th>Actualizado</th></tr></thead><tbody>${r.tickets.map((t) => html`<tr class="click" data-act="open-ticket" data-id="${t.id}"><td class="mono">${t.id}</td><td><b>${t.subject}</b><small class="sub">${t.category} · ${t.createdBy}</small></td><td><span class="cell-who">${avatar(tname(t.tenantId) || t.tenantSlug, 28)}${t.tenantSlug}</span></td><td>${badge(...(PRIO[t.priority] || [t.priority, 'slate']))}</td><td>${sbadge(t.status)}</td><td class="muted small">hace ${ago(t.updatedAt)}</td></tr>`)}</tbody></table></div>` : html`<div class="panel-empty">${icon('check', 28)}<span>Sin tickets en esta vista. 🎉</span></div>`}`)}
    </div>`);
  },

  async monitoreo(host) {
    const paint = async ({ quiet = false } = {}) => {
      const [health, metrics, events] = await Promise.all([api.get('/api/support/admin/health'), api.get('/api/support/admin/metrics'), api.get(`/api/support/admin/events?limit=60${S.evType ? `&type=${encodeURIComponent(S.evType)}` : ''}`)]);
      const up = health.filter((h) => h.status === 'up').length; const lat = health.filter((h) => h.latencyMs != null); const avgLat = lat.length ? Math.round(lat.reduce((n, h) => n + h.latencyMs, 0) / lat.length) : null;
      const activity = Object.entries(metrics.last24h).sort((a, b) => b[1] - a[1]).slice(0, 6);
      const content = html`${header('Monitoreo', 'Salud de los servicios y bitácora de la plataforma · se actualiza cada 15 s', html`<button class="btn" data-act="health-check">Revisar ahora</button>`)}
      <div class="dash">
        <div class="dash-kpis">
          ${kpiCard({ label: 'Servicios en línea', value: `${up}/${health.length}`, icon: 'pulse', tone: up === health.length ? 'green' : 'rose', hint: up === health.length ? 'Todo funciona con normalidad' : 'Hay servicios con problemas' })}
          ${kpiCard({ label: 'Latencia media', value: avgLat == null ? '—' : `${avgLat} ms`, icon: 'clock', tone: 'blue', hint: 'Promedio entre servicios' })}
          ${kpiCard({ label: 'Logins fallidos (24 h)', value: metrics.failedLogins24h, icon: 'shield', tone: 'amber', hint: 'Intentos con clave incorrecta' })}
          ${kpiCard({ label: 'Cuentas bloqueadas (24 h)', value: metrics.lockouts24h, icon: 'alert', tone: 'rose', hint: 'Por demasiados intentos' })}
        </div>
        <div class="svc-grid">${health.map((h) => html`<article class="panel svc"><div class="row between"><b class="svc-name"><span class="dot ${h.status}"></span> ${h.service}</b>${h.status === 'up' ? badge('En línea', 'green') : badge(h.status === 'degraded' ? 'Degradado' : 'Caído', 'rose')}</div>
          <div class="svc-stats"><div><b>${h.latencyMs ?? '—'}</b><span>ms</span></div><div><b>${h.uptimePct ?? '—'}%</b><span>disponible</span></div></div>
          <div class="svc-spark">${sparkline(h.latencyHistory, 260, 36)}</div>${h.detail ? html`<span class="small" style="color:var(--bad)">${h.detail}</span>` : ''}</article>`)}</div>
        <div class="dash-row">
          <div class="c-4">${panel('Actividad en 24 h', progressList(activity.map(([k, n]) => ({ label: EV[k] || k, value: n, rank: true, display: n })), { empty: 'Sin eventos.' }), { sub: 'Eventos más frecuentes' })}</div>
          <div class="c-8">${panel('Bitácora', html`<div class="toolbar"><input data-input="ev-type" placeholder="Filtrar: order, auth, tenant…" value="${S.evType || ''}" style="max-width:260px"></div>
            <div class="scroll-x"><table class="dtable"><thead><tr><th>Cuándo</th><th>Evento</th><th>Restaurante</th><th>Quién</th><th>Detalle</th></tr></thead><tbody>${events.map((e) => html`<tr><td class="muted small">${fmtDate(e.createdAt)}</td><td>${badge(e.type, 'slate')}</td><td>${e.tenantId ? tname(e.tenantId) : '—'}</td><td>${e.actor || '—'}</td><td class="muted small">${Object.entries(e.data).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}</td></tr>`)}</tbody></table></div>`, { sub: 'Últimos 60 eventos' })}</div>
        </div></div>`;
      if (quiet) mountQuietly(host, content); else mount(host, content);
    };
    await refreshTenantNames(); await paint(); S.paint = paint;
    S.timer = setInterval(() => {
      const editing = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
      if (!document.hidden && !editing) quiet(() => paint({ quiet: true })).catch((e) => console.warn(e));
    }, 15000);
  },

  async plataforma(host) {
    const s = await api.get('/api/tenants/admin/settings'); const b = s.brand;
    mount(host, html`${header('Plataforma', 'El diseño y las reglas de AdoboSaas (lo que ven los restaurantes y quienes llegan a tu landing)')}
    <div class="dash"><div class="grid g2" style="align-items:start"><form class="panel" data-submit="settings-save" id="platForm">
      <h3>Marca de la plataforma</h3><label class="f">Nombre<input name="name" value="${b.name}" required maxlength="40" data-input="plat-preview"></label>
      <div class="grid g2"><label class="f">Color principal<input type="color" name="primaryColor" value="${b.primaryColor}" data-input="plat-preview"></label><label class="f">Color de acento<input type="color" name="accentColor" value="${b.accentColor}" data-input="plat-preview"></label></div>
      <label class="f">Titular de la landing<input name="heroTitle" value="${b.heroTitle}" maxlength="90" data-input="plat-preview"></label><label class="f">Subtítulo<textarea name="heroSubtitle" maxlength="200" data-input="plat-preview">${b.heroSubtitle}</textarea></label>
      <div class="grid g2"><label class="f">Correo de soporte<input type="email" name="supportEmail" value="${b.supportEmail}"></label><label class="f">Teléfono<input name="supportPhone" value="${b.supportPhone || ''}"></label></div>
      <h3 style="margin-top:.6rem">Aviso a todos</h3><label class="check"><input type="checkbox" name="annOn" ${s.announcement.enabled ? 'checked' : ''}> Mostrar aviso en la landing</label>
      <div class="grid g2"><label class="f">Texto<input name="annText" value="${s.announcement.text}" maxlength="160"></label><label class="f">Tono<select name="annTone"><option value="info" ${s.announcement.tone === 'info' ? 'selected' : ''}>Informativo</option><option value="warn" ${s.announcement.tone === 'warn' ? 'selected' : ''}>Importante</option></select></label></div>
      <label class="check"><input type="checkbox" name="mtOn" ${s.maintenance.enabled ? 'checked' : ''}> Modo mantenimiento (banner rojo)</label><label class="f">Mensaje de mantenimiento<input name="mtMsg" value="${s.maintenance.message}" maxlength="160"></label>
      <h3 style="margin-top:.6rem">Reglas comerciales</h3><div class="grid g2"><label class="f">Días de prueba<input type="number" name="trialDays" min="0" max="90" value="${s.trialDays}"></label><label class="f">Días de gracia tras vencer<input type="number" name="graceDays" min="0" max="30" value="${s.graceDays}"></label></div>
      <label class="check"><input type="checkbox" name="signupsOpen" ${s.signupsOpen ? 'checked' : ''}> Aceptar altas nuevas de restaurantes</label><button class="btn primary" type="submit">Guardar cambios</button></form>
    <div class="panel" style="position:sticky;top:1rem"><h3 style="margin:0">Vista previa de la landing</h3><div class="preview" id="platPrev" style="--bg:#f3efe7;--ink:#2a1a14;padding:1.2rem;border-radius:12px"><div class="row between" style="margin-bottom:1rem"><b id="pvName" style="font:800 1.1rem var(--font-display)"></b><span class="btn sm primary" aria-hidden="true">Crear mi restaurante</span></div><h2 id="pvTitle" style="margin-bottom:.3em"></h2><p id="pvSub" class="muted"></p><span class="btn primary" style="background:var(--brand);color:var(--on-brand)" aria-hidden="true">Empezar</span> <span class="btn accent" style="background:var(--accent);color:var(--on-accent)" aria-hidden="true">Ver planes</span></div></div></div></div>`);
    HANDLERS['plat-preview']();
  },
};

async function loadTenantTable() {
  const box = $('#tenantTable'); if (!box) return;
  const qs = new URLSearchParams({ ...(S.filter.q ? { q: S.filter.q } : {}), ...(S.filter.status ? { status: S.filter.status } : {}) });
  const rows = await api.get(`/api/tenants/admin/tenants?${qs}`);
  mount(box, rows.length ? html`<table class="dtable"><thead><tr><th>Restaurante</th><th>Plan</th><th>Estado</th><th>Dueño</th><th>Alta</th></tr></thead><tbody>${rows.map((t) => html`<tr class="click" data-act="open-tenant" data-id="${t.id}"><td><span class="cell-who">${avatar(t.name, 38)}<span><b>${t.name}</b><small class="sub mono">/app/${t.slug}</small></span></span></td><td>${badge(t.planName, 'violet')}<small class="sub">${money(t.priceMonthly)}/mes</small></td><td>${sbadge(t.status)}${t.suspendReason ? html`<small class="sub">${t.suspendReason}</small>` : ''}</td><td>${t.ownerName}<small class="sub">${t.ownerEmail}</small></td><td>${fmtDate(t.createdAt, false)}${t.status === 'TRIAL' ? html`<small class="sub">prueba hasta ${fmtDate(t.trialEndsAt, false)}</small>` : ''}</td></tr>`)}</tbody></table>` : html`<div class="panel-empty">${icon('store', 28)}<span>No hay restaurantes con ese filtro.</span></div>`);
}

// ---------- Ficha de restaurante (cajón lateral) ----------
async function tenantDrawerContent(id) {
  const [d, staff, events, plans] = await Promise.all([api.get(`/api/tenants/admin/tenants/${id}`), api.get(`/api/identity/admin/tenants/${id}/staff`), api.get(`/api/support/admin/events?tenantId=${id}&limit=12`), api.get('/api/tenants/admin/plans')]);
  const t = d.tenant; const u = d.usage; const lim = d.plan.limits;
  const meter = (n, max, label) => html`<div><div class="row between small"><span>${label}</span><b>${n}${max == null ? '' : ` / ${max}`}</b></div><div class="meter ${max != null && n >= max ? 'full' : ''}"><i style="width:${max ? Math.min(100, (n / max) * 100) : 8}%"></i></div></div>`;
  return html`<div class="row between"><div><h2 style="margin:0">${t.name}</h2><span class="mono muted small">/app/${t.slug} · ${t.ownerEmail}</span></div><button class="btn sm" data-act="close-drawer" aria-label="Cerrar">✕</button></div>
  <div class="row wrap" style="margin:.8rem 0">${pill(t.status)}<span class="pill">${d.plan.name} · ${money(d.plan.priceMonthly)}/mes</span>${t.status === 'TRIAL' ? html`<span class="pill info">Prueba hasta ${fmtDate(t.trialEndsAt, false)}</span>` : ''}${d.subscription ? html`<span class="pill">Periodo hasta ${fmtDate(d.subscription.periodEnd, false)}</span>` : ''}</div>
  <div class="row wrap" style="margin-bottom:1rem"><button class="btn primary" data-act="t-imp" data-id="${t.id}" data-slug="${t.slug}">Entrar como soporte</button>
    ${t.status === 'SUSPENDED' ? html`<button class="btn" data-act="t-status" data-id="${t.id}" data-s="ACTIVE">Reactivar</button>` : ['TRIAL', 'ACTIVE'].includes(t.status) ? html`<button class="btn danger" data-act="t-status" data-id="${t.id}" data-s="SUSPENDED">Suspender</button>` : ''}
    ${t.status !== 'CANCELLED' ? html`<button class="btn danger" data-act="t-status" data-id="${t.id}" data-s="CANCELLED">Cancelar cuenta</button>` : ''}<button class="btn" data-act="t-trial" data-id="${t.id}">+7 días de prueba</button></div>
  <div class="grid g2"><div class="card flat col"><h3>Uso del plan</h3>${meter(u.tables, lim.maxTables, 'Mesas')}${meter(u.staffActive, lim.maxStaff, 'Personal activo')}${meter(u.dishes, lim.maxDishes, 'Platillos')}<span class="muted small">${u.orders30d} pedidos en 30 días</span></div>
  <form class="card flat col" data-submit="t-plan" data-id="${t.id}"><h3>Cambiar de plan</h3><select name="planCode">${plans.map((p) => html`<option value="${p.code}" ${p.code === d.plan.code ? 'selected' : ''}>${p.name} · ${money(p.priceMonthly)}</option>`)}</select><label class="check"><input type="checkbox" name="force"> Forzar aunque exceda límites</label><button class="btn" type="submit">Aplicar plan</button></form></div>
  <form class="card flat col" data-submit="t-brand" data-id="${t.id}" style="margin-top:1rem"><h3>Marca (edición de soporte)</h3><div class="grid g2"><label class="f">Nombre visible<input name="displayName" value="${d.branding.displayName}" required></label><label class="f">Estilo<select name="themePreset">${Object.entries(PRESETS).map(([k, p]) => html`<option value="${k}" ${d.branding.themePreset === k ? 'selected' : ''}>${p.label}</option>`)}</select></label>
  <label class="f">Color principal<input type="color" name="primaryColor" value="${d.branding.primaryColor}"></label><label class="f">Color de acento<input type="color" name="accentColor" value="${d.branding.accentColor}"></label></div><button class="btn" type="submit">Guardar marca</button></form>
  <form class="card flat col" data-submit="t-notes" data-id="${t.id}" style="margin-top:1rem"><h3>Notas internas</h3><textarea name="notes" maxlength="1000" placeholder="Solo las ve el equipo de AdoboSaas">${t.notes || ''}</textarea><button class="btn" type="submit">Guardar notas</button></form>
  <div class="card flat" style="margin-top:1rem"><h3>Personal (${staff.length})</h3><table class="tbl"><tbody>${staff.map((s) => html`<tr><td><b>${s.name}</b>${s.isOwner ? ' 👑' : ''}<div class="muted small">${s.email}</div></td><td>${ROLE_LABELS[s.role]}</td><td>${s.active ? '' : html`<span class="pill">Inactivo</span>`}</td><td style="text-align:right"><button class="btn sm" data-act="t-reset" data-uid="${s.id}" data-name="${s.name}">Restablecer clave</button></td></tr>`)}</tbody></table></div>
  <div class="card flat" style="margin-top:1rem"><h3>Facturas</h3>${d.invoices.length ? html`<table class="tbl"><tbody>${d.invoices.slice(0, 6).map((i) => html`<tr><td class="mono">${i.number}</td><td>${money(i.amount)}</td><td>${pill(i.status)}</td><td style="text-align:right">${i.status === 'PENDING' ? html`<button class="btn sm primary" data-act="inv-pay" data-id="${i.id}" data-tenant="${t.id}">Registrar pago</button>` : ''}</td></tr>`)}</tbody></table>` : html`<p class="muted">Aún sin facturas (está en prueba).</p>`}</div>
  <div class="card flat" style="margin-top:1rem"><h3>Actividad reciente</h3>${events.length ? html`<table class="tbl"><tbody>${events.map((e) => html`<tr><td class="muted small">${fmtDate(e.createdAt)}</td><td class="mono small">${e.type}</td><td class="small">${e.actor || ''}</td></tr>`)}</tbody></table>` : html`<p class="muted">Sin actividad.</p>`}</div>`;
}
async function openTenant(id) {
  const ov = openModal(html`<p class="muted">Cargando…</p>`, { drawer: true, wide: true, onClose: () => { S.drawer = null; } });
  S.drawer = { ov, id }; ov.update(await tenantDrawerContent(id));
}
async function refreshDrawer() { if (S.drawer) S.drawer.ov.update(await tenantDrawerContent(S.drawer.id)); if (S.view === 'restaurantes') loadTenantTable(); }

async function ticketDrawer(id) {
  const ov = openModal(html`<p class="muted">Cargando…</p>`, { drawer: true });
  const paint = async () => {
    const t = await api.get(`/api/support/admin/tickets/${id}`);
    ov.update(html`<div class="row between"><div><h2 style="margin:0">#${t.id} · ${t.subject}</h2><span class="muted small">${tname(t.tenantId)} · ${t.category} · abierto por ${t.createdBy}</span></div><button class="btn sm" data-act="close-drawer">✕</button></div>
      <div class="row wrap" style="margin:.8rem 0"><select data-change="tk-status" data-id="${t.id}" aria-label="Estado">${['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED'].map((s) => html`<option value="${s}" ${t.status === s ? 'selected' : ''}>${{ OPEN: 'Abierto', IN_PROGRESS: 'En curso', WAITING_CUSTOMER: 'Esperando cliente', RESOLVED: 'Resuelto', CLOSED: 'Cerrado' }[s]}</option>`)}</select>
        <select data-change="tk-prio" data-id="${t.id}" aria-label="Prioridad">${['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((s) => html`<option ${t.priority === s ? 'selected' : ''}>${s}</option>`)}</select><button class="btn sm" data-act="open-tenant" data-id="${t.tenantId}">Ver restaurante</button></div>
      <div class="tl">${t.messages.map((m) => html`<div class="msg ${m.internal ? 'int' : m.authorRole === 'SUPERADMIN' ? 'me' : ''}"><div class="row between small muted"><b>${m.authorName}${m.internal ? ' · nota interna' : ''}</b><span>${fmtDate(m.createdAt)}</span></div><div style="white-space:pre-wrap">${m.body}</div></div>`)}</div>
      <form class="col" data-submit="tk-reply" data-id="${t.id}" style="margin-top:1rem"><textarea name="body" required placeholder="Escribe tu respuesta…" maxlength="4000"></textarea><div class="row between"><label class="check"><input type="checkbox" name="internal"> Nota interna (el cliente no la ve)</label><button class="btn primary" type="submit">Enviar</button></div></form>`);
  };
  S.tkPaint = paint; await paint();
}


// ---------- Avisos (campana) ----------
async function adminNotifications() {
  const soft = (p) => p.catch(() => null);
  const [stats, invoices, tickets, health, metrics, signups] = await Promise.all([
    soft(api.get('/api/tenants/admin/stats')), soft(api.get('/api/tenants/admin/invoices?status=PENDING')), soft(api.get('/api/support/admin/tickets?status=OPEN')),
    soft(api.get('/api/support/admin/health')), soft(api.get('/api/support/admin/metrics')), soft(api.get('/api/support/admin/events?type=tenant.registered&limit=8')),
  ]);
  const out = []; const now = Date.now();
  for (const h of health || []) if (h.status !== 'up') out.push({ id: `svc-${h.service}-${h.status}`, tone: 'rose', icon: 'pulse', title: `Servicio ${h.service} ${h.status === 'degraded' ? 'degradado' : 'caído'}`, text: h.detail || 'Revisa el monitoreo para ver el detalle.', action: { view: 'monitoreo' } });
  const pending = invoices || []; const overdue = pending.filter((i) => new Date(i.dueAt) < now);
  for (const i of overdue.slice(0, 5)) out.push({ id: `inv-overdue-${i.id}`, tone: 'rose', icon: 'receipt', title: `Factura vencida · ${i.tenantName}`, text: `${i.number} · ${money(i.amount)} venció el ${fmtDate(i.dueAt, false)}`, action: { view: 'facturacion' } });
  const shown = overdue.slice(0, 5); const rest = pending.filter((i) => !shown.includes(i)); const restSum = rest.reduce((n, i) => n + i.amount, 0);
  if (rest.length) out.push({ id: `inv-pending-${rest.length}-${Math.round(restSum)}`, tone: 'amber', icon: 'wallet', title: `${rest.length} ${rest.length === 1 ? 'factura' : 'facturas'} por cobrar`, text: `Suman ${money(restSum)} pendientes de pago.`, action: { view: 'facturacion' } });
  for (const x of stats?.trialEndingSoon || []) out.push({ id: `trial-${x.id}-${x.trialEndsAt}`, tone: 'amber', icon: 'clock', title: `Prueba por vencer · ${x.name}`, text: `Termina el ${fmtDate(x.trialEndsAt, false)}. Es buen momento para contactarlos.`, action: { tenantId: x.id } });
  if (stats?.totals?.suspended) out.push({ id: `susp-${stats.totals.suspended}`, tone: 'amber', icon: 'alert', title: `${stats.totals.suspended} ${stats.totals.suspended === 1 ? 'restaurante suspendido' : 'restaurantes suspendidos'}`, text: 'Revisa si necesitan reactivarse o seguimiento de pago.', action: { view: 'restaurantes' } });
  for (const t of (tickets?.tickets || []).slice(0, 5)) out.push({ id: `tk-${t.id}-${t.updatedAt}`, tone: t.priority === 'HIGH' || t.priority === 'URGENT' ? 'rose' : 'blue', icon: 'ticket', title: `Ticket #${t.id}: ${t.subject}`, text: `${t.tenantSlug} · ${t.createdBy} espera respuesta`, at: t.updatedAt, action: { ticketId: t.id } });
  if (metrics?.lockouts24h) out.push({ id: `lock-${metrics.lockouts24h}`, tone: 'amber', icon: 'shield', title: `${metrics.lockouts24h} ${metrics.lockouts24h === 1 ? 'cuenta bloqueada' : 'cuentas bloqueadas'} en 24 h`, text: 'Por intentos fallidos de inicio de sesión.', action: { view: 'monitoreo' } });
  if ((metrics?.failedLogins24h || 0) >= 10) out.push({ id: `fails-${metrics.failedLogins24h}`, tone: 'rose', icon: 'shield', title: `${metrics.failedLogins24h} inicios de sesión fallidos (24 h)`, text: 'Volumen inusual: revisa la bitácora de seguridad.', action: { view: 'monitoreo' } });
  for (const e of signups || []) if (now - new Date(e.createdAt) < 2 * 86400000) out.push({ id: `reg-${e.id}`, tone: 'green', icon: 'store', title: 'Nuevo restaurante registrado', text: `/${e.data?.slug || '—'} · plan ${e.data?.plan || '—'}`, at: e.createdAt, action: { view: 'restaurantes' } });
  return out;
}
function adminNotifAction(a) {
  if (a.tenantId) return openTenant(a.tenantId);
  if (a.ticketId) { go('soporte'); return ticketDrawer(a.ticketId); }
  if (a.view) return go(a.view);
}

// ---------- Acciones ----------
const HANDLERS = {
  login: async (_f, _e, fd) => { try { const r = await api.post('/api/identity/login', { email: fd.email, password: fd.password }); if (r.user.role !== 'SUPERADMIN') throw new Error('Esta cuenta no es de superadmin.'); localStorage.setItem(KEY, r.token); boot(); } catch (e) { loginScreen(e.message); } },
  logout, nav: (el) => go(el.dataset.v), 'close-drawer': () => $('.overlay')?.close?.(),
  pwd: async () => { const v = await ask('Cambiar mi contraseña', [{ name: 'current', label: 'Actual', type: 'password', required: true }, { name: 'next', label: 'Nueva (8+ caracteres, letras y números)', type: 'password', required: true }]); if (!v) return; const r = await api.post('/api/identity/change-password', v); localStorage.setItem(KEY, r.token); toast('Contraseña actualizada', 'good'); },
  'filter-q': debounce((el) => { S.filter.q = el.value; loadTenantTable(); }),
  'filter-status': (el) => { S.filter.status = el.value; loadTenantTable(); },
  'open-tenant': (el) => { $('.overlay')?.close?.(); return openTenant(Number(el.dataset.id)); },
  't-status': async (el) => {
    const s = el.dataset.s; const id = Number(el.dataset.id); let reason;
    if (s !== 'ACTIVE') { const v = await ask(s === 'SUSPENDED' ? 'Suspender restaurante' : 'Cancelar cuenta', [{ name: 'reason', label: 'Motivo', required: true, max: 120 }], { intro: 'El equipo del restaurante perderá el acceso de inmediato.', submit: 'Confirmar', danger: true }); if (!v) return; reason = v.reason; }
    await api.patch(`/api/tenants/admin/tenants/${id}`, { status: s, reason }); toast('Estado actualizado', 'good'); refreshDrawer();
  },
  't-trial': async (el) => { await api.patch(`/api/tenants/admin/tenants/${el.dataset.id}`, { extendTrialDays: 7 }); toast('Prueba extendida 7 días', 'good'); refreshDrawer(); },
  't-plan': async (f, _e, fd) => { await api.post(`/api/tenants/admin/tenants/${f.dataset.id}/plan`, { planCode: fd.planCode, force: fd.force }); toast('Plan actualizado', 'good'); refreshDrawer(); },
  't-brand': async (f, _e, fd) => { await api.put(`/api/tenants/admin/tenants/${f.dataset.id}/branding`, fd); toast('Marca actualizada', 'good'); refreshDrawer(); },
  't-notes': async (f, _e, fd) => { await api.patch(`/api/tenants/admin/tenants/${f.dataset.id}`, { notes: fd.notes }); toast('Notas guardadas', 'good'); },
  't-imp': async (el) => {
    const v = await ask('Entrar como soporte', [{ name: 'reason', label: 'Motivo (queda registrado en la bitácora)', required: true, max: 200, value: 'Atención de ticket de soporte' }], { intro: 'Entrarás con rol de Administración por 30 minutos.' }); if (!v) return;
    const r = await api.post('/api/identity/admin/impersonate', { tenantId: Number(el.dataset.id), reason: v.reason });
    window.open(`/app/${el.dataset.slug}#support=${r.token}`, '_blank', 'noopener');
  },
  't-reset': async (el) => { const v = await confirmAsk(`Restablecer clave de ${el.dataset.name}`, 'Se generará una contraseña temporal que deberá cambiar al entrar.', 'Generar', false); if (!v) return; const r = await api.post(`/api/identity/admin/users/${el.dataset.uid}/reset-password`); await ask('Contraseña temporal', [{ name: 'p', label: 'Entrégala por un canal seguro (se muestra solo ahora)', value: r.temporaryPassword }], { submit: 'Listo' }); },
  'plan-new': async () => {
    const v = await ask('Nuevo plan', [{ name: 'code', label: 'Código (ej. GOLD)', required: true }, { name: 'name', label: 'Nombre', required: true }, { name: 'price', label: 'Precio mensual (S/)', type: 'number', step: '0.01', min: 0, required: true }], { submit: 'Crear' }); if (!v) return;
    await api.post('/api/tenants/admin/plans', { code: v.code, name: v.name, priceMonthly: Number(v.price), features: ['pos', 'kitchen', 'cashier', 'branding_basic'], limits: { maxTables: 10, maxStaff: 5, maxDishes: 50 }, active: false, sortOrder: 9 }); toast('Plan creado (oculto hasta que lo publiques)', 'good'); go('planes');
  },
  'plan-save': async (f, _e, fd) => {
    const lim = (v) => (v === '' || v == null ? null : Number(v)); const features = new FormData(f).getAll('features');
    await api.put(`/api/tenants/admin/plans/${f.dataset.id}`, { name: fd.name, description: fd.description, priceMonthly: Number(fd.price), limits: { maxTables: lim(fd.maxTables), maxStaff: lim(fd.maxStaff), maxDishes: lim(fd.maxDishes) }, features, active: fd.active, highlight: fd.highlight }); toast('Plan guardado', 'good');
  },
  'inv-status': (el) => { S.invStatus = el.value; go('facturacion'); },
  'inv-pay': async (el) => { const v = await ask('Registrar pago', [{ name: 'method', label: 'Método', type: 'select', options: ['TRANSFERENCIA', 'YAPE', 'PLIN', 'EFECTIVO', 'TARJETA'] }, { name: 'reference', label: 'Referencia / código de operación', required: true }]); if (!v) return; await api.post(`/api/tenants/admin/invoices/${el.dataset.id}/pay`, v); toast('Pago registrado: el restaurante quedó activo', 'good'); S.drawer ? refreshDrawer() : go(S.view); },
  'inv-void': async (el) => { if (!(await confirmAsk('Anular factura', 'La factura dejará de contar como pendiente.', 'Anular'))) return; await api.post(`/api/tenants/admin/invoices/${el.dataset.id}/void`); go('facturacion'); },
  'billing-run': async () => { const r = await api.post('/api/tenants/admin/billing/run', {}); toast(`Ciclo ejecutado: ${r.invoicesCreated} facturas nuevas, ${r.suspended} suspensiones`, 'good'); go('facturacion'); },
  'ticket-tab': (el) => { S.ticketStatus = el.dataset.v; go('soporte'); },
  'open-ticket': (el) => ticketDrawer(Number(el.dataset.id)),
  'tk-reply': async (f, _e, fd) => { await api.post(`/api/support/admin/tickets/${f.dataset.id}/messages`, { body: fd.body, internal: fd.internal }); await S.tkPaint(); },
  'tk-status': async (el) => { await api.patch(`/api/support/admin/tickets/${el.dataset.id}`, { status: el.value }); toast('Estado actualizado', 'good'); },
  'tk-prio': async (el) => { await api.patch(`/api/support/admin/tickets/${el.dataset.id}`, { priority: el.value }); toast('Prioridad actualizada', 'good'); },
  'health-check': async () => { await api.post('/api/support/admin/health/check'); await S.paint?.(); toast('Servicios revisados', 'good'); },
  'ev-type': debounce(async (el) => { S.evType = el.value; await S.paint?.(); $('[data-input=ev-type]')?.focus(); }),
  'plat-preview': () => { const f = $('#platForm'); if (!f) return; const p = $('#platPrev'); const g = (n) => f.elements[n].value; p.style.setProperty('--brand', g('primaryColor')); p.style.setProperty('--accent', g('accentColor')); p.style.setProperty('--on-brand', onC(g('primaryColor'))); p.style.setProperty('--on-accent', onC(g('accentColor'))); $('#pvName').textContent = g('name'); $('#pvTitle').textContent = g('heroTitle'); $('#pvSub').textContent = g('heroSubtitle'); },
  'settings-save': async (_f, _e, fd) => {
    await api.put('/api/tenants/admin/settings', { brand: { name: fd.name, primaryColor: fd.primaryColor, accentColor: fd.accentColor, heroTitle: fd.heroTitle, heroSubtitle: fd.heroSubtitle, supportEmail: fd.supportEmail, supportPhone: fd.supportPhone }, announcement: { enabled: fd.annOn, text: fd.annText, tone: fd.annTone }, maintenance: { enabled: fd.mtOn, message: fd.mtMsg }, trialDays: Number(fd.trialDays), graceDays: Number(fd.graceDays), signupsOpen: fd.signupsOpen });
    toast('Plataforma actualizada. La landing ya muestra los cambios.', 'good');
  },
};
import { onColor as onC } from '/shared/lib.js';
bindActions(HANDLERS);
addEventListener('hashchange', () => { if (S.user && location.hash.slice(1) !== S.view) go(location.hash.slice(1)); });
boot();
