import { html, $, $$, mount, toast, fmtDate, ago, openModal, ask, pill, bars, ROLE_LABELS, PRESETS, FEATURE_LABELS, limitText, money, initial, onColor, themeOf, dishPhoto } from '/shared/lib.js';
import { S, api, register, can, $$$, header, go, hasFeature, lockBadge, boot, applyBrand } from './core.js';
import { icon, kpiCard, panel, areaChart, donut, progressList, pct, TONES } from '/shared/charts.js';

document.addEventListener('error', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.matches('.catalog-dish-card .dish-card-photo img')) return;
  const placeholder = document.createElement('span');
  placeholder.className = 'dish-card-placeholder';
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.textContent = '🍽️';
  image.replaceWith(placeholder);
}, true);

const myTenant = async () => { S.myTenant = await api.get('/api/tenants/my/tenant'); S.ent = S.myTenant.entitlements; return S.myTenant; };
const meter = (n, max, label) => html`<div><div class="row between small"><span>${label}</span><b>${n}${max == null ? ' · sin límite' : ` / ${max}`}</b></div><div class="meter ${max != null && n >= max ? 'full' : ''}"><i style="width:${max ? Math.min(100, (n / max) * 100) : 6}%"></i></div></div>`;

// ---------------- Carta y mesas ----------------
async function catalogo(host) {
  const tab = S.catTab || 'carta'; const t = await myTenant(); const u = t.usage; const lim = t.plan.limits;
  const tabs = html`<div class="tabs" role="tablist">${[['carta', 'Carta'], ['mesas', 'Mesas'], ['pagos', 'Métodos de pago']].map(([k, l]) => html`<button role="tab" aria-selected="${tab === k}" data-act="cat-tab" data-v="${k}">${l}</button>`)}</div>`;
  if (tab === 'carta') {
    const menu = await api.get('/api/restaurant/menu?all=1'); S.menuAll = menu;
    const filter = S.catFilter ?? 'all'; const visibleMenu = filter === 'all' ? menu : menu.filter((category) => String(category.id) === String(filter));
    const activeDishes = menu.reduce((sum, category) => sum + category.dishes.filter((dish) => dish.active).length, 0);
    return mount(host, html`${header('Carta', `${u.dishes}${lim.maxDishes != null ? ` de ${lim.maxDishes}` : ''} platillos activos`, html`<button class="btn primary" data-act="cat-new">+ Categoría</button>`)}${tabs}
    ${menu.length ? html`<div class="category-filters catalog-category-filters" role="group" aria-label="Filtrar carta por categoría">
      <button type="button" data-act="cat-filter" data-id="all" aria-pressed="${filter === 'all'}">Todas <span>${activeDishes}</span></button>
      ${menu.map((category) => html`<button type="button" data-act="cat-filter" data-id="${category.id}" aria-pressed="${String(category.id) === String(filter)}">${category.name}<span>${category.dishes.filter((dish) => dish.active).length}</span></button>`)}
    </div><div class="catalog-category-list">${visibleMenu.map((c) => html`<section class="catalog-category">
      <div class="catalog-category-header"><div><div class="row wrap"><h3>${c.name}</h3>${c.active ? pill('ACTIVE') : html`<span class="pill">Oculta</span>`}</div><p class="muted small">${c.dishes.filter((dish) => dish.active).length} platillos activos</p></div>
        <div class="row wrap"><button class="btn sm" data-act="dish-new" data-cat="${c.id}">+ Platillo</button><button class="btn sm" data-act="cat-toggle" data-id="${c.id}" data-on="${c.active}">${c.active ? 'Ocultar categoría' : 'Mostrar categoría'}</button></div>
      </div>
      ${c.dishes.length ? html`<div class="catalog-dishes-grid">${c.dishes.map((d) => html`<article class="catalog-dish-card ${d.active ? '' : 'is-inactive'}">
        <div class="dish-card-photo"><img src="${dishPhoto(d)}" alt="${d.name}" loading="lazy" referrerpolicy="no-referrer"></div>
        <div class="dish-card-content"><div class="catalog-dish-meta">${d.active ? pill('ACTIVE') : html`<span class="pill">Inactivo</span>`}${d.station === 'DIRECTO' ? html`<span class="pill">Servicio directo</span>` : html`<span class="pill info">Cocina</span>`}</div>
          <div class="dish-card-heading"><b>${d.name}</b></div>${d.description ? html`<p class="dish-card-description">${d.description}</p>` : ''}
          <div class="dish-card-footer"><b class="mono">${$$$(d.price)}</b><div class="catalog-dish-actions"><button class="btn sm" data-act="dish-edit" data-id="${d.id}">Editar</button><button class="btn sm ${d.active ? '' : 'primary'}" data-act="dish-toggle" data-id="${d.id}" data-on="${d.active}">${d.active ? 'Quitar' : 'Activar'}</button></div></div>
        </div></article>`)}</div>` : html`<p class="empty catalog-empty">Esta categoría todavía no tiene platillos.</p>`}
    </section>`)}</div>` : html`<div class="empty">Tu carta está vacía. Crea una categoría para empezar.</div>`}`);
  }
  if (tab === 'mesas') {
    const tables = await api.get('/api/restaurant/tables');
    return mount(host, html`${header('Mesas', `${u.tables}${lim.maxTables != null ? ` de ${lim.maxTables}` : ''} mesas`, html`<button class="btn primary" data-act="table-new">+ Mesa</button>`)}${tabs}
    <div class="grid g4">${tables.map((x) => html`<div class="card"><div class="row between"><b style="font:800 1.6rem var(--font-display)">${x.number}</b>${pill(x.status === 'DISPONIBLE' ? 'DISPONIBLE' : x.status)}</div><div class="muted small">${x.capacity} personas · piso ${x.floor}</div><div class="row" style="margin-top:.6rem"><button class="btn sm" data-act="table-edit" data-id="${x.id}" data-n="${x.number}" data-c="${x.capacity}">Editar</button><button class="btn sm danger" data-act="table-del" data-id="${x.id}" data-n="${x.number}">Quitar</button></div></div>`)}</div>`);
  }
  const methods = await api.get('/api/restaurant/payment-methods');
  mount(host, html`${header('Métodos de pago', 'Los que aparecen al cobrar', html`<button class="btn primary" data-act="pm-new">+ Método ${lockBadge('custom_payment_methods')}</button>`)}${tabs}
    <div class="card"><table class="tbl"><tbody>${methods.map((m) => html`<tr><td><b>${m.name}</b> <span class="mono muted small">${m.code}</span></td><td>${m.active ? pill('ACTIVE') : html`<span class="pill">Desactivado</span>`}</td><td style="text-align:right">${m.code === 'EFECTIVO' ? '' : html`<button class="btn sm" data-act="pm-toggle" data-id="${m.id}" data-on="${m.active}">${m.active ? 'Desactivar' : 'Activar'}</button>`}</td></tr>`)}</tbody></table></div>`);
}
const dishFields = (d = {}, cats) => [{ name: 'name', label: 'Nombre', required: true, value: d.name, max: 80 }, ...(cats ? [{ name: 'categoryId', label: 'Categoría', type: 'select', options: cats, value: d.categoryId }] : []), { name: 'price', label: 'Precio', type: 'number', step: '0.01', min: 0.01, required: true, value: d.price },
  { name: 'station', label: '¿Pasa por cocina?', type: 'select', options: [{ value: 'COCINA', label: 'Sí, se prepara en cocina' }, { value: 'DIRECTO', label: 'No, servicio directo (bebidas, postres)' }], value: d.station || 'COCINA' }, { name: 'description', label: 'Descripción (opcional)', value: d.description || '' }, { name: 'photoUrl', label: 'URL pública de la foto', type: 'url', required: false, value: d.photoUrl || '', hint: 'Solo pega una URL HTTPS. No se admite subir archivos.' }];

