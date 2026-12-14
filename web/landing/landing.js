import { html, raw, $, $$, mount, esc, createApi, bindActions, toast, money, debounce, applyTheme, PRESETS, themeOf, onColor, FEATURE_LABELS, limitText, initial } from '/shared/lib.js';

const api = createApi('adobo_landing');
const S = { plans: [], platform: null, planCode: 'PRO', step: 1, done: null, slugTouched: false, slugMsg: null,
  d: { name: '', slug: '', city: '', template: 'luxury', preset: 'moderno', primary: PRESETS.moderno.primary, accent: PRESETS.moderno.accent, tagline: '', ownerName: '', email: '', password: '' } };
const root = $('#root');

function setLandingTheme(theme) {
  const dark = theme === 'dark';
  document.body.dataset.theme = dark ? 'dark' : 'light';
  const button = $('#themeToggle');
  if (!button) return;
  button.setAttribute('aria-pressed', String(dark));
  button.setAttribute('aria-label', dark ? 'Activar tema claro' : 'Activar tema oscuro');
  $('.theme-icon', button).textContent = dark ? '☀' : '☾';
  $('.theme-label', button).textContent = dark ? 'Tema claro' : 'Tema oscuro';
}
setLandingTheme(localStorage.getItem('adobo_landing_theme') === 'dark' ? 'dark' : 'light');
$('#themeToggle').addEventListener('click', () => {
  const theme = document.body.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('adobo_landing_theme', theme);
  setLandingTheme(theme);
});

const previewCard = () => html`<div class="preview" data-preview>
  <div class="pv-top"><span class="logo-mark" data-pv="mark"></span><div><b data-pv="name"></b><small data-pv="tagline"></small></div></div>
  <div class="pv-body"><div class="ticket"><div class="row between"><b>Mesa 4</b><span class="pill">En cocina</span></div><div class="dashed"></div>
    <div class="pv-line"><span>2× Arroz chaufa especial</span><span class="mono">S/ 60.00</span></div><div class="pv-line"><span>1× Chicha morada</span><span class="mono">S/ 16.00</span></div>
    <div class="dashed"></div><div class="pv-line"><b>Total</b><b class="mono">S/ 76.00</b></div></div>
    <div class="row"><span class="btn primary grow" aria-hidden="true">Cobrar cuenta</span><span class="btn accent" aria-hidden="true">+ Agregar</span></div></div></div>`;

function paintPreview() {
  const d = S.d; const p = PRESETS[d.preset];
  const t = { ...themeOf(p), primaryColor: d.primary, accentColor: d.accent, onPrimary: onColor(d.primary), onAccent: onColor(d.accent) };
  $$('[data-preview]').forEach((el) => {
    el.style.setProperty('--brand', t.primaryColor); el.style.setProperty('--accent', t.accentColor); el.style.setProperty('--bg', t.surfaceColor); el.style.setProperty('--ink', t.textColor);
    el.style.setProperty('--on-brand', t.onPrimary); el.style.setProperty('--on-accent', t.onAccent);
    const f = { moderna: ['"Bricolage Grotesque","Segoe UI",sans-serif', '"Instrument Sans","Segoe UI",sans-serif'], clasica: ['Georgia,serif', 'Georgia,serif'], redondeada: ['"Trebuchet MS",sans-serif', '"Trebuchet MS",sans-serif'], editorial: ['"Iowan Old Style",Palatino,Georgia,serif', '"Instrument Sans","Segoe UI",sans-serif'] }[p.font];
    el.style.setProperty('--font-display', f[0]); el.style.setProperty('--font-body', f[1]);
    $('[data-pv=name]', el).textContent = d.name || 'Tu restaurante'; $('[data-pv=tagline]', el).textContent = d.tagline || 'Sabor de la casa'; $('[data-pv=mark]', el).textContent = initial(d.name || 'T');
  });
}
const chips = () => html`<div class="chips" role="group" aria-label="Estilo de marca">${Object.entries(PRESETS).map(([k, p]) => html`<button type="button" class="chip" data-act="preset" data-k="${k}" aria-pressed="${S.d.preset === k}"><span class="chip-swatch" aria-hidden="true"><i style="background:${p.primary}"></i><i style="background:${p.accent}"></i></span><span class="chip-label">${p.label}</span><span class="chip-check" aria-hidden="true">✓</span></button>`)}</div>`;

