// Componentes visuales de dashboard (SVG + HTML, sin dependencias): tarjetas KPI, gráfico de área,
// dona con leyenda, columnas, listas de progreso, insignias y avatares. Los estilos viven en dash.css.
import { html, raw } from '/shared/lib.js';

export const PALETTE = ['#4f7cff', '#14b8a6', '#f5a524', '#ef5b73', '#8b5cf6', '#22b8e8'];
export const TONES = { blue: '#4f7cff', green: '#14b8a6', amber: '#f5a524', rose: '#ef5b73', violet: '#8b5cf6', cyan: '#22b8e8', slate: '#64748b' };

// ---------- Iconos (trazo, 24×24) ----------
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M9 20v-6h6v6"/><path d="M3 9h18"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>',
  support: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9"/>',
  pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  sliders: '<path d="M4 6h8M18 6h2M4 12h2M12 12h8M4 18h10M20 18h0"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z"/><circle cx="16.5" cy="14.5" r="1"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  ticket: '<path d="M3 9a2 2 0 0 0 0 6v3a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-3a2 2 0 0 1 0-6V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v3z"/><path d="M13 5v14" stroke-dasharray="2 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  table: '<rect x="3" y="4" width="18" height="7" rx="2"/><path d="M6 11v9M18 11v9"/>',
  flame: '<path d="M12 3c1 4 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.5 1.5 2 2 2 0-3-1-5 1-8z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.5"/>',
  alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18h.01"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v.01M18 14.5v.01"/>',
  bag: '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8L12 3.5z"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6l8-3z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/><path d="M12 15v2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.5 6.6C3.7 8.4 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 4-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
};
export const icon = (name, size = 20) => raw(`<svg class="ico-svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || '<circle cx="12" cy="12" r="8"/>'}</svg>`);

// ---------- Utilidades ----------
let uid = 0;
const fmtInt = (n) => Number(n).toLocaleString('es-PE', { maximumFractionDigits: 0 });
export const compact = (n) => (Math.abs(n) >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : Math.abs(n) >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(+Number(n).toFixed(1)));
const niceMax = (max) => {
  if (max <= 0) return 4;
  const exp = 10 ** Math.floor(Math.log10(max));
  const f = max / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : f <= 8 ? 8 : 10) * exp;
};
// Escala del eje: si todos los valores son enteros pequeños (conteos), el eje también es entero.
const axisMax = (values) => { const m = Math.max(...values, 0); return values.every(Number.isInteger) && m <= 40 ? Math.max(4, Math.ceil(m / 4) * 4) : niceMax(m); };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const pct = (part, total) => (total > 0 ? Math.round((part / total) * 100) : 0);
export const greeting = () => {
  const h = (new Date().getUTCHours() + 19) % 24; // hora de Lima (UTC−5)
  return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches';
};
export const todayLabel = () => new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });

// ---------- Tarjeta KPI ----------
// tone: blue | green | amber | rose | violet | cyan. `delta` (número, %) muestra una insignia ▲/▼.
export const kpiCard = ({ label, value, icon: ic = 'trend', tone = 'blue', hint = '', delta = null, deltaLabel = 'vs. periodo anterior' }) => html`
  <article class="kpi-card" style="--tone:${TONES[tone] || tone}">
    <span class="kpi-ico">${icon(ic, 22)}</span>
    <div class="kpi-body"><span class="kpi-label">${label}</span><b class="kpi-value">${value}</b>
      <div class="kpi-foot">${delta == null ? '' : html`<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span><span class="kpi-hint">${deltaLabel}</span>`}${delta == null && hint ? html`<span class="kpi-hint">${hint}</span>` : ''}</div></div>
  </article>`;

// ---------- Panel con título ----------
export const panel = (title, body, { sub = '', right = '', cls = '' } = {}) => html`
  <section class="panel ${cls}"><header class="panel-head"><div><h3>${title}</h3>${sub ? html`<p>${sub}</p>` : ''}</div>${right ? html`<div class="panel-right">${right}</div>` : ''}</header>${body}</section>`;

export const badge = (text, tone = 'blue') => html`<span class="badge b-${tone}">${text}</span>`;

const AV = ['#4f7cff', '#14b8a6', '#f5a524', '#ef5b73', '#8b5cf6', '#22b8e8'];
export const avatar = (name, size = 34) => {
  const s = String(name || '?').trim(); let hsh = 0; for (const c of s) hsh = (hsh * 31 + c.charCodeAt(0)) % 997;
  const ini = s.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  return html`<span class="avatar" style="--av:${AV[hsh % AV.length]};width:${size}px;height:${size}px">${ini}</span>`;
};

