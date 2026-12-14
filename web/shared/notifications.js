// Encabezado general (migas, tema, campana de avisos y usuario) y centro de notificaciones.
// Cada panel (superadmin / restaurante) aporta su propia función `fetcher` que devuelve los avisos vigentes:
//   { id, tone: 'rose'|'amber'|'blue'|'green'|'violet', icon, title, text, at?, action? }
// El `id` debe cambiar cuando cambia la situación (p. ej. incluir el conteo) para que vuelva a contar como nuevo.
// "Leído" se guarda por navegador y por usuario (localStorage).
import { html, mount, ago, quiet } from '/shared/lib.js';
import { icon, TONES, avatar } from '/shared/charts.js';
import { themeToggle } from '/shared/theme.js';

const N = { items: [], seen: new Set(), scope: '', fetcher: null, onAction: null, timer: null, open: false, loaded: false, failed: false };
const key = () => `adobo_notif_${N.scope}`;
const loadSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(key()) || '[]')); } catch { return new Set(); } };
const saveSeen = () => { try { localStorage.setItem(key(), JSON.stringify([...N.seen].slice(-300))); } catch { /* modo privado */ } };
const unseen = () => N.items.filter((i) => !N.seen.has(i.id));
const WEIGHT = { rose: 0, amber: 1, violet: 2, blue: 3, green: 4 };

function listMarkup() {
  if (!N.loaded) return html`<div class="notif-empty"><span>Cargando avisos…</span></div>`;
  if (N.failed && !N.items.length) return html`<div class="notif-empty">${icon('alert', 26)}<b>No se pudieron cargar</b><span>Reintentaremos en unos segundos.</span></div>`;
  if (!N.items.length) return html`<div class="notif-empty">${icon('check', 26)}<b>Todo en orden</b><span>No tienes avisos pendientes.</span></div>`;
  return html`<ul>${N.items.map((i) => { const fresh = !N.seen.has(i.id); return html`<li><button type="button" class="notif-item ${fresh ? 'unread' : ''}" data-notif-id="${i.id}" style="--tone:${TONES[i.tone] || TONES.blue}">
    <span class="notif-ico">${icon(i.icon || 'alert', 18)}</span><span class="notif-body"><b>${i.title}</b><span>${i.text}</span>${i.at ? html`<small>hace ${ago(i.at)}</small>` : ''}</span>${fresh ? html`<i class="notif-dot" aria-label="Sin leer"></i>` : ''}</button></li>`; })}</ul>`;
}

export function renderNotifications() {
  const root = document.querySelector('[data-notif]'); if (!root) return;
  const n = unseen().length; const badge = root.querySelector('.notif-badge');
  badge.textContent = n > 9 ? '9+' : String(n); badge.hidden = n === 0;
  root.querySelector('[data-notif-toggle]').setAttribute('aria-label', n ? `Notificaciones, ${n} sin leer` : 'Notificaciones');
  root.querySelector('[data-notif-readall]').disabled = n === 0;
  root.querySelector('.notif-sub').textContent = n ? `${n} sin leer` : 'Estás al día';
  mount(root.querySelector('.notif-list'), listMarkup());
}

async function refresh() {
  if (!N.fetcher || document.hidden) return;
  try {
    const before = new Set(N.items.map((i) => i.id)); const items = await quiet(() => N.fetcher());
    N.items = items.sort((a, b) => (WEIGHT[a.tone] ?? 9) - (WEIGHT[b.tone] ?? 9) || String(b.at || '').localeCompare(String(a.at || '')));
    N.failed = false;
    if (N.loaded && N.items.some((i) => !before.has(i.id) && !N.seen.has(i.id))) { const b = document.querySelector('[data-notif-toggle]'); b?.classList.add('ring'); setTimeout(() => b?.classList.remove('ring'), 1400); }
  } catch { N.failed = true; }
  N.loaded = true; renderNotifications();
}
export const refreshNotifications = () => refresh();

export function startNotifications({ scope, fetcher, onAction, every = 45000 }) {
  stopNotifications();
  Object.assign(N, { scope, fetcher, onAction, items: [], loaded: false, failed: false, open: false }); N.seen = loadSeen();
  renderNotifications(); refresh(); N.timer = setInterval(refresh, every);
}
export function stopNotifications() { clearInterval(N.timer); N.timer = null; N.fetcher = null; }

function setOpen(open) {
  N.open = open; const root = document.querySelector('[data-notif]'); if (!root) return;
  root.querySelector('.notif-panel').hidden = !open; root.querySelector('[data-notif-toggle]').setAttribute('aria-expanded', String(open));
  if (open) { refresh(); renderNotifications(); }
}
document.addEventListener('click', (e) => {
  if (!document.querySelector('[data-notif]')) return;
  if (e.target.closest('[data-notif-toggle]')) return setOpen(!N.open);
  const item = e.target.closest('[data-notif-id]');
  if (item) { const it = N.items.find((i) => i.id === item.dataset.notifId); if (it) { N.seen.add(it.id); saveSeen(); } setOpen(false); renderNotifications(); if (it?.action) N.onAction?.(it.action, it); return; }
  if (e.target.closest('[data-notif-readall]')) { N.items.forEach((i) => N.seen.add(i.id)); saveSeen(); return renderNotifications(); }
  if (N.open && !e.target.closest('.notif-panel')) setOpen(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && N.open) { setOpen(false); document.querySelector('[data-notif-toggle]')?.focus(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

export const bellButton = () => html`<div class="notif" data-notif>
  <button type="button" class="icon-btn" data-notif-toggle aria-haspopup="dialog" aria-expanded="false" aria-label="Notificaciones">${icon('bell', 19)}<span class="notif-badge" hidden>0</span></button>
  <div class="notif-panel" role="dialog" aria-label="Notificaciones" hidden>
    <div class="notif-head"><div><h3>Notificaciones</h3><p class="notif-sub">Cargando…</p></div><button type="button" class="chip-s" data-notif-readall>Marcar todo como leído</button></div>
    <div class="notif-list" aria-live="polite"></div></div></div>`;

// Encabezado general: migas + título de la sección a la izquierda; tema, campana y usuario a la derecha.
export const topbar = ({ crumb, title, user, sub }) => html`<div class="topbar"><div class="tb-left"><span class="tb-crumb">${crumb}</span><b id="tb-title">${title}</b></div>
  <div class="tb-right">${themeToggle()}${bellButton()}<div class="tb-user">${avatar(user, 36)}<span class="tb-who"><b>${user}</b><small>${sub}</small></span></div></div></div>`;
export const setTopbarTitle = (t) => { const el = document.getElementById('tb-title'); if (el) el.textContent = t; };