// ---------------- Personal ----------------
async function personal(host) {
  const [staff, t] = await Promise.all([api.get('/api/identity/staff'), myTenant()]); const lim = t.plan.limits.maxStaff; const active = staff.filter((s) => s.active).length; const admin = can('ADMINISTRADOR');
  mount(host, html`${header('Personal', `${active}${lim != null ? ` de ${lim}` : ''} cuentas activas`, admin ? html`<button class="btn primary" data-act="staff-new">+ Nueva cuenta</button>` : html``)}
  <div class="card scroll-x"><table class="tbl"><thead><tr><th>Nombre</th><th>Rol</th><th>Último ingreso</th><th></th></tr></thead><tbody>${staff.map((s) => html`<tr style="${s.active ? '' : 'opacity:.5'}"><td><b>${s.name}</b> ${s.isOwner ? '👑' : ''}<div class="muted small">${s.email}</div></td><td>${ROLE_LABELS[s.role]}</td><td class="muted small">${s.lastLoginAt ? `hace ${ago(s.lastLoginAt)}` : 'Nunca'}</td><td style="text-align:right">${admin ? html`<button class="btn sm" data-act="staff-edit" data-id="${s.id}" data-name="${s.name}" data-role="${s.role}" data-active="${s.active}" data-owner="${s.isOwner}">Editar</button>` : ''}</td></tr>`)}</tbody></table></div>
  <p class="muted small" style="margin-top:.8rem">Las cuentas nuevas deben cambiar su contraseña al primer ingreso.</p>`);
}
const ROLE_OPTS = Object.entries(ROLE_LABELS).filter(([k]) => k !== 'SUPERADMIN').map(([value, label]) => ({ value, label }));