function render() {
  const pl = S.platform; const b = pl.brand;
  $('#brandName').textContent = b.name; $('#footName').textContent = `${b.name} · SaaS para restaurantes`; $('#brandMark').textContent = initial(b.name); document.title = `${b.name} · El sistema para tu restaurante`;
  $('#footContact').textContent = [b.supportEmail, b.supportPhone].filter(Boolean).join(' · ');
  applyTheme({ primaryColor: b.primaryColor, accentColor: b.accentColor, onPrimary: onColor(b.primaryColor), onAccent: onColor(b.accentColor) });
  const bn = $('#banner'); const a = pl.announcement; const m = pl.maintenance;
  mount(bn, m.enabled ? html`<div class="banner bad">${m.message}</div>` : a.enabled && a.text ? html`<div class="banner ${a.tone === 'warn' ? 'warn' : ''}">${a.text}</div>` : html``);
  const open = pl.signupsOpen;
  mount(root, html`
  <section class="hero"><div class="page">
    <div class="hero-copy">
      <span class="eyebrow"><i></i> Gestión de restaurantes, hecha para el día a día</span>
      <h1>${b.heroTitle}</h1><p class="lead">${b.heroSubtitle}</p>
      <div class="row wrap hero-actions"><a class="btn primary lg" href="${open ? '#crear' : '#planes'}">${open ? 'Empieza tu prueba' : 'Conoce los planes'}</a><a class="btn lg" href="#como-funciona">Descubre cómo funciona</a></div>
      <p class="hero-note">Un espacio para cada restaurante. Cada equipo entra con su propia dirección.</p>
      <a class="hero-personalize" href="#personaliza">Explora los estilos de marca <span aria-hidden="true">↓</span></a>
      <div class="hero-points"><span><b>01</b> Salón y pedidos</span><span><b>02</b> Cocina conectada</span><span><b>03</b> Caja ordenada</span></div>
    </div>
    <div class="hero-art"><img data-hero-photo src="https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&amp;fit=crop&amp;w=1400&amp;q=85" alt="Ensalada fresca presentada en un plato, fotografía de Unsplash">
      <div class="hero-order-card" role="group" aria-label="Ejemplo visual de una comanda"><div class="hero-order-top"><span><i></i> EJEMPLO DE COMANDA</span><small>AHORA</small></div><div class="hero-order-title"><b>Mesa 08</b><span>En preparación</span></div><div class="hero-order-line"><span>Arroz chaufa × 2</span><b>S/ 60.00</b></div><div class="hero-order-foot">● &nbsp; Cocina conectada</div></div>
      <a class="hero-photo-credit" href="https://unsplash.com/" target="_blank" rel="noopener noreferrer">Foto ilustrativa · Unsplash</a></div>
  </div></section>

  <section class="trust-strip" aria-label="Características principales"><div class="page"><span>Diseñado para coordinar</span><b>Salón</b><i></i><b>Cocina</b><i></i><b>Caja</b><i></i><b>Personal</b><i></i><b>Marca</b></div></section>

  <section class="brand-studio" id="personaliza"><div class="page">
    <div class="studio-copy"><span class="eyebrow"><i></i> Tu identidad, a tu manera</span><h2>Una marca propia desde el primer momento</h2><p>Prueba un nombre y un estilo visual. La vista previa se actualiza al instante.</p></div>
    <div class="lab">
      <div class="lab-head"><div><span class="lab-kicker">VISTA PREVIA</span><b>Tu restaurante, tu identidad</b></div><span class="live-dot">Personalizable</span></div>
      <label class="f preview-name"><span>Prueba el nombre de tu restaurante</span><input id="heroName" data-input="name" placeholder="Nombre de tu restaurante" autocomplete="off" maxlength="60" value="${S.d.name}"></label>
      <div class="preset-label">Elige un estilo</div>${chips()}<div class="preview-wrap">${previewCard()}</div>
    </div>
  </div></section>

  <section class="sec alt" id="como-funciona"><div class="page">
    <div class="section-heading"><span class="eyebrow"><i></i> Una operación conectada</span><h2>Del primer pedido al cierre de caja</h2><p class="muted">Cada área trabaja con la misma información para que el equipo sepa qué sigue.</p></div>
    <div class="steps">
      <article><span class="step-icon">01</span><h3>El equipo toma pedidos</h3><p>Registra consumos por mesa y gestiona pedidos para llevar. Delivery está disponible según el plan.</p></article>
      <article><span class="step-icon">02</span><h3>Cocina ve lo pendiente</h3><p>Las comandas avanzan por sus estados hasta quedar listas. Los productos de servicio directo siguen su flujo propio.</p></article>
      <article><span class="step-icon">03</span><h3>Caja mantiene el control</h3><p>Gestiona turnos, pagos divididos, vuelto y comprobantes internos con IGV.</p></article>
    </div>
  </div></section>

  <section class="sec feature-sec"><div class="page feature-grid">
    <div><span class="eyebrow"><i></i> SaaS multi-restaurante</span><h2>Tu negocio opera por separado. Tú mantienes el control.</h2><p class="muted">Cada restaurante tiene su propio acceso, equipo, información y configuración. Los planes determinan qué funciones y límites tiene habilitados.</p><a class="text-link" href="#planes">Compara los planes <span aria-hidden="true">→</span></a></div>
    <div class="feature-list">
      <article><span class="feature-mark">A</span><div><h3>Un acceso para cada local</h3><p>La dirección identifica el restaurante y carga su espacio de trabajo.</p></div></article>
      <article><span class="feature-mark">B</span><div><h3>Roles para cada función</h3><p>Administración, salón, cocina y caja trabajan con sus permisos correspondientes.</p></div></article>
      <article><span class="feature-mark">C</span><div><h3>Marca personalizable</h3><p>Nombre, colores y opciones visuales según el plan contratado.</p></div></article>
    </div>
  </div></section>

  <section class="sec pricing-sec" id="planes"><div class="page">
    <div class="section-heading"><span class="eyebrow"><i></i> Precios claros</span><h2>Elige el plan para tu etapa</h2><p class="muted">Empieza con ${pl.trialDays} días de prueba y selecciona las funciones que necesita tu operación.</p></div>
    <div class="plans">${S.plans.map((p) => html`<article class="card plan ${p.highlight ? 'hl' : ''}">${p.highlight ? html`<span class="tag">El más elegido</span>` : ''}
      <h3>${p.name}</h3><p class="muted small">${p.description}</p><div class="price">${money(p.priceMonthly)}<small> /mes</small></div>
      <ul><li class="lim">${limitText(p.limits.maxTables, 'mesas')}</li><li class="lim">${limitText(p.limits.maxStaff, 'cuentas de personal')}</li><li class="lim">${limitText(p.limits.maxDishes, 'platillos')}</li>
      ${p.features.map((f) => html`<li>${FEATURE_LABELS[f] || f}</li>`)}</ul>
      <button class="btn ${p.highlight ? 'primary' : ''}" data-act="pick-plan" data-code="${p.code}" ${open ? '' : 'disabled'}>${open ? `Elegir ${p.name}` : 'Registros pausados'}</button></article>`)}</div>
    <p class="pricing-note" id="planChoiceNotice" aria-live="polite">¿No sabes cuál elegir? Puedes revisar las funciones incluidas antes de crear tu cuenta.</p>
  </div></section>

  <section class="sec alt" id="crear"><div class="page signup-section">
    <div class="section-heading"><span class="eyebrow"><i></i> Empieza aquí</span><h2>${open ? 'Configura tu restaurante en pocos pasos' : 'Los registros están pausados por el momento'}</h2>
      <p class="muted">${open ? 'Selecciona un plan, define la identidad de tu local y crea tu cuenta de administración.' : 'Vuelve más tarde para crear una cuenta.'}</p></div>
    <div id="wizardHost"></div></div></section>

  <section class="sec login-sec" id="entrar"><div class="page"><div class="section-heading"><span class="eyebrow"><i></i> Acceso al sistema</span><h2>¿Ya tienes una cuenta?</h2><p class="muted">Elige el acceso correspondiente a tu cuenta.</p></div>
    <div class="plans">
      <article class="card login-card"><span class="login-icon">01</span><h3>Dueño de la plataforma</h3><p class="muted">Entra al panel de superadmin para gestionar AdoboSaas, sus planes y los restaurantes registrados.</p><a class="btn primary" href="/admin">Acceder como superadmin <span aria-hidden="true">→</span></a></article>
      <article class="card login-card"><span class="login-icon">02</span><h3>Administrador y equipo</h3><p class="muted">Cada restaurante inicia sesión desde su propia dirección. El administrador crea y gestiona las cuentas de su personal.</p>
        <form class="col" data-submit="go-login"><label class="f"><span class="hint">Nombre o identificador del restaurante</span><div class="row slug-field"><span class="slug-prefix">/app/</span><input name="slug" required pattern="(?:[a-z0-9]|-){3,30}" placeholder="mi-restaurante" autocomplete="url"></div></label><button class="btn primary" type="submit">Continuar a mi restaurante <span aria-hidden="true">→</span></button></form></article>
    </div></div></section>`);
  renderWizard(); paintPreview();
}

