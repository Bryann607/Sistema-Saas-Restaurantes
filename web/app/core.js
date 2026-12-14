import { html, raw, $, $$, mount, mountQuietly, esc, createApi, bindActions, toast, money, applyTheme, ask, ROLE_LABELS, initial, onColor } from '/shared/lib.js';
import { net, quiet } from '/shared/lib.js';
import '/shared/feedback.js';
import { themeToggle } from '/shared/theme.js';
import { icon } from '/shared/charts.js';
import { topbar, setTopbarTitle, startNotifications, stopNotifications } from '/shared/notifications.js';

export const slug = location.pathname.split('/')[2] || '';
const support = location.hash.startsWith('#support=');
if (support) { sessionStorage.setItem(`adobo_support_${slug}`, location.hash.slice(9)); history.replaceState(null, '', location.pathname); }
const hasSupport = !!sessionStorage.getItem(`adobo_support_${slug}`);
export const KEY = hasSupport ? `adobo_support_${slug}` : `adobo_app_${slug}`;
const storage = hasSupport ? sessionStorage : localStorage;

export const S = { user: null, tenant: null, brand: null, ent: null, myTenant: null, view: null, timer: null, cart: null, support: hasSupport, refreshing: false, kdsSource: null, kdsSeen: new Set() };
export const api = createApi(KEY, { storage, onAuthFail: () => logout() });
export const HOOKS = {}; // lo rellena notify.js (avisos de la campana)
export const VIEWS = {}; export const HANDLERS = {}; export const LIVE = new Set();
export const register = (views, handlers, live = []) => { Object.assign(VIEWS, views); Object.assign(HANDLERS, handlers); live.forEach((v) => LIVE.add(v)); };
export const $$$ = (n) => money(n, S.brand?.currencySymbol || 'S/');
export const can = (...roles) => roles.includes(S.user?.role);
export const hasFeature = (f) => !!S.ent?.features?.includes(f);
export const header = (title, sub = '', right = html``) => html`<header><div><h2>${title}</h2>${sub ? html`<p class="muted" style="margin:0">${sub}</p>` : ''}</div><div class="row wrap">${right}</div></header>`;
export const lockBadge = (feature, plan = 'Pro') => (hasFeature(feature) ? html`` : html`<span class="pill warn">Plan ${plan}</span>`);

const NAV = [
  ['dashboard', '◧', 'Resumen', ['ADMINISTRADOR', 'GERENTE']], ['salon', '▦', 'Salón', ['ADMINISTRADOR', 'GERENTE', 'MESERO']], ['pedidos', '☰', 'Pedidos', ['ADMINISTRADOR', 'GERENTE', 'MESERO', 'CAJERO']],
  ['cocina', '♨', 'Cocina', ['ADMINISTRADOR', 'GERENTE', 'COCINERO', 'JEFE_COCINA']], ['caja', '▤', 'Caja', ['ADMINISTRADOR', 'GERENTE', 'CAJERO']], ['catalogo', '✎', 'Carta y mesas', ['ADMINISTRADOR']],
  ['personal', '☺', 'Personal', ['ADMINISTRADOR', 'GERENTE']], ['reportes', '▥', 'Reportes', ['ADMINISTRADOR', 'GERENTE']], ['marca', '✦', 'Marca', ['ADMINISTRADOR']], ['plan', '❖', 'Mi plan', ['ADMINISTRADOR']], ['soporte', '?', 'Soporte', ['ADMINISTRADOR', 'GERENTE']],
];
const HOME = { ADMINISTRADOR: 'dashboard', GERENTE: 'dashboard', MESERO: 'salon', COCINERO: 'cocina', JEFE_COCINA: 'cocina', CAJERO: 'caja' };
const app = $('#app');
const LOGIN_COVER = 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=1400&q=85';

export function logout() { stopNotifications(); storage.removeItem(KEY); clearInterval(S.timer); S.kdsSource?.close(); S.kdsSource = null; S.user = null; loginScreen(); }
export const applyBrand = (b) => { S.brand = b; applyTheme(b); document.title = `${b.displayName} · Sistema`; };
const markOf = (b, cls = 'logo-mark') => (b.logoUrl ? html`<img class="${cls === 'logo-mark' ? '' : cls}" src="${b.logoUrl}" alt="" ${cls === 'logo-mark' ? 'style="width:40px;height:40px;border-radius:10px;object-fit:cover"' : ''}>` : html`<span class="${cls}">${initial(b.displayName)}</span>`);

// ---------- Acceso (login) ----------
const field = (label, iconName, input, extra = '') => html`<label class="af"><span>${label}</span><div class="af-field">${icon(iconName, 18)}${input}${extra}</div></label>`;
const eyeButton = () => html`<button type="button" class="af-eye" data-act="pw-toggle" aria-label="Mostrar u ocultar la contraseña"><span class="on">${icon('eye', 19)}</span><span class="off">${icon('eyeoff', 19)}</span></button>`;
const authFrame = (inner, { single = false, still = false } = {}) => html`<div class="auth"><div class="auth-bg" aria-hidden="true"><i></i><i></i></div><div class="auth-card ${single ? 'single' : ''} ${still ? 'still' : ''}">${inner}</div></div>`;
const authPanel = (inner) => html`<section class="auth-panel"><div class="auth-top">${themeToggle()}</div>${inner}<p class="auth-foot">Sistema para restaurantes · <a href="/">AdoboSaas</a></p></section>`;