// ---------------- Marca ----------------
const FONT_OPTS = [{ value: 'moderna', label: 'Moderna' }, { value: 'clasica', label: 'Clásica (serif)' }, { value: 'redondeada', label: 'Redondeada' }, { value: 'editorial', label: 'Editorial' }];
function paintBrandPreview() {
  const d = S.draft; const el = $('#brandPrev'); if (!el) return; const p = PRESETS[d.themePreset] || PRESETS.oriental;
  const set = (k, v) => el.style.setProperty(k, v);
  set('--brand', d.primaryColor); set('--accent', d.accentColor); set('--bg', d.surfaceColor); set('--ink', d.textColor); set('--on-brand', onColor(d.primaryColor)); set('--on-accent', onColor(d.accentColor));
  const f = { moderna: ['"Bricolage Grotesque","Segoe UI",sans-serif', '"Instrument Sans","Segoe UI",sans-serif'], clasica: ['Georgia,serif', 'Georgia,serif'], redondeada: ['"Trebuchet MS",sans-serif', '"Trebuchet MS",sans-serif'], editorial: ['"Iowan Old Style",Palatino,Georgia,serif', '"Instrument Sans","Segoe UI",sans-serif'] }[d.fontKey];
  set('--font-display', f[0]); set('--font-body', f[1]);
  $('[data-pv=name]', el).textContent = d.displayName || 'Mi restaurante'; $('[data-pv=tagline]', el).textContent = d.tagline || ''; const m = $('[data-pv=mark]', el);
  m.innerHTML = ''; if (d.logoUrl) { const i = document.createElement('img'); i.src = d.logoUrl; i.alt = ''; m.append(i); } else m.textContent = initial(d.displayName);
  el.style.backgroundImage = ''; const cv = $('[data-pv=cover]', el); cv.style.backgroundImage = d.coverUrl ? `url("${d.coverUrl.replace(/"/g, '%22')}")` : ''; cv.hidden = !d.coverUrl;
}
async function marca(host) {
  const t = await myTenant(); const paletteUnlocked = t.subscription?.status === 'ACTIVE'; const paletteDisabled = paletteUnlocked ? '' : 'disabled';
  S.draft = { ...S.brand, modules: { ...(S.brand.modules || {}) } }; const d = S.draft; const adv = hasFeature('branding_advanced'); const dis = adv ? '' : 'disabled';
  const lock = adv ? html`` : html`<span class="pill warn">Plan Pro</span>`;
  mount(host, html`${header('Marca y módulos', 'Así se ve tu restaurante para tu equipo y tus clientes')}
  ${paletteUnlocked ? html`<div class="brand-access-note"><p><b>Paleta desbloqueada</b><br><span class="small">Tu plan está activo. Puedes personalizar los colores del restaurante.</span></p></div>` : html`<div class="brand-access-note"><p><b>Activa tu plan para cambiar los colores</b><br><span class="small">Al completar el pago podrás elegir una paleta y ajustar sus colores desde aquí.</span></p><button class="btn primary" data-act="nav" data-v="plan">Ver mi plan</button></div>`}
  <div class="grid g2" style="align-items:start"><form class="card col" data-submit="brand-save">
    <div class="grid g2"><label class="f">Nombre<input name="displayName" data-input="brand-f" value="${d.displayName}" required maxlength="60"></label><label class="f">Eslogan<input name="tagline" data-input="brand-f" value="${d.tagline || ''}" maxlength="100"></label></div>
    <label class="f">URL del logo<input name="logoUrl" data-input="brand-f" value="${d.logoUrl && !d.logoUrl.startsWith('data:') ? d.logoUrl : ''}" placeholder="https://…/logo.png"></label>
    <div><b class="small">Paleta de colores</b><div class="chips" style="margin-top:.4rem">${Object.entries(PRESETS).map(([k, p]) => html`<button type="button" class="chip" data-act="brand-preset" data-k="${k}" aria-pressed="${d.themePreset === k}" ${paletteDisabled}><i style="background:${p.primary}"></i><i style="background:${p.accent};margin-left:-8px"></i>${p.label}</button>`)}</div></div>
    <div class="grid g2"><label class="f">Color principal<input type="color" name="primaryColor" data-input="brand-f" value="${d.primaryColor}" ${paletteDisabled}></label><label class="f">Color de acento<input type="color" name="accentColor" data-input="brand-f" value="${d.accentColor}" ${paletteDisabled}></label></div>
    <fieldset style="border:1px dashed var(--line);border-radius:12px;padding:.8rem" class="col ${adv ? '' : 'locked'}"><legend class="small muted">Marca avanzada ${lock}</legend>
      <div class="grid g2"><label class="f">Color de fondo<input type="color" name="surfaceColor" data-input="brand-f" value="${d.surfaceColor}" ${dis} ${paletteDisabled}></label><label class="f">Color del texto<input type="color" name="textColor" data-input="brand-f" value="${d.textColor}" ${dis} ${paletteDisabled}></label></div>
      <div class="grid g2"><label class="f">Tipografía<select name="fontKey" data-input="brand-f" data-change="brand-f" ${dis}>${FONT_OPTS.map((o) => html`<option value="${o.value}" ${d.fontKey === o.value ? 'selected' : ''}>${o.label}</option>`)}</select></label><label class="f">URL de portada<input name="coverUrl" data-input="brand-f" value="${d.coverUrl && !d.coverUrl.startsWith('data:') ? d.coverUrl : ''}" placeholder="https://…/portada.jpg" ${dis}></label></div>
      <label class="f">Mensaje de bienvenida (pantalla de ingreso)<input name="welcomeMessage" data-input="brand-f" value="${d.welcomeMessage || ''}" maxlength="160" ${dis}></label>
      <div class="row wrap"><label class="check"><input type="checkbox" name="takeaway" ${d.modules.takeaway !== false ? 'checked' : ''} ${dis}> Pedidos para llevar</label></div></fieldset>
    <div class="grid g2"><label class="f">IGV incluido en precios (%)<input name="taxPct" type="number" min="0" max="30" step="0.5" value="${Math.round(d.taxRate * 1000) / 10}"></label><label class="f">Símbolo de moneda<input name="currencySymbol" value="${d.currencySymbol}" maxlength="4"></label></div>
    <button class="btn primary" type="submit">Guardar marca</button></form>
  <div style="position:sticky;top:1rem"><div class="preview" id="brandPrev"><div data-pv="cover" hidden style="height:70px;background-size:cover;background-position:center"></div><div class="pv-top"><span class="logo-mark" data-pv="mark"></span><div><b data-pv="name"></b><small data-pv="tagline"></small></div></div>
    <div class="pv-body"><div class="ticket"><div class="row between"><b>Mesa 4</b><span class="pill">En cocina</span></div><div class="dashed"></div><div class="pv-line"><span>2× ${S.menu?.[0]?.dishes?.[0]?.name || 'Arroz chaufa'}</span><span class="mono">${$$$(60)}</span></div><div class="dashed"></div><div class="pv-line"><b>Total</b><b class="mono">${$$$(60)}</b></div></div><div class="row"><span class="btn primary grow" aria-hidden="true">Cobrar cuenta</span><span class="btn accent" aria-hidden="true">+ Agregar</span></div></div></div>
  <p class="muted small" style="text-align:center;margin-top:.6rem">Vista previa en vivo</p></div></div>`);
  paintBrandPreview();
}