// ---------- Gráfico de área suave ----------
const smoothPath = (pts, top, bottom) => {
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i]; const p1 = pts[i]; const p2 = pts[i + 1]; const p3 = pts[i + 2] || p2;
    const c1y = clamp(p1[1] + (p2[1] - p0[1]) / 6, top, bottom); const c2y = clamp(p2[1] - (p3[1] - p1[1]) / 6, top, bottom);
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${c1y} ${p2[0] - (p3[0] - p1[0]) / 6},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
};
// points: [{ label, value, show? }]  ·  axis: formateador del eje Y  ·  show: texto del globo
const narrow = () => typeof innerWidth !== 'undefined' && innerWidth < 600; // pantallas angostas: lienzo más chico para que el texto no se encoja
export const areaChart = (points, { w = narrow() ? 380 : 640, h = narrow() ? 230 : 250, color = PALETTE[0], axis = compact, ariaLabel = 'Gráfico de área' } = {}) => {
  if (!points.length) return html``;
  const id = `ag${++uid}`; const padL = 46; const padR = 18; const padT = 30; const padB = 30;
  const max = axisMax(points.map((p) => p.value)); const iw = w - padL - padR; const ih = h - padT - padB;
  const x = (i) => padL + (points.length === 1 ? iw / 2 : (i * iw) / (points.length - 1)); const y = (v) => padT + ih * (1 - v / max);
  const pts = points.map((p, i) => [x(i), y(p.value)]); const line = smoothPath(pts, padT, padT + ih);
  const area = `${line} L${pts[pts.length - 1][0]},${padT + ih} L${pts[0][0]},${padT + ih} Z`;
  const ticks = [0, 1, 2, 3, 4].map((t) => (max * t) / 4); const step = Math.ceil(points.length / 8);
  return html`<svg class="chart area" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${ariaLabel}">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
    ${ticks.map((t) => html`<g><line class="ch-grid" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text class="ch-axis" x="${padL - 10}" y="${y(t) + 4}" text-anchor="end">${axis(t)}</text></g>`)}
    <path d="${area}" fill="url(#${id})"/><path class="ch-line" d="${line}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linecap="round"/>
    ${points.map((p, i) => html`${i % step === 0 || i === points.length - 1 ? html`<text class="ch-axis" x="${x(i)}" y="${h - 8}" text-anchor="middle">${p.label}</text>` : ''}`)}
    ${points.map((p, i) => { const tx = clamp(x(i), padL + 26, w - padR - 26); const label = String(p.show ?? axis(p.value)); const bw = Math.max(46, label.length * 7.4 + 18);
      return html`<g class="pt ${i === points.length - 1 ? 'last' : ''}"><circle class="hit" cx="${x(i)}" cy="${y(p.value)}" r="16"/><circle class="dot" cx="${x(i)}" cy="${y(p.value)}" r="4.5" fill="#fff" stroke="${color}" stroke-width="2.4"/>
        <g class="tip"><rect x="${clamp(tx - bw / 2, 4, w - bw - 4)}" y="${y(p.value) - 40}" width="${bw}" height="26" rx="8" fill="${color}"/><text x="${clamp(tx, bw / 2 + 4, w - bw / 2 - 4)}" y="${y(p.value) - 23}" text-anchor="middle" fill="#fff" font-size="12.5" font-weight="700">${label}</text></g></g>`; })}
  </svg>`;
};

// ---------- Dona con leyenda ----------
// items: [{ label, value, display?, color? }]
export const donut = (items, { center = '', sub = '', size = 176, thickness = 24, empty = 'Sin datos' } = {}) => {
  const total = items.reduce((s, i) => s + i.value, 0); const r = (size - thickness) / 2; const C = 2 * Math.PI * r; const gap = items.filter((i) => i.value > 0).length > 1 ? 3 : 0;
  let acc = 0;
  const segs = total > 0 ? items.map((it, i) => { const len = (it.value / total) * C; const seg = html`<circle class="seg" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${it.color || PALETTE[i % PALETTE.length]}" stroke-width="${thickness}" stroke-dasharray="${Math.max(0, len - gap)} ${C - Math.max(0, len - gap)}" stroke-dashoffset="${-acc}"><title>${it.label}: ${it.display ?? it.value}</title></circle>`; acc += len; return it.value > 0 ? seg : ''; }) : [];
  return html`<div class="donut-wrap"><div class="donut" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Gráfico de dona"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${thickness}"/><g transform="rotate(-90 ${size / 2} ${size / 2})">${segs}</g></svg>
    <div class="donut-center"><b>${total > 0 ? center : '—'}</b><span>${total > 0 ? sub : empty}</span></div></div>
    <ul class="legend">${items.map((it, i) => html`<li><i style="background:${it.color || PALETTE[i % PALETTE.length]}"></i><span class="lg-name">${it.label}</span><span class="lg-pct">${pct(it.value, total)}%</span><b class="lg-val">${it.display ?? it.value}</b></li>`)}</ul></div>`;
};