function renderWizard() {
  const host = $('#wizardHost'); if (!host) return; const d = S.d; const plan = S.plans.find((p) => p.code === S.planCode);
  if (S.done) {
    return mount(host, html`<div class="card success"><div class="big">🎉</div><h2>¡${S.done.tenant.name} ya está en marcha!</h2>
      <p>Tu prueba gratuita termina el <b>${new Date(S.done.trialEndsAt).toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })}</b>. Entra con el correo y la contraseña que acabas de crear.</p>
      <p class="mono">${location.origin}${S.done.loginPath}</p><a class="btn primary lg" href="${S.done.loginPath}">Entrar a mi restaurante</a></div>`);
  }
  const stepper = html`<div class="stepper">${['Plan', 'Tu restaurante y marca', 'Tu cuenta'].map((t, i) => html`<span class="${S.step === i + 1 ? 'on' : S.step > i + 1 ? 'done' : ''}">${i + 1}. ${t}</span>`)}</div>`;
  let body;
  if (S.step === 1) body = html`<div class="radio-cards">${S.plans.map((p) => html`<label class="rc"><input type="radio" name="plan" value="${p.code}" data-change="plan" ${p.code === S.planCode ? 'checked' : ''}><b>${p.name} · ${money(p.priceMonthly)}/mes</b><span class="muted small">${p.description}</span></label>`)}</div>
    <div class="row right" style="margin-top:1rem"><button class="btn primary" data-act="next">Continuar</button></div>`;
  if (S.step === 2) body = html`<form data-submit="step2" class="col">
      <div class="grid g2"><label class="f">Nombre del restaurante<input name="name" data-input="name" required minlength="2" maxlength="60" value="${d.name}" autocomplete="off"></label>
      <label class="f">Dirección web<div class="row"><span class="muted mono small">/app/</span><input name="slug" data-input="slug" required maxlength="30" value="${d.slug}" autocomplete="off"></div><span class="hint" id="slugMsg"></span></label></div>
      <div class="grid g2"><label class="f">Ciudad<input name="city" data-input="city" maxlength="60" value="${d.city}"></label><label class="f">Eslogan (opcional)<input name="tagline" data-input="tagline" maxlength="100" value="${d.tagline}" placeholder="Sabor de la casa"></label></div>
      <div><b class="small">Estilo de marca</b><div style="margin-top:.4rem">${chips()}</div></div>
      <div class="grid g2"><label class="f">Color principal<input type="color" name="primary" data-input="primary" value="${d.primary}"></label><label class="f">Color de acento<input type="color" name="accent" data-input="accent" value="${d.accent}"></label></div>
      <div><b class="small">¿Con qué carta quieres empezar?</b><div class="radio-cards" style="margin-top:.4rem"><label class="rc"><input type="radio" name="template" value="luxury" data-change="template" ${d.template === 'luxury' ? 'checked' : ''}><b>Base Luxury</b><span class="muted small">Carta de ejemplo, 8 mesas y métodos de pago listos.</span></label>
      <label class="rc"><input type="radio" name="template" value="vacia" data-change="template" ${d.template === 'vacia' ? 'checked' : ''}><b>Vacía</b><span class="muted small">Solo métodos de pago; tú cargas todo.</span></label></div></div>
      <div class="row between"><button type="button" class="btn" data-act="back">Atrás</button><button class="btn primary" type="submit">Continuar</button></div></form>`;
  if (S.step === 3) body = html`<form data-submit="register" class="col">
      <label class="f">Tu nombre<input name="ownerName" required minlength="2" maxlength="80" value="${d.ownerName}" autocomplete="name"></label>
      <label class="f">Correo<input type="email" name="email" required value="${d.email}" autocomplete="email"></label>
      <label class="f">Contraseña<input type="password" name="password" required minlength="8" autocomplete="new-password"><span class="hint">Mínimo 8 caracteres, con letras y números.</span></label>
      <p class="small muted">Plan <b>${plan?.name}</b> · ${money(plan?.priceMonthly)}/mes después de la prueba. Sin tarjeta ahora.</p>
      <div class="row between"><button type="button" class="btn" data-act="back">Atrás</button><button class="btn primary lg" type="submit">Crear mi restaurante</button></div></form>`;
  mount(host, html`<div class="wizard"><div class="card">${stepper}${body}</div><div>${previewCard()}<p class="muted small" style="margin-top:.6rem;text-align:center">Vista previa de cómo verá tu equipo el sistema.</p></div></div>`);
  paintPreview(); if (S.step === 2) setSlugMsg();
}
const setSlugMsg = () => { const el = $('#slugMsg'); if (!el || !S.slugMsg) return; el.className = S.slugMsg.ok ? 'ok-msg' : 'bad-msg'; el.textContent = S.slugMsg.text; };
const checkSlug = debounce(async () => {
  const s = S.d.slug; if (!s) { S.slugMsg = null; return; }
  const r = await api.get(`/api/tenants/public/slug-available/${encodeURIComponent(s)}`).catch(() => null); if (!r || s !== S.d.slug) return;
  S.slugMsg = r.available ? { ok: true, text: '✓ Disponible' } : { ok: false, text: r.reason || 'Esa dirección ya está en uso' }; setSlugMsg();
});
const suggest = debounce(async () => { if (S.slugTouched) return; const r = await api.get(`/api/tenants/public/suggest-slug?name=${encodeURIComponent(S.d.name)}`).catch(() => null); if (!r || S.slugTouched) return; S.d.slug = r.slug; const i = $('[name=slug]'); if (i) i.value = r.slug; checkSlug(); }, 300);