function loginScreen(error = '') {
  const b = S.brand;
  const cover = (b.coverUrl || LOGIN_COVER).replace(/['"()\\]/g, (c) => encodeURIComponent(c));
  mount(app, authFrame(html`
    <section class="auth-hero" style="--cover:url('${cover}')">
      <div class="auth-hero-top">${markOf(b, 'lg')}<span class="auth-name">${b.displayName}</span></div>
      <div class="auth-hero-body"><span class="auth-eyebrow">Tu restaurante, en armonía</span><h1>${b.displayName}</h1>
        <p class="auth-tag">${b.tagline || 'Una experiencia deliciosa empieza con un gran equipo.'}</p>${b.welcomeMessage ? html`<p class="auth-welcome">${b.welcomeMessage}</p>` : ''}
        <ul class="auth-chips"><li>${icon('table', 15)} Salón y mesas</li><li>${icon('flame', 15)} Cocina en vivo</li><li>${icon('cash', 15)} Caja y cobros</li></ul></div>
    </section>
    ${authPanel(html`<form class="auth-form" data-submit="login" autocomplete="off">
      <span class="auth-kicker">Acceso al restaurante</span><h2>Bienvenido de vuelta</h2><p class="auth-help">Ingresa tus datos para continuar en <b>${b.displayName}</b>.</p>
      ${error ? html`<div class="auth-alert" role="alert">${icon('alert', 18)}<span>${error}</span></div>` : ''}
      ${field('Correo', 'mail', html`<input type="email" name="email" placeholder="tu@restaurante.pe" required autocomplete="username" autocapitalize="none" spellcheck="false">`)}
      ${field('Contraseña', 'lock', html`<input type="password" name="password" placeholder="Tu contraseña" required autocomplete="current-password">`, eyeButton())}
      <button class="auth-btn" type="submit"><span>Entrar</span>${icon('arrow', 18)}</button></form>`)}`, { still: !!error }));
}
function forcePasswordScreen() {
  mount(app, authFrame(authPanel(html`<form class="auth-form" data-submit="force-pwd" autocomplete="off">
    <span class="auth-kicker">Seguridad de la cuenta</span><h2>Crea tu contraseña</h2><p class="auth-help">Por seguridad, debes cambiar la contraseña temporal antes de continuar.</p>
    ${field('Contraseña actual', 'lock', html`<input type="password" name="current" required autocomplete="current-password">`, eyeButton())}
    <label class="af"><span>Nueva contraseña</span><div class="af-field">${icon('lock', 18)}<input type="password" name="next" required minlength="8" autocomplete="new-password">${eyeButton()}</div><span class="hint">8+ caracteres, con letras y números.</span></label>
    <button class="auth-btn" type="submit"><span>Guardar y entrar</span>${icon('arrow', 18)}</button></form>`), { single: true }));
}
function noticeScreen(iconName, title, text, action) {
  mount(app, authFrame(authPanel(html`<div class="auth-form auth-notice"><span class="badge-ico">${icon(iconName, 30)}</span><h2>${title}</h2><p>${text}</p>${action}</div>`), { single: true }));
}

export async function boot() {
  try { S.tenant = await api.get(`/api/tenants/public/tenants/${slug}`); }
  catch (error) {
    if (error.status !== 404) {
      return noticeScreen('alert', 'No se pudo cargar el restaurante', error.message || 'El servidor no respondió. Inténtalo de nuevo.', html`<a class="auth-btn" href="${location.pathname}">Intentar de nuevo</a>`);
    }
    return noticeScreen('store', 'No encontramos ese restaurante', html`Revisa la dirección: <b class="mono">/app/${slug}</b>`, html`<a class="auth-btn" href="/">Ir a AdoboSaas</a>`);
  }
  applyBrand(S.tenant.branding);
  if (!storage.getItem(KEY)) return loginScreen();
  try {
    S.user = await api.get('/api/identity/me');
    if (S.user.tenantId !== S.tenant.id) throw new Error('otro restaurante');
  } catch { storage.removeItem(KEY); return loginScreen(); }
  try { const me = await api.get('/api/identity/me'); if (me.mustChangePassword) return forcePasswordScreen(); } catch {}
  if (can('ADMINISTRADOR', 'GERENTE')) { try { S.myTenant = await api.get('/api/tenants/my/tenant'); S.ent = S.myTenant.entitlements; } catch (e) { if (e.status === 403) return loginScreen(e.message); } }
  shell();
  go(location.hash.slice(1) || HOME[S.user.role]);
}
function shell() {
  const b = S.brand; const nav = NAV.filter((n) => n[3].includes(S.user.role)); const banner = bannerOf();
  mount(app, html`${banner}<div class="shell"><aside class="side"><div class="logo">${markOf(b)}<div><b>${b.displayName}</b><small>${S.support ? 'Sesión de soporte' : ROLE_LABELS[S.user.role]}</small></div></div>
    <nav class="nav" aria-label="Secciones">${nav.map(([k, i, l]) => html`<button data-act="nav" data-v="${k}"><span class="ico" aria-hidden="true">${i}</span>${l}</button>`)}</nav>
    <div class="who"><b>${S.user.name}</b><span>${ROLE_LABELS[S.user.role]}</span><div class="who-actions"><button class="btn sm" data-act="pwd">Contraseña</button><button class="btn sm" data-act="logout">Salir</button></div></div></aside><div class="shell-col">${topbar({ crumb: b.displayName, title: 'Resumen', user: S.user.name, sub: S.support ? 'Sesión de soporte' : ROLE_LABELS[S.user.role] })}<main class="main" id="view" tabindex="-1"></main></div></div>`);
  startNotifications({ scope: `app_${slug}_${S.user.id ?? S.user.sub ?? 'u'}`, fetcher: () => (HOOKS.fetch ? HOOKS.fetch() : []), onAction: (a) => a.view && go(a.view) });
  clearInterval(S.timer);
  S.timer = setInterval(() => {
    const editing = document.activeElement?.matches('input, textarea, select, [contenteditable="true"]');
    if (LIVE.has(S.view) && !$('.overlay') && !document.hidden && !editing) go(S.view, { silent: true });
  }, 5000);
}
function bannerOf() {
  if (S.support) return html`<div class="banner bad">Estás en una sesión de soporte de AdoboSaas (30 min). Tus acciones quedan registradas.</div>`;
  const t = S.myTenant?.tenant; if (!t) return html``;
  if (t.status === 'TRIAL') { const d = Math.max(0, Math.ceil((new Date(t.trialEndsAt) - Date.now()) / 86400000)); return html`<div class="banner ${d <= 3 ? 'warn' : ''}">Prueba gratuita: te quedan ${d} día(s). <a href="#plan" data-act="nav" data-v="plan" style="color:inherit;font-weight:800">Activar mi plan</a></div>`; }
  return html``;
}
export async function go(view, { silent = false } = {}) {
  if (silent && S.refreshing) return;
  if (silent) S.refreshing = true;
  const allowed = NAV.filter((n) => n[3].includes(S.user.role)).map((n) => n[0]);
  if (!allowed.includes(view)) view = HOME[S.user.role];
  if (view !== 'cocina' && S.kdsSource) { S.kdsSource.close(); S.kdsSource = null; }
  const changed = S.view !== view; S.view = view; if (changed) location.hash = view;
  $$('.nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.v === view ? 'page' : 'false'));
  setTopbarTitle(NAV.find((n) => n[0] === view)?.[2] || 'Resumen');
  const host = $('#view');
  const renderHost = silent ? document.createElement('div') : host;
  if (!silent) mount(host, html`<p class="muted">Cargando…</p>`);
  try {
    if (silent) await quiet(() => VIEWS[view](renderHost, { silent })); else { net.hint = `Cargando ${(NAV.find((n) => n[0] === view)?.[2] || 'la sección').toLowerCase()}…`; try { await VIEWS[view](renderHost, { silent }); } finally { net.hint = ''; } }
    if (silent && S.view === view) mountQuietly(host, raw(renderHost.innerHTML));
  } catch (e) {
    if (!silent) mount(host, html`<div class="empty">${e.status === 403 ? e.message : `No se pudo cargar: ${e.message}`}</div>`);
    else console.warn(e);
  } finally {
    if (silent) S.refreshing = false;
  }
  if (changed && !silent) host.focus({ preventScroll: true });
}

Object.assign(HANDLERS, {
  login: async (_f, _e, fd) => {
    try { const r = await api.post('/api/identity/login', { slug, email: fd.email, password: fd.password }); storage.setItem(KEY, r.token); boot(); } catch (e) { loginScreen(e.message); }
  },
  'force-pwd': async (_f, _e, fd) => { const r = await api.post('/api/identity/change-password', { current: fd.current, next: fd.next }); storage.setItem(KEY, r.token); toast('Contraseña creada', 'good'); boot(); },
  logout, nav: (el) => go(el.dataset.v),
  'pw-toggle': (el) => { const f = el.closest('.af-field'); const i = f?.querySelector('input'); if (!i) return; const show = i.type === 'password'; i.type = show ? 'text' : 'password'; f.classList.toggle('show', show); },
  pwd: async () => { const v = await ask('Cambiar mi contraseña', [{ name: 'current', label: 'Actual', type: 'password', required: true }, { name: 'next', label: 'Nueva (8+ caracteres, letras y números)', type: 'password', required: true }]); if (!v) return; const r = await api.post('/api/identity/change-password', v); storage.setItem(KEY, r.token); toast('Contraseña actualizada', 'good'); },
  'close-modal': () => $('.overlay')?.close?.(),
});
bindActions(HANDLERS);
addEventListener('hashchange', () => { if (S.user && location.hash.slice(1) && location.hash.slice(1) !== S.view) go(location.hash.slice(1)); });
