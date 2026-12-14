// Tema claro/oscuro compartido por el superadmin y los restaurantes.
// La preferencia se guarda en localStorage; el atributo data-theme de <html> lo lee el CSS.
import { html, raw } from '/shared/lib.js';

const KEY = 'adobo_theme';
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
export function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem(KEY, theme); } catch { /* modo privado: solo para esta sesión */ }
  document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
    b.setAttribute('aria-pressed', String(theme === 'dark'));
    b.setAttribute('aria-label', theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro');
    b.title = theme === 'dark' ? 'Tema claro' : 'Tema oscuro';
  });
}
// Por defecto es claro (como siempre); una vez elegido, se recuerda.
document.documentElement.dataset.theme = read() === 'dark' ? 'dark' : 'light';
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-theme-toggle]')) setTheme(currentTheme() === 'dark' ? 'light' : 'dark');
});

const sun = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>';
const moon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>';
// Botón de interruptor: muestra el sol en tema oscuro (para volver a claro) y la luna en claro.
export const themeToggle = () => {
  const dark = currentTheme() === 'dark';
  return html`<button type="button" class="theme-toggle" data-theme-toggle aria-pressed="${dark}" aria-label="${dark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}" title="${dark ? 'Tema claro' : 'Tema oscuro'}"><span class="tt-moon">${raw(moon)}</span><span class="tt-sun">${raw(sun)}</span></button>`;
};
