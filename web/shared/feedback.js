// Ventanas emergentes con ilustración: cargando, éxito, error, advertencia e información.
//  · El cargador aparece solo cuando una petición tarda (>0,2 s) y se queda un mínimo para no parpadear.
//  · toast(msg, 'good'|'bad'|'warn') de lib.js se muestra como ventana de éxito / error / advertencia.
//  · Las peticiones silenciosas (sondeos, avisos, refrescos en vivo) no muestran el cargador: ver `quiet` en lib.js.
import { html, raw, net } from '/shared/lib.js';

const SHOW_DELAY = 220;   // ms antes de mostrar el cargador
const MIN_VISIBLE = 450;  // ms mínimos visible (evita parpadeos)
const GRACE = 140;        // ms de espera antes de ocultar (peticiones encadenadas)

const TITLES = { success: '¡Listo!', error: 'Algo salió mal', warning: 'Atención', info: 'Aviso', loading: 'Cargando…' };

// Ilustración: nubes suaves, círculo central con el ícono y adornos, como en el diseño de referencia.
const ICON = {
  success: '<path d="M106 61l10 10 19-20" fill="none" stroke="var(--fb)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>',
  error: '<path d="M108 73L132 47" fill="none" stroke="var(--fb)" stroke-width="3.4" stroke-linecap="round"/>',
  warning: '<path d="M120 42l19 33H101z" fill="var(--fb)" fill-opacity=".3" stroke="var(--fb)" stroke-width="2.6" stroke-linejoin="round"/><path d="M120 53v10M120 69v.01" stroke="var(--fb)" stroke-width="3.2" stroke-linecap="round"/>',
  info: '<path d="M120 70V57M120 49v.01" stroke="var(--fb)" stroke-width="4" stroke-linecap="round"/>',
  loading: '<circle class="fb-spin" cx="120" cy="60" r="22" fill="none" stroke="var(--fb)" stroke-width="4" stroke-linecap="round" stroke-dasharray="46 100"/>',
};
const art = (type) => raw(`<svg class="fb-art" viewBox="0 0 240 124" aria-hidden="true"><g class="fb-streaks" fill="var(--fb)"><rect x="16" y="72" width="120" height="14" rx="7" opacity=".16"/><rect x="94" y="32" width="66" height="11" rx="5.5" opacity=".14"/><rect x="142" y="78" width="66" height="12" rx="6" opacity=".18"/><rect x="152" y="26" width="16" height="8" rx="4" opacity=".2"/><rect x="40" y="52" width="34" height="9" rx="4.5" opacity=".12"/></g>
  <circle cx="120" cy="60" r="33" fill="var(--fb)" fill-opacity=".2" stroke="var(--fb)" stroke-width="2"/>${ICON[type] || ICON.info}
  <circle cx="82" cy="28" r="5" fill="none" stroke="var(--fb)" stroke-width="1.8"/><circle cx="160" cy="100" r="4" fill="none" stroke="var(--fb)" stroke-width="1.6" opacity=".7"/><path d="M178 34v10M173 39h10" stroke="var(--fb)" stroke-width="1.8" stroke-linecap="round"/></svg>`);

// ---------- Ventana de resultado ----------
let current = null;
export function closeDialog() { current?.close(); }
export function showDialog({ type = 'info', title, text = '', button = 'Entendido', autoClose = 0, onClose } = {}) {
  closeDialog();
  const prev = document.activeElement; const id = `fb-t-${Date.now()}`;
  const el = document.createElement('div'); el.className = 'fb-overlay';
  el.innerHTML = html`<div class="fb-card t-${type}" role="${type === 'error' ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="${id}">
    <button type="button" class="fb-close" data-fb-close aria-label="Cerrar">×</button>${art(type)}<h3 id="${id}">${title || TITLES[type]}</h3><p>${text}</p><hr class="fb-sep">
    <button type="button" class="fb-btn" data-fb-close>${button}</button>${autoClose ? raw(`<i class="fb-timer" style="--dur:${autoClose}ms"></i>`) : ''}</div>`.s;
  let timer = null;
  const close = () => { clearTimeout(timer); document.removeEventListener('keydown', onKey); el.classList.add('out'); setTimeout(() => el.remove(), 120); if (current?.el === el) current = null; if (prev?.isConnected) prev.focus?.({ preventScroll: true }); onClose?.(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  el.addEventListener('mousedown', (e) => { if (e.target === el || e.target.closest('[data-fb-close]')) close(); });
  document.addEventListener('keydown', onKey); document.body.append(el);
  el.querySelector('.fb-btn').focus({ preventScroll: true });
  if (autoClose) timer = setTimeout(close, autoClose);
  current = { el, close }; return close;
}
// lib.js → toast(msg, kind) delega aquí.
net.dialog = ({ type, text }) => showDialog({ type, text, autoClose: type === 'success' ? 2400 : 0 });

// ---------- Cargador ----------
let loader = null; let shownAt = 0; let showTimer = null; let hideTimer = null;
function openLoader() {
  showTimer = null; if (loader) return;
  const el = document.createElement('div'); el.className = 'fb-overlay fb-loading';
  el.innerHTML = html`<div class="fb-card t-loading" role="status" aria-live="polite" aria-busy="true">${art('loading')}<h3>${net.hint || TITLES.loading}</h3><p>Esto tomará solo un momento.</p><hr class="fb-sep"><div class="fb-bar" aria-hidden="true"><i></i></div></div>`.s;
  document.body.append(el); loader = el; shownAt = Date.now();
}
function closeLoader() {
  hideTimer = null; if (!loader) return; const el = loader; loader = null; el.classList.add('out'); setTimeout(() => el.remove(), 140);
}
net.subs.add((n) => {
  if (n > 0) {
    clearTimeout(hideTimer); hideTimer = null;
    if (!loader && !showTimer) showTimer = setTimeout(openLoader, SHOW_DELAY);
    else if (loader) loader.querySelector('h3').textContent = net.hint || TITLES.loading;
  } else {
    clearTimeout(showTimer); showTimer = null;
    if (loader && !hideTimer) hideTimer = setTimeout(closeLoader, Math.max(GRACE, MIN_VISIBLE - (Date.now() - shownAt)));
  }
});
