'use strict';
// Ajustes editables de la plataforma por el superadmin (diseño de la landing, avisos, trial, etc.).
const DEFAULT_SETTINGS = {
  brand: { name: 'AdoboSaas', primaryColor: '#7b2d1d', accentColor: '#e8a317', heroTitle: 'Tu restaurante, en marcha desde hoy', heroSubtitle: 'Salón, cocina y caja conectados, con la marca de tu local. Prueba 14 días sin tarjeta.', supportEmail: 'soporte@adobosaas.pe', supportPhone: '' },
  announcement: { enabled: false, text: '', tone: 'info' },
  maintenance: { enabled: false, message: 'Estamos haciendo mejoras. Volvemos en unos minutos.' },
  trialDays: 14, graceDays: 3, signupsOpen: true,
};
const PUBLIC_KEYS = ['brand', 'announcement', 'maintenance', 'signupsOpen', 'trialDays'];
module.exports = { DEFAULT_SETTINGS, PUBLIC_KEYS };