bindActions({
  preset: (el) => { const k = el.dataset.k; S.d.preset = k; S.d.primary = PRESETS[k].primary; S.d.accent = PRESETS[k].accent; $$('.chip').forEach((c) => c.setAttribute('aria-pressed', c.dataset.k === k)); $$('[name=primary]').forEach((i) => { i.value = S.d.primary; }); $$('[name=accent]').forEach((i) => { i.value = S.d.accent; }); paintPreview(); },
  name: (el) => { S.d.name = el.value; $$('[name=name]').forEach((i) => { if (i !== el) i.value = el.value; }); const h = $('#heroName'); if (h && h !== el) h.value = el.value; paintPreview(); suggest(); },
  slug: (el) => { S.slugTouched = true; S.d.slug = el.value.toLowerCase().replace(/[^a-z0-9-]/g, ''); el.value = S.d.slug; checkSlug(); },
  city: (el) => { S.d.city = el.value; }, tagline: (el) => { S.d.tagline = el.value; paintPreview(); },
  primary: (el) => { S.d.primary = el.value; paintPreview(); }, accent: (el) => { S.d.accent = el.value; paintPreview(); },
  template: (el) => { S.d.template = el.value; }, plan: (el) => { S.planCode = el.value; },
  'pick-plan': (el) => {
    S.planCode = el.dataset.code; S.step = 2; renderWizard();
    const plan = S.plans.find((p) => p.code === S.planCode);
    const notice = $('#planChoiceNotice');
    if (notice) notice.textContent = `Plan ${plan?.name || S.planCode} seleccionado. El formulario del paso 2 está listo en “Crear mi restaurante”; la página no se desplazó.`;
  },
  next: () => { S.step = 2; renderWizard(); }, back: () => { S.step--; renderWizard(); },
  step2: async () => { const r = await api.get(`/api/tenants/public/slug-available/${encodeURIComponent(S.d.slug)}`); if (!r.available) { S.slugMsg = { ok: false, text: r.reason || 'Esa dirección ya está en uso' }; setSlugMsg(); return toast(S.slugMsg.text, 'bad'); } S.step = 3; renderWizard(); },
  register: async (_f, _e, fd) => {
    Object.assign(S.d, { ownerName: fd.ownerName, email: fd.email });
    const d = S.d;
    S.done = await api.post('/api/tenants/public/register', { planCode: S.planCode, template: d.template, restaurant: { name: d.name, slug: d.slug, city: d.city || undefined }, owner: { name: fd.ownerName, email: fd.email, password: fd.password }, branding: { themePreset: d.preset, primaryColor: d.primary, accentColor: d.accent, displayName: d.name, tagline: d.tagline || undefined } });
    renderWizard();
  },
  'go-login': (_f, _e, fd) => { location.href = `/app/${fd.slug}`; },
});

function setHeroPhotoFallback() {
  const image = $('[data-hero-photo]');
  const credit = $('.hero-photo-credit');
  if (!image || !credit) return;
  image.addEventListener('error', () => {
    if (image.dataset.fallbackApplied) return;
    image.dataset.fallbackApplied = 'true';
    image.closest('.hero-art')?.classList.add('is-fallback');
    image.src = '/landing/hero-plate.svg';
    credit.textContent = 'Ilustración local';
    credit.href = '/landing/hero-plate.svg';
  }, { once: true });
}

(async () => {
  const [platform, plans] = await Promise.all([api.get('/api/tenants/public/platform'), api.get('/api/tenants/public/plans')]);
  S.platform = platform; S.plans = plans; S.planCode = plans.find((p) => p.highlight)?.code || plans[0]?.code;
  render();
  setHeroPhotoFallback();
})().catch((e) => { root.innerHTML = `<div class="page" style="padding:4rem 0"><div class="empty">No pudimos cargar la página: ${esc(e.message)}</div></div>`; });
