'use strict';
const { E, v } = require('../../../packages/kit');
// Presets de marca. "oriental" reproduce la paleta del modelo Luxury.
const PRESETS = {
  oriental: { label: 'Oriental (Luxury)', primary: '#8f3d37', accent: '#d8a854', surface: '#fbf8f3', text: '#282624', font: 'editorial' },
  clasico: { label: 'Clásico', primary: '#7a1f2b', accent: '#c9a227', surface: '#faf6ef', text: '#2b2118', font: 'editorial' },
  moderno: { label: 'Moderno', primary: '#2563eb', accent: '#22c3a6', surface: '#f4f7fb', text: '#172034', font: 'moderna' },
  campestre: { label: 'Campestre', primary: '#2f6b3a', accent: '#d98e04', surface: '#f2f5ec', text: '#1f2a1c', font: 'redondeada' },
  noche: { label: 'Noche', primary: '#e9b44c', accent: '#d1495b', surface: '#1b1a1f', text: '#f4f1ea', font: 'moderna' },
};
const FONTS = ['moderna', 'clasica', 'redondeada', 'editorial'];
const BASIC_FIELDS = ['displayName', 'tagline', 'logoUrl', 'primaryColor', 'accentColor', 'themePreset', 'taxRate', 'currencySymbol'];
const ADVANCED_FIELDS = ['coverUrl', 'surfaceColor', 'textColor', 'fontKey', 'welcomeMessage', 'timezone', 'modules'];

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// Color de texto legible sobre un fondo de marca (evita botones ilegibles).
const onColor = (bg) => (contrast(bg, '#ffffff') >= contrast(bg, '#1d1e23') ? '#ffffff' : '#1d1e23');

const defaults = (name, presetKey = 'oriental') => {
  const p = PRESETS[presetKey] || PRESETS.oriental;
  return { display_name: name, tagline: null, logo_url: null, cover_url: null, theme_preset: presetKey in PRESETS ? presetKey : 'oriental',
    primary_color: p.primary, accent_color: p.accent, surface_color: p.surface, text_color: p.text, font_key: p.font,
    currency_symbol: 'S/', tax_rate: 0.18, welcome_message: null, timezone: 'America/Lima', modules: { takeaway: true } };
};

// Convierte el payload del cliente en columnas, aplicando validación y límites del plan.
const applyPatch = (current, patch, features, { force = false } = {}) => {
  const out = {};
  const hasAdv = force || features.includes('branding_advanced');
  const blocked = Object.keys(patch).filter((k) => ADVANCED_FIELDS.includes(k) && !hasAdv);
  if (blocked.length) throw E.planLimit('Esas opciones de marca (portada, tipografía, mensajes y colores de fondo) están en el plan Pro o superior.');
  const unknown = Object.keys(patch).filter((k) => ![...BASIC_FIELDS, ...ADVANCED_FIELDS].includes(k));
  if (unknown.length) throw E.badRequest(`Campos desconocidos: ${unknown.join(', ')}.`);
  if ('themePreset' in patch) {
    const key = v.oneOf(patch.themePreset, 'El estilo', Object.keys(PRESETS));
    out.theme_preset = key;
    if (!('primaryColor' in patch)) out.primary_color = PRESETS[key].primary;
    if (!('accentColor' in patch)) out.accent_color = PRESETS[key].accent;
    if (hasAdv) { if (!('surfaceColor' in patch)) out.surface_color = PRESETS[key].surface; if (!('textColor' in patch)) out.text_color = PRESETS[key].text; if (!('fontKey' in patch)) out.font_key = PRESETS[key].font; }
  }
  if ('displayName' in patch) out.display_name = v.str(patch.displayName, 'El nombre del restaurante', { min: 2, max: 60 });
  if ('tagline' in patch) out.tagline = v.str(patch.tagline, 'El eslogan', { max: 100, optional: true });
  if ('logoUrl' in patch) out.logo_url = v.url(patch.logoUrl, 'El logo');
  if ('coverUrl' in patch) out.cover_url = v.url(patch.coverUrl, 'La portada');
  if ('primaryColor' in patch) out.primary_color = v.hex(patch.primaryColor, 'El color principal');
  if ('accentColor' in patch) out.accent_color = v.hex(patch.accentColor, 'El color de acento');
  if ('surfaceColor' in patch) out.surface_color = v.hex(patch.surfaceColor, 'El color de fondo');
  if ('textColor' in patch) out.text_color = v.hex(patch.textColor, 'El color del texto');
  if ('fontKey' in patch) out.font_key = v.oneOf(patch.fontKey, 'La tipografía', FONTS);
  if ('currencySymbol' in patch) out.currency_symbol = v.str(patch.currencySymbol, 'El símbolo de moneda', { max: 4 });
  if ('taxRate' in patch) out.tax_rate = v.num(patch.taxRate, 'El impuesto', { min: 0, max: 0.3 });
  if ('welcomeMessage' in patch) out.welcome_message = v.str(patch.welcomeMessage, 'El mensaje de bienvenida', { max: 160, optional: true });
  if ('timezone' in patch) out.timezone = v.str(patch.timezone, 'La zona horaria', { max: 40 });
  if ('modules' in patch) {
    const m = patch.modules || {};
    out.modules = { takeaway: !!m.takeaway };
  }
  const merged = { ...current, ...out };
  if (contrast(merged.primary_color, merged.surface_color) < 1.6 && merged.theme_preset !== 'noche')
    throw E.unprocessable('El color principal casi no se distingue del fondo. Elige un color con más contraste.');
  return out;
};
const toPublic = (b) => b && ({
  displayName: b.display_name, tagline: b.tagline, logoUrl: b.logo_url, coverUrl: b.cover_url, themePreset: b.theme_preset,
  primaryColor: b.primary_color, accentColor: b.accent_color, surfaceColor: b.surface_color, textColor: b.text_color,
  onPrimary: onColor(b.primary_color), onAccent: onColor(b.accent_color), fontKey: b.font_key,
  currencySymbol: b.currency_symbol, taxRate: Number(b.tax_rate), welcomeMessage: b.welcome_message, timezone: b.timezone, modules: b.modules,
});
module.exports = { PRESETS, FONTS, defaults, applyPatch, toPublic, onColor, contrast };
