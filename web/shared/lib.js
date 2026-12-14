// Utilidades compartidas por las tres webs (sin framework, sin build).
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ser = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(ser).join('') : v === false || v == null ? '' : esc(v));
// Plantilla HTML que ESCAPA todo lo interpolado (nombres de restaurantes, platillos, etc. nunca ejecutan código).
export const html = (strs, ...vals) => new Safe(strs.reduce((a, s, i) => a + s + (i < vals.length ? ser(vals[i]) : ''), ''));
export const raw = (s) => new Safe(s);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const quietMarkup = new WeakMap();
export const mount = (el, safe) => { quietMarkup.delete(el); el.innerHTML = safe.s; };
export const mountQuietly = (el, safe) => {
  if (el.innerHTML === safe.s || quietMarkup.get(el) === safe.s) {
    quietMarkup.set(el, safe.s);
    return false;
  }
  const next = document.createElement('div');
  next.innerHTML = safe.s;
  for (const child of next.children) child.classList.add('silent-refresh');
  el.replaceChildren(...next.childNodes);
  quietMarkup.set(el, safe.s);
  return true;
};

export const money = (n, sym = 'S/') => `${sym} ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const DISH_PHOTOS = [
  'photo-1546069901-ba9599a7e63c', 'photo-1565299624946-b28f40a0ae38', 'photo-1568901346375-23c9450c58cd',
  'photo-1512621776951-a57141f2eefd', 'photo-1569718212165-3a8278d5f624', 'photo-1547592180-85f173990554',
  'photo-1555939594-58d7cb561ad1', 'photo-1540189549336-e6e99c3679fe', 'photo-1515003197210-e0cd7184f8b5',
  'photo-1476224203421-9ac39bcb3327', 'photo-1547592180-86f02f11be4c', 'photo-1512621776951-a57141f2eefd',
];
export const dishPhoto = (dish) => dish.photoUrl || `https://images.unsplash.com/${DISH_PHOTOS[Math.abs(Number(dish.id) || 0) % DISH_PHOTOS.length]}?auto=format&fit=crop&w=800&q=80`;
export const fmtDate = (iso, withTime = true) => iso ? new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: 'short', year: 'numeric', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) }) : '—';
export const ago = (iso) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000)); return m < 1 ? 'ahora' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d`; };
export const debounce = (fn, ms = 350) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

export const FONT_STACKS = {
  moderna: { display: '"Bricolage Grotesque","Segoe UI",system-ui,sans-serif', body: '"Instrument Sans","Segoe UI",system-ui,sans-serif' },
  clasica: { display: 'Georgia,"Times New Roman",serif', body: 'Georgia,"Times New Roman",serif' },
  redondeada: { display: '"Trebuchet MS","Nunito",ui-rounded,sans-serif', body: '"Trebuchet MS","Nunito",ui-rounded,sans-serif' },
  editorial: { display: '"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif', body: '"Instrument Sans","Segoe UI",system-ui,sans-serif' },
};
// Aplica la marca de un restaurante (o de la plataforma) como variables CSS.
export function applyTheme(b, root = document.documentElement) {
  const set = (k, v) => v && root.style.setProperty(k, v);
  set('--brand', b.primaryColor); set('--accent', b.accentColor); set('--bg', b.surfaceColor); set('--ink', b.textColor);
  set('--on-brand', b.onPrimary); set('--on-accent', b.onAccent);
  const f = FONT_STACKS[b.fontKey]; if (f) { set('--font-display', f.display); set('--font-body', f.body); }
}

// Seguimiento de peticiones en curso: shared/feedback.js lo usa para mostrar el cargador.
// Las peticiones hechas dentro de quiet(...) (sondeos, avisos, refrescos en vivo) no lo activan.
export const net = { muted: 0, inflight: 0, subs: new Set(), hint: '', dialog: null };
const emit = () => net.subs.forEach((f) => f(net.inflight));
const trackRequest = () => { if (net.muted > 0) return () => {}; net.inflight++; emit(); let done = false; return () => { if (done) return; done = true; net.inflight--; emit(); }; };
export const quiet = async (fn) => { net.muted++; try { return await fn(); } finally { net.muted--; } };
export function toast(msg, kind = '') {
  // Con shared/feedback.js cargado, éxito/error/advertencia salen como ventana con ilustración.
  if (net.dialog && (kind === 'good' || kind === 'bad' || kind === 'warn')) return net.dialog({ type: kind === 'good' ? 'success' : kind === 'bad' ? 'error' : 'warning', text: msg });
  let box = $('.toasts'); if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.append(box); }
  const t = document.createElement('div'); t.className = `toast ${kind}`; t.textContent = msg; box.append(t); setTimeout(() => t.remove(), kind === 'bad' ? 6000 : 3200);
}
export function createApi(tokenKey, { onAuthFail, storage = localStorage } = {}) {
  const request = async (method, path, body) => {
    const token = storage.getItem(tokenKey);
    let res;
    try { res = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw Object.assign(new Error('Sin conexión con el servidor.'), { status: 0 }); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401 && token && onAuthFail && !path.includes('/login')) onAuthFail();
      throw Object.assign(new Error(data?.error?.message || `Error ${res.status}`), { status: res.status, code: data?.error?.code });
    }
    return data;
  };
  const api = async (method, path, body) => { const done = trackRequest(); try { return await request(method, path, body); } finally { done(); } };
  return Object.assign(api, { get: (p) => api('GET', p), post: (p, b = {}) => api('POST', p, b), put: (p, b = {}) => api('PUT', p, b), patch: (p, b = {}) => api('PATCH', p, b) });
}
// Modal / drawer. El contenido es HTML ya escapado (Safe); devuelve una función para cerrarlo.
export function openModal(content, { drawer = false, wide = false, onClose } = {}) {
  const ov = document.createElement('div'); ov.className = `overlay ${drawer ? 'drawer' : ''}`; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}">${content.s}</div>`;
  const close = () => { ov.remove(); document.removeEventListener('keydown', esc_); onClose?.(); };
  const esc_ = (e) => { if (e.key === 'Escape') close(); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) close(); });
  document.addEventListener('keydown', esc_); document.body.append(ov);
  ov.querySelector('input,select,textarea,button')?.focus();
  ov.close = close; ov.update = (c) => { ov.querySelector('.modal').innerHTML = c.s; }; return ov;
}
// Delegación de eventos: data-act="nombre" en clicks, data-submit="nombre" en formularios, data-change="nombre" en inputs.
export function bindActions(handlers, root = document) {
  const run = async (name, el, ev, arg) => {
    const fn = handlers[name]; if (!fn) return;
    const typing = ev?.type === 'input'; if (!typing && !net.hint) net.hint = 'Procesando…';
    try { await (typing ? quiet(() => fn(el, ev, arg)) : fn(el, ev, arg)); } catch (e) { toast(e.message || 'Ocurrió un error', 'bad'); console.error(e); } finally { if (!typing) net.hint = ''; }
  };
  root.addEventListener('click', (ev) => { const el = ev.target.closest('[data-act]'); if (el && !el.disabled) { if (el.tagName === 'A') ev.preventDefault(); run(el.dataset.act, el, ev); } });
  root.addEventListener('submit', (ev) => { const f = ev.target.closest('[data-submit]'); if (!f) return; ev.preventDefault(); const fd = Object.fromEntries(new FormData(f)); $$('input[type=checkbox]', f).forEach((c) => { fd[c.name] = c.checked; }); const b = $('button[type=submit]', f); if (b) b.disabled = true; run(f.dataset.submit, f, ev, fd).finally(() => { if (b) b.disabled = false; }); });
  root.addEventListener('change', (ev) => { const el = ev.target.closest('[data-change]'); if (el) run(el.dataset.change, el, ev); });
  root.addEventListener('input', (ev) => { const el = ev.target.closest('[data-input]'); if (el) run(el.dataset.input, el, ev); });
}
export const STATUS = {
  PENDIENTE: ['Pendiente', 'warn'], EN_PREPARACION: ['En preparación', 'info'], LISTO: ['Listo', 'good'], ENTREGADO: ['Entregado', ''], POR_COBRAR: ['Por cobrar', 'accent'], PAGADO: ['Pagado', 'good'], CANCELADO: ['Anulado', 'bad'],
  TRIAL: ['En prueba', 'info'], ACTIVE: ['Activo', 'good'], SUSPENDED: ['Suspendido', 'bad'], CANCELLED: ['Cancelado', 'bad'],
  OPEN: ['Abierto', 'warn'], IN_PROGRESS: ['En curso', 'info'], WAITING_CUSTOMER: ['Esperando cliente', ''], RESOLVED: ['Resuelto', 'good'], CLOSED: ['Cerrado', ''],
  PAID: ['Pagada', 'good'], PENDING: ['Pendiente', 'warn'], VOID: ['Anulada', ''], DISPONIBLE: ['Libre', 'good'], OCUPADA: ['Ocupada', 'info'],
};
export const pill = (s) => { const [label, kind] = STATUS[s] || [s, '']; return html`<span class="pill ${kind}">${label}</span>`; };
export const ROLE_LABELS = { SUPERADMIN: 'Superadmin', ADMINISTRADOR: 'Administración', GERENTE: 'Gerencia', JEFE_COCINA: 'Jefe de cocina', COCINERO: 'Cocina', MESERO: 'Mesero', CAJERO: 'Caja' };
export const TYPE_LABELS = { MESA: 'Mesa', PARA_LLEVAR: 'Para llevar' };
export const initial = (name) => (String(name || '?').trim()[0] || '?').toUpperCase();