// ---------- Columnas (una o varias series) ----------
// items: [{ label, values: [n, ...], show? }]  ·  series: [{ name, color }]
export const columnChart = (items, { series = [{ name: '', color: PALETTE[0] }], w = narrow() ? 380 : 520, h = 230, axis = compact, ariaLabel = 'Gráfico de columnas' } = {}) => {
  if (!items.length) return html``;
  const id = `cg${++uid}`; const padL = 46; const padR = 12; const padT = 24; const padB = 30; const iw = w - padL - padR; const ih = h - padT - padB;
  const max = axisMax(items.flatMap((i) => i.values)); const y = (v) => padT + ih * (1 - v / max);
  const group = iw / items.length; const bw = Math.min(26, (group - 14) / series.length); const used = bw * series.length + (series.length - 1) * 4;
  return html`${series.length > 1 ? html`<div class="chart-legend">${series.map((s) => html`<span><i style="background:${s.color}"></i>${s.name}</span>`)}</div>` : ''}
  <svg class="chart cols" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${ariaLabel}">
    <defs>${series.map((s, k) => html`<linearGradient id="${id}-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}"/><stop offset="1" stop-color="${s.color}" stop-opacity=".55"/></linearGradient>`)}</defs>
    ${[0, 1, 2, 3, 4].map((t) => html`<g><line class="ch-grid" x1="${padL}" x2="${w - padR}" y1="${y((max * t) / 4)}" y2="${y((max * t) / 4)}"/><text class="ch-axis" x="${padL - 10}" y="${y((max * t) / 4) + 4}" text-anchor="end">${axis((max * t) / 4)}</text></g>`)}
    ${items.map((it, i) => { const gx = padL + i * group + (group - used) / 2;
      return html`<g class="colgrp">${it.values.map((v, k) => { const bh = Math.max(v ? 3 : 0, ih * (v / max)); return html`<rect class="bar" x="${gx + k * (bw + 4)}" y="${padT + ih - bh}" width="${bw}" height="${bh}" rx="${Math.min(7, bw / 2)}" fill="url(#${id}-${k})"><title>${it.label}${series[k]?.name ? ` · ${series[k].name}` : ''}: ${it.show ?? v}</title></rect>`; })}
        <text class="ch-axis" x="${padL + i * group + group / 2}" y="${h - 8}" text-anchor="middle">${it.label}</text></g>`; })}
  </svg>`;
};

// ---------- Listas de progreso / ranking ----------
// rows: [{ label, sub?, value, max, display?, color?, icon?, rank? }]
export const progressList = (rows, { empty = 'Sin datos todavía.' } = {}) => {
  if (!rows.length) return html`<p class="muted small">${empty}</p>`;
  const max = Math.max(...rows.map((r) => r.max ?? r.value), 1);
  return html`<ul class="plist">${rows.map((r, i) => { const color = r.color || PALETTE[i % PALETTE.length]; const w = clamp(((r.value || 0) / (r.max ?? max)) * 100, r.value > 0 ? 3 : 0, 100);
    return html`<li><span class="pl-lead" style="--c:${color}">${r.rank ? html`<b>${i + 1}</b>` : r.icon ? icon(r.icon, 18) : html`<i></i>`}</span>
      <div class="pl-main"><div class="pl-top"><span class="pl-name">${r.label}</span><span class="pl-val">${r.display ?? r.value}</span></div>
      <div class="pl-track"><span style="width:${w}%;background:${color}"></span></div>${r.sub ? html`<small>${r.sub}</small>` : ''}</div></li>`; })}</ul>`;
};

// Anillo de porcentaje (ocupación, cumplimiento…)
export const ring = (value, { size = 120, thickness = 12, color = PALETTE[1], label = '', sub = '' } = {}) => {
  const r = (size - thickness) / 2; const C = 2 * Math.PI * r; const v = clamp(value, 0, 100);
  return html`<div class="ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${label || `${v}%`}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${thickness}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${thickness}" stroke-linecap="round" stroke-dasharray="${(v / 100) * C} ${C}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
    <div class="ring-center"><b>${label || `${Math.round(v)}%`}</b>${sub ? html`<span>${sub}</span>` : ''}</div></div>`;
};

export { fmtInt };