// ---------------- Plan y facturación ----------------
async function plan(host) {
  const [t, plans] = await Promise.all([myTenant(), api.get('/api/tenants/public/plans')]); const lim = t.plan.limits; const u = t.usage; const st = t.tenant;
  mount(host, html`${header('Mi plan y facturación', 'Tu suscripción a AdoboSaas', html`<button class="btn primary" data-act="pay-plan">${st.status === 'TRIAL' ? 'Activar mi plan ahora' : 'Pagar mensualidad'}</button>`)}
  <div class="grid g2"><div class="card"><div class="row between"><h3 style="margin:0">Plan ${t.plan.name}</h3>${pill(st.status)}</div><div class="mono" style="font-size:1.6rem;margin:.4rem 0">${money(t.plan.priceMonthly)}<span class="muted small"> /mes</span></div>
    <p class="muted small">${st.status === 'TRIAL' ? `Prueba gratuita hasta el ${fmtDate(st.trialEndsAt, false)}.` : t.subscription ? `Periodo actual hasta el ${fmtDate(t.subscription.periodEnd, false)}.` : ''}</p>
    <div class="col">${meter(u.tables, lim.maxTables, 'Mesas')}${meter(u.staffActive, lim.maxStaff, 'Personal activo')}${meter(u.dishes, lim.maxDishes, 'Platillos')}</div></div>
  <div class="card"><h3>Facturas</h3>${t.invoices.length ? html`<table class="tbl"><tbody>${t.invoices.slice(0, 8).map((i) => html`<tr><td class="mono small">${i.number}</td><td>${i.concept}</td><td class="mono">${money(i.amount)}</td><td>${pill(i.status)}</td></tr>`)}</tbody></table>` : html`<p class="muted">Aún no tienes facturas: estás en periodo de prueba.</p>`}</div></div>
  <h3 style="margin-top:1.5rem">Cambiar de plan</h3><div class="grid g3">${plans.map((p) => html`<div class="card col" style="${p.code === t.plan.code ? 'border:2px solid var(--brand)' : ''}"><div class="row between"><h3 style="margin:0">${p.name}</h3><b class="mono">${money(p.priceMonthly)}</b></div><p class="muted small">${p.description}</p>
    <ul class="small" style="padding-left:1.1rem;margin:0"><li>${limitText(p.limits.maxTables, 'mesas')}</li><li>${limitText(p.limits.maxStaff, 'cuentas de personal')}</li><li>${limitText(p.limits.maxDishes, 'platillos')}</li>${p.features.map((f) => html`<li>${FEATURE_LABELS[f] || f}</li>`)}</ul>
    ${p.code === t.plan.code ? html`<span class="pill good" style="align-self:flex-start">Tu plan actual</span>` : html`<button class="btn" data-act="change-plan" data-code="${p.code}" data-name="${p.name}">Cambiar a ${p.name}</button>`}</div>`)}</div>`);
}