// ----- Marca: presets y contraste (espejo de services/tenant/domain/branding.js para la vista previa en vivo) -----
export const PRESETS = {
  oriental: { label: 'Oriental (Luxury)', primary: '#8f3d37', accent: '#d8a854', surface: '#fbf8f3', text: '#282624', font: 'editorial' },
  clasico: { label: 'Clásico', primary: '#7a1f2b', accent: '#c9a227', surface: '#faf6ef', text: '#2b2118', font: 'editorial' },
  moderno: { label: 'Moderno', primary: '#2563eb', accent: '#22c3a6', surface: '#f4f7fb', text: '#172034', font: 'moderna' },
  campestre: { label: 'Campestre', primary: '#2f6b3a', accent: '#d98e04', surface: '#f2f5ec', text: '#1f2a1c', font: 'redondeada' },
  noche: { label: 'Noche', primary: '#e9b44c', accent: '#d1495b', surface: '#1b1a1f', text: '#f4f1ea', font: 'moderna' },
};
const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const onColor = (bg) => (ratio(bg, '#ffffff') >= ratio(bg, '#1d1e23') ? '#ffffff' : '#1d1e23');
export const themeOf = (p) => ({ primaryColor: p.primary, accentColor: p.accent, surfaceColor: p.surface, textColor: p.text, onPrimary: onColor(p.primary), onAccent: onColor(p.accent), fontKey: p.font });
export const FEATURE_LABELS = {
  pos: 'Mesas, pedidos y comandas', kitchen: 'Tablero de cocina en vivo', cashier: 'Caja con turnos y comprobantes', takeaway: 'Pedidos para llevar', branding_basic: 'Tu marca: nombre, logo y colores',
  reports: 'Reportes por rango de fechas', branding_advanced: 'Marca avanzada: portada, tipografía y mensajes', public_menu: 'Carta digital con tu marca',
  custom_payment_methods: 'Métodos de pago propios', audit_log: 'Auditoría de movimientos', priority_support: 'Soporte prioritario',
};
export const limitText = (n, unit) => (n == null ? `${unit} ${/os$/.test(unit) ? 'ilimitados' : 'ilimitadas'}` : `Hasta ${n} ${unit}`);

