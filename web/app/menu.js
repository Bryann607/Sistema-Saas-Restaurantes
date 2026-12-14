import { html, mount, createApi, applyTheme, money, initial, esc, dishPhoto } from '/shared/lib.js';

const slug = location.pathname.split('/')[2];
const api = createApi('x');
const root = document.getElementById('app');
let tenant; let menu; let selectedCategory = 'all';

function renderMenu() {
  const b = tenant.branding;
  const categories = menu.categories.filter((category) => category.dishes.length);
  const visibleCategories = selectedCategory === 'all' ? categories : categories.filter((category) => String(category.id) === selectedCategory);
  const dishes = visibleCategories.flatMap((category) => category.dishes.map((dish) => ({ ...dish, categoryName: category.name })));
  mount(root, html`
    <header class="menu-hero" style="${b.coverUrl ? `background-image:linear-gradient(180deg,color-mix(in srgb,var(--brand) 35%,transparent),color-mix(in srgb,var(--brand) 92%,#000)),url('${b.coverUrl.replace(/'/g, '%27')}')` : ''}">
      <div class="menu-hero-content">${b.logoUrl ? html`<img class="menu-logo" src="${b.logoUrl}" alt="">` : html`<div class="menu-logo menu-logo-mark">${initial(b.displayName)}</div>`}
        <p class="menu-eyebrow">Carta del restaurante</p><h1>${b.displayName}</h1>${b.tagline ? html`<p class="menu-tagline">${b.tagline}</p>` : ''}
      </div>
    </header>
    <main class="public-menu">
      <div class="public-menu-heading"><div><p class="menu-eyebrow">Preparado para disfrutar</p><h2>Nuestra carta</h2></div><span class="menu-count">${dishes.length} ${dishes.length === 1 ? 'platillo' : 'platillos'}</span></div>
      <div class="category-filters public-category-filters" role="group" aria-label="Filtrar carta por categoría">
        <button type="button" data-menu-category="all" aria-pressed="${selectedCategory === 'all'}">Todos</button>
        ${categories.map((category) => html`<button type="button" data-menu-category="${category.id}" aria-pressed="${selectedCategory === String(category.id)}">${category.name}</button>`)}
      </div>
      ${dishes.length ? html`<div class="public-dish-grid">${dishes.map((dish) => html`
        <article class="public-dish-card">
          <div class="dish-card-photo"><img src="${dishPhoto(dish)}" alt="${dish.name}" loading="lazy" referrerpolicy="no-referrer"></div>
          <div class="dish-card-content"><span class="public-dish-category">${dish.categoryName}</span><h3>${dish.name}</h3>
            ${dish.description ? html`<p class="dish-card-description">${dish.description}</p>` : ''}
            <div class="dish-card-footer"><b class="mono">${money(dish.price, menu.currencySymbol)}</b></div>
          </div>
        </article>`)}</div>` : html`<div class="empty">${selectedCategory === 'all' ? 'No hay platillos disponibles por el momento.' : 'No hay platillos en esta categoría.'}</div>`}
    </main>`);
}

root.addEventListener('click', (event) => {
  const button = event.target.closest('[data-menu-category]');
  if (!button || !root.contains(button)) return;
  selectedCategory = button.dataset.menuCategory;
  renderMenu();
});
root.addEventListener('error', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.matches('.dish-card-photo img')) return;
  const placeholder = document.createElement('span');
  placeholder.className = 'dish-card-placeholder';
  placeholder.setAttribute('aria-hidden', 'true');
  placeholder.textContent = '🍽️';
  image.replaceWith(placeholder);
}, true);

(async () => {
  const [tenantData, menuData] = await Promise.all([api.get(`/api/tenants/public/tenants/${slug}`), api.get(`/api/restaurant/public/${slug}/menu`)]);
  tenant = tenantData;
  menu = menuData;
  applyTheme(tenant.branding);
  document.title = `Carta · ${tenant.branding.displayName}`;
  renderMenu();
})().catch((error) => { root.innerHTML = `<div class="empty" style="margin:3rem auto;max-width:420px">${esc(error.message)}</div>`; });