// ---------------- Reportes ----------------
async function reportes(host) {
  const ok = hasFeature('reports'); const today = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10); const from = S.rep?.from || today; const to = S.rep?.to || today;
  const DAY = 86400000; const span = Math.round((new Date(to) - new Date(from)) / DAY) + 1;
  const shift = (ymd, n) => new Date(new Date(ymd + 'T00:00:00Z').getTime() + n * DAY).toISOString().slice(0, 10);
  const [r, prev] = await Promise.all([api.get(`/api/restaurant/reports/summary?from=${from}&to=${to}`), ok ? api.get(`/api/restaurant/reports/summary?from=${shift(from, -span)}&to=${shift(from, -1)}`).catch(() => null) : null]);
  const delta = (cur, old) => (prev && old > 0 ? Math.round(((cur - old) / old) * 100) : null);
  const cmp = span === 1 ? 'vs. día anterior' : 'vs. periodo anterior';
  const empty = (ic, text) => html`<div class="panel-empty">${icon(ic, 28)}<span>${text}</span></div>`;
  const methods = Object.entries(r.byMethod).sort((x, y) => y[1] - x[1]).map(([label, value]) => ({ label, value, display: $$$(value) }));
  const types = Object.entries(r.byType).map(([k, v]) => ({ label: { MESA: 'Mesa', PARA_LLEVAR: 'Para llevar' }[k] || k, value: v.sales, display: $$$(v.sales) }));
  const dishes = r.topDishes.slice(0, 8).map((x) => ({ label: x.name, value: x.qty, display: `${x.qty} uds.`, sub: `Ventas ${$$$(x.revenue)}`, rank: true }));
  const waiters = Object.entries(r.byWaiter).sort((x, y) => y[1] - x[1]).map(([label, value]) => ({ label, value, display: $$$(value), icon: 'users' }));
  const cancelRate = r.orders + r.cancelled > 0 ? pct(r.cancelled, r.orders + r.cancelled) : 0;
  const days = r.byDay.slice(-31);
  mount(host, html`${header('Reportes', ok ? 'Elige el rango de fechas' : 'Resumen de hoy. Los reportes por rango están en el plan Pro.', html`<form class="row wrap" data-submit="rep-go"><input type="date" name="from" value="${from}" ${ok ? '' : 'disabled'} aria-label="Desde"><input type="date" name="to" value="${to}" ${ok ? '' : 'disabled'} aria-label="Hasta"><button class="btn" type="submit" ${ok ? '' : 'disabled'}>Ver ${lockBadge('reports')}</button></form>`)}
  <div class="dash">
  <div class="dash-kpis">
    ${kpiCard({ label: 'Ventas', value: $$$(r.sales), icon: 'wallet', tone: 'green', delta: delta(r.sales, prev?.sales), deltaLabel: cmp, hint: `${r.from === r.to ? r.from : `${r.from} → ${r.to}`}` })}
    ${kpiCard({ label: 'Cuentas pagadas', value: r.orders, icon: 'receipt', tone: 'blue', delta: delta(r.orders, prev?.orders), deltaLabel: cmp, hint: 'Comprobantes emitidos' })}
    ${kpiCard({ label: 'Ticket promedio', value: $$$(r.avgTicket), icon: 'trend', tone: 'violet', delta: delta(r.avgTicket, prev?.avgTicket), deltaLabel: cmp, hint: 'Por cuenta pagada' })}
    ${kpiCard({ label: 'Pedidos anulados', value: r.cancelled, icon: 'alert', tone: 'rose', hint: `${cancelRate}% de los pedidos cerrados` })}
  </div>
  <div class="dash-row">
    <div class="c-8">${days.length > 1 ? panel('Ventas por día', areaChart(days.map((d) => ({ label: d.date.slice(8) + '/' + d.date.slice(5, 7), value: d.sales, show: $$$(d.sales) })), { color: TONES.blue, ariaLabel: 'Ventas por día' }), { sub: `${$$$(r.sales)} en ${r.orders} cuentas` })
      : panel('Ventas por día', empty('trend', ok ? 'Elige un rango de más de un día para ver la evolución de tus ventas.' : 'La evolución por día está disponible desde el plan Pro.'), { sub: 'Evolución en el rango elegido' })}</div>
    <div class="c-4">${panel('Cobros por método', methods.length ? donut(methods, { center: $$$(r.sales), sub: 'Cobrado', size: 164 }) : empty('wallet', 'Sin cobros en el rango.'))}</div>
  </div>
  <div class="dash-row">
    <div class="c-4">${panel('Por tipo de pedido', types.length ? donut(types, { center: r.orders, sub: 'Cuentas', size: 164 }) : empty('table', 'Sin pedidos en el rango.'))}</div>
    <div class="c-4">${panel('Platos más vendidos', dishes.length ? progressList(dishes) : empty('star', 'Sin ventas en el rango.'))}</div>
    <div class="c-4">${panel('Ventas por mesero', waiters.length ? progressList(waiters) : empty('users', 'Sin ventas en el rango.'))}</div>
  </div></div>`);
}