// Pregunta rápida en un modal. fields: [{name,label,type:'text|textarea|select|number|password|checkbox',options,value,required,hint}]. Resuelve con los valores o null si cancela.
export function ask(title, fields, { submit = 'Aceptar', danger = false, intro = '' } = {}) {
  return new Promise((resolve) => {
    const field = (f) => f.type === 'select'
      ? html`<label class="f">${f.label}<select name="${f.name}">${f.options.map((o) => html`<option value="${o.value ?? o}" ${(o.value ?? o) == f.value ? 'selected' : ''}>${o.label ?? o}</option>`)}</select></label>`
      : f.type === 'textarea' ? html`<label class="f">${f.label}<textarea name="${f.name}" ${f.required ? 'required' : ''} maxlength="${f.max || 500}">${f.value || ''}</textarea></label>`
      : f.type === 'checkbox' ? html`<label class="check"><input type="checkbox" name="${f.name}" ${f.value ? 'checked' : ''}> ${f.label}</label>`
      : html`<label class="f">${f.label}<input name="${f.name}" type="${f.type || 'text'}" value="${f.value ?? ''}" ${f.required ? 'required' : ''} ${f.min != null ? `min="${f.min}"` : ''} ${f.step ? `step="${f.step}"` : ''} autocomplete="off">${f.hint ? html`<span class="hint">${f.hint}</span>` : ''}</label>`;
    let done = false;
    const ov = openModal(html`<h3>${title}</h3>${intro ? html`<p class="muted">${intro}</p>` : ''}<form class="col" id="ask-form">${fields.map(field)}<div class="row right"><button type="button" class="btn" id="ask-cancel">Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${submit}</button></div></form>`, { onClose: () => { if (!done) resolve(null); } });
    ov.querySelector('#ask-cancel').onclick = () => ov.close();
    ov.querySelector('#ask-form').onsubmit = (e) => { e.preventDefault(); const f = e.target; const v = Object.fromEntries(new FormData(f)); fields.filter((x) => x.type === 'checkbox').forEach((x) => { v[x.name] = f.elements[x.name].checked; }); done = true; ov.close(); resolve(v); };
  });
}
export const sparkline = (vals, w = 120, h = 28) => { if (!vals?.length) return html``; const max = Math.max(...vals, 1); const pts = vals.map((v, i) => `${(i / Math.max(vals.length - 1, 1)) * w},${h - (v / max) * (h - 4) - 2}`).join(' '); return html`<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`; };
export const bars = (items, { w = 340, h = 120, color = 'var(--brand)' } = {}) => { const max = Math.max(...items.map((i) => i.value), 1); const bw = w / items.length; const bwid = Math.min(bw - 10, 46); return html`<svg viewBox="0 -18 ${w} ${h + 40}" width="100%" role="img" aria-label="Gráfico de barras" style="max-height:220px">${items.map((it, i) => { const bh = Math.max(it.value ? 3 : 0, (it.value / max) * h); const cx = i * bw + bw / 2; return html`<g><rect x="${cx - bwid / 2}" y="${h - bh}" width="${bwid}" height="${bh}" rx="4" fill="${color}"><title>${it.label}: ${it.title ?? it.value}</title></rect><text x="${cx}" y="${h + 16}" text-anchor="middle" font-size="12" fill="currentColor" opacity=".7">${it.label}</text>${it.value ? html`<text x="${cx}" y="${h - bh - 5}" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor">${it.show ?? it.value}</text>` : ''}</g>`; })}</svg>`; };