// ---------------- Soporte ----------------
async function soporte(host) {
  const tab = S.supTab || 'tickets';
  const tabs = html`<div class="tabs" role="tablist"><button role="tab" aria-selected="${tab === 'tickets'}" data-act="sup-tab" data-v="tickets">Mis tickets</button><button role="tab" aria-selected="${tab === 'audit'}" data-act="sup-tab" data-v="audit">Auditoría ${lockBadge('audit_log', 'Premium')}</button></div>`;
  if (tab === 'audit') {
    let ev = null; let err = '';
    try { ev = await api.get('/api/support/tenant/audit'); } catch (e) { err = e.message; }
    return mount(host, html`${header('Auditoría de movimientos', 'Quién hizo qué en tu restaurante')}${tabs}${ev ? html`<div class="card scroll-x"><table class="tbl"><thead><tr><th>Cuándo</th><th>Evento</th><th>Quién</th><th>Detalle</th></tr></thead><tbody>${ev.map((e) => html`<tr><td class="muted small">${fmtDate(e.createdAt)}</td><td class="mono small">${e.type}</td><td>${e.actor || '—'}</td><td class="muted small">${Object.entries(e.data).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ')}</td></tr>`)}</tbody></table></div>` : html`<div class="empty">${err}</div>`}`);
  }
  const tk = await api.get('/api/support/tickets');
  mount(host, html`${header('Soporte', 'Escríbenos y te ayudamos', html`<button class="btn primary" data-act="tk-new">Nuevo ticket</button>`)}${tabs}<div class="card scroll-x">${tk.length ? html`<table class="tbl"><tbody>${tk.map((t) => html`<tr class="click" data-act="tk-open" data-id="${t.id}"><td class="mono">#${t.id}</td><td><b>${t.subject}</b><div class="muted small">${t.category}</div></td><td>${pill(t.status)}</td><td class="muted small">hace ${ago(t.updatedAt)}</td></tr>`)}</tbody></table>` : html`<div class="empty">No tienes tickets. ¿Necesitas ayuda con algo?</div>`}</div>`);
}
async function openTicket(id) {
  const paint = async () => { const t = await api.get(`/api/support/tickets/${id}`);
    const c = html`<div class="row between"><div><h2 style="margin:0">#${t.id} · ${t.subject}</h2><span class="muted small">${t.category}</span></div><div class="row">${pill(t.status)}<button class="btn sm" data-act="close-modal">✕</button></div></div>
    <div class="col" style="margin:1rem 0">${t.messages.map((m) => html`<div class="card flat" style="${m.authorRole === 'SUPERADMIN' ? 'background:color-mix(in srgb,var(--accent) 16%,var(--card))' : ''}"><div class="row between small muted"><b>${m.authorRole === 'SUPERADMIN' ? 'Soporte AdoboSaas' : m.authorName}</b><span>${fmtDate(m.createdAt)}</span></div><div style="white-space:pre-wrap">${m.body}</div></div>`)}</div>
    ${t.status === 'CLOSED' ? '' : html`<form class="col" data-submit="tk-reply" data-id="${t.id}"><textarea name="body" required maxlength="4000" placeholder="Escribe tu respuesta…"></textarea><button class="btn primary" type="submit">Enviar</button></form>`}`;
    if (S.tkOv && document.body.contains(S.tkOv)) S.tkOv.update(c); else S.tkOv = openModal(c, { onClose: () => { S.tkOv = null; } }); };
  S.tkPaint = paint; await paint();
}

register({ catalogo, personal, marca, plan, reportes, soporte }, {
  'cat-tab': (el) => { S.catTab = el.dataset.v; go('catalogo'); },
  'cat-filter': (el) => { S.catFilter = el.dataset.id === 'all' ? 'all' : Number(el.dataset.id); go('catalogo'); },
  'cat-new': async () => { const v = await ask('Nueva categoría', [{ name: 'name', label: 'Nombre', required: true, max: 40 }]); if (!v) return; await api.post('/api/restaurant/categories', { name: v.name }); S.catFilter = 'all'; go('catalogo'); },
  'cat-toggle': async (el) => { await api.patch(`/api/restaurant/categories/${el.dataset.id}`, { active: el.dataset.on !== 'true' }); go('catalogo'); },
  'dish-new': async (el) => { const v = await ask('Nuevo platillo', dishFields({}, null), { submit: 'Crear' }); if (!v) return; await api.post('/api/restaurant/dishes', { ...v, categoryId: Number(el.dataset.cat), price: Number(v.price), description: v.description || undefined, photoUrl: v.photoUrl || undefined }); toast('Platillo creado', 'good'); go('catalogo'); },
  'dish-edit': async (el) => { const d = S.menuAll.flatMap((c) => c.dishes).find((x) => x.id === Number(el.dataset.id)); const v = await ask(`Editar ${d.name}`, dishFields(d, S.menuAll.map((c) => ({ value: c.id, label: c.name }))), { submit: 'Guardar' }); if (!v) return; await api.patch(`/api/restaurant/dishes/${d.id}`, { ...v, categoryId: Number(v.categoryId), price: Number(v.price), description: v.description || '', photoUrl: v.photoUrl || '' }); toast('Platillo actualizado', 'good'); go('catalogo'); },
  'dish-toggle': async (el) => { await api.patch(`/api/restaurant/dishes/${el.dataset.id}`, { active: el.dataset.on !== 'true' }); go('catalogo'); },
  'table-new': async () => { const v = await ask('Nueva mesa', [{ name: 'number', label: 'Número', type: 'number', min: 1, required: true }, { name: 'capacity', label: 'Capacidad (personas)', type: 'number', min: 1, value: 4, required: true }, { name: 'floor', label: 'Piso', type: 'number', min: 1, value: 1 }]); if (!v) return; await api.post('/api/restaurant/tables', { number: Number(v.number), capacity: Number(v.capacity), floor: Number(v.floor || 1) }); go('catalogo'); },
  'table-edit': async (el) => { const v = await ask(`Mesa ${el.dataset.n}`, [{ name: 'number', label: 'Número', type: 'number', value: el.dataset.n, min: 1 }, { name: 'capacity', label: 'Capacidad', type: 'number', value: el.dataset.c, min: 1 }]); if (!v) return; await api.patch(`/api/restaurant/tables/${el.dataset.id}`, { number: Number(v.number), capacity: Number(v.capacity) }); go('catalogo'); },
  'table-del': async (el) => { if (!(await ask(`Quitar mesa ${el.dataset.n}`, [], { intro: 'Dejará de aparecer en el salón.', submit: 'Quitar', danger: true }))) return; await api.patch(`/api/restaurant/tables/${el.dataset.id}`, { active: false }); go('catalogo'); },
  'pm-new': async () => { const v = await ask('Nuevo método de pago', [{ name: 'name', label: 'Nombre (ej. Transferencia BCP)', required: true, max: 40 }]); if (!v) return; await api.post('/api/restaurant/payment-methods', v); go('catalogo'); },
  'pm-toggle': async (el) => { await api.patch(`/api/restaurant/payment-methods/${el.dataset.id}`, { active: el.dataset.on !== 'true' }); go('catalogo'); },
  'staff-new': async () => { const v = await ask('Nueva cuenta de personal', [{ name: 'name', label: 'Nombre', required: true }, { name: 'email', label: 'Correo', type: 'email', required: true }, { name: 'role', label: 'Rol', type: 'select', options: ROLE_OPTS, value: 'MESERO' }, { name: 'password', label: 'Contraseña temporal', type: 'text', required: true, hint: '8+ caracteres con letras y números. Deberá cambiarla al entrar.' }], { submit: 'Crear cuenta' }); if (!v) return; await api.post('/api/identity/staff', v); toast('Cuenta creada', 'good'); go('personal'); },
  'staff-edit': async (el) => {
    const owner = el.dataset.owner === 'true';
    const v = await ask(`Editar a ${el.dataset.name}`, [{ name: 'name', label: 'Nombre', value: el.dataset.name, required: true }, ...(owner ? [] : [{ name: 'role', label: 'Rol', type: 'select', options: ROLE_OPTS, value: el.dataset.role }, { name: 'active', label: 'Cuenta activa', type: 'checkbox', value: el.dataset.active === 'true' }]), { name: 'password', label: 'Nueva contraseña temporal (opcional)', type: 'text' }], { submit: 'Guardar' }); if (!v) return;
    await api.patch(`/api/identity/staff/${el.dataset.id}`, { name: v.name, ...(owner ? {} : { role: v.role, active: v.active }), ...(v.password ? { password: v.password } : {}) }); toast('Cuenta actualizada', 'good'); go('personal');
  },
  'brand-f': (el) => { S.draft[el.name] = el.value; paintBrandPreview(); },
  'brand-preset': (el) => { const p = PRESETS[el.dataset.k]; Object.assign(S.draft, { themePreset: el.dataset.k, primaryColor: p.primary, accentColor: p.accent, ...(hasFeature('branding_advanced') ? { surfaceColor: p.surface, textColor: p.text, fontKey: p.font } : {}) }); $$('.chip').forEach((c) => c.setAttribute('aria-pressed', c.dataset.k === el.dataset.k)); for (const k of ['primaryColor', 'accentColor', 'surfaceColor', 'textColor', 'fontKey']) { const i = $(`[name=${k}]`); if (i) i.value = S.draft[k]; } paintBrandPreview(); },
  'brand-save': async (_f, _e, fd) => {
    const adv = hasFeature('branding_advanced'); const paletteUnlocked = S.myTenant?.subscription?.status === 'ACTIVE';
    const body = { displayName: fd.displayName, tagline: fd.tagline, logoUrl: fd.logoUrl, taxRate: Number(fd.taxPct) / 100, currencySymbol: fd.currencySymbol };
    if (paletteUnlocked) Object.assign(body, { themePreset: S.draft.themePreset, primaryColor: fd.primaryColor, accentColor: fd.accentColor });
    if (adv) Object.assign(body, { fontKey: fd.fontKey, coverUrl: fd.coverUrl, welcomeMessage: fd.welcomeMessage, modules: { takeaway: fd.takeaway } });
    if (adv && paletteUnlocked) Object.assign(body, { surfaceColor: fd.surfaceColor, textColor: fd.textColor });
    applyBrand(await api.put('/api/tenants/my/branding', body)); toast('Marca actualizada. ¡Se ve genial!', 'good'); boot();
  },
  'pay-plan': async () => { const v = await ask(S.myTenant.tenant.status === 'TRIAL' ? 'Activar mi plan' : 'Pagar mensualidad', [{ name: 'method', label: 'Método de pago (simulado)', type: 'select', options: [{ value: 'TARJETA_SIMULADA', label: 'Tarjeta' }, { value: 'YAPE_SIMULADO', label: 'Yape' }, { value: 'TRANSFERENCIA_SIMULADA', label: 'Transferencia' }] }], { intro: `Se cobrará ${money(S.myTenant.plan.priceMonthly)}. En esta versión la pasarela de pago es una simulación.`, submit: 'Pagar' }); if (!v) return; await api.post('/api/tenants/my/billing/pay', v); toast('Pago registrado. ¡Tu plan está activo!', 'good'); boot(); },
  'change-plan': async (el) => { if (!(await ask(`Cambiar a ${el.dataset.name}`, [], { intro: 'El cambio aplica de inmediato. La próxima mensualidad usará el nuevo precio.', submit: 'Cambiar plan' }))) return; await api.post('/api/tenants/my/plan', { planCode: el.dataset.code }); toast('Plan actualizado', 'good'); go('plan'); },
  'rep-go': (_f, _e, fd) => { S.rep = { from: fd.from, to: fd.to }; go('reportes'); },
  'sup-tab': (el) => { S.supTab = el.dataset.v; go('soporte'); },
  'tk-new': async () => { const v = await ask('Nuevo ticket de soporte', [{ name: 'subject', label: 'Asunto', required: true, max: 120 }, { name: 'category', label: 'Categoría', type: 'select', options: [{ value: 'CONSULTA', label: 'Consulta' }, { value: 'TECNICO', label: 'Problema técnico' }, { value: 'FACTURACION', label: 'Facturación' }, { value: 'PERSONALIZACION', label: 'Personalización' }] }, { name: 'body', label: 'Cuéntanos qué pasa', type: 'textarea', required: true, max: 4000 }], { submit: 'Enviar' }); if (!v) return; const t = await api.post('/api/support/tickets', v); toast('Ticket enviado', 'good'); await openTicket(t.id); go('soporte'); },
  'tk-open': (el) => openTicket(Number(el.dataset.id)),
  'tk-reply': async (f, _e, fd) => { await api.post(`/api/support/tickets/${f.dataset.id}/messages`, { body: fd.body }); await S.tkPaint(); },
});
