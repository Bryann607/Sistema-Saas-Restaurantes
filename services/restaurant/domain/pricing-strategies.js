'use strict';
// Patrón Strategy (RF04/RNF07): descuentos y propinas son intercambiables y no mutan ventas históricas.
const { E } = require('../../../packages/kit');

class DescuentoStrategy {
  calcular(subtotalCents, config = {}) {
    const kind = config.type || 'NINGUNO';
    if (kind === 'PORCENTAJE') {
      const p = Number(config.value || 0);
      if (p < 0 || p > 100) throw E.badRequest('El descuento porcentual debe estar entre 0 y 100.');
      return Math.round(subtotalCents * p / 100);
    }
    if (kind === 'MONTO_FIJO') {
      const m = Math.round(Number(config.value || 0) * 100);
      if (m < 0) throw E.badRequest('El monto fijo no puede ser negativo.');
      return Math.min(subtotalCents, m);
    }
    return 0;
  }
}
class PropinaStrategy {
  calcular(subtotalCents, config = {}) {
    const kind = config.type || 'NINGUNA';
    if (kind === 'PORCENTAJE') return Math.round(subtotalCents * Math.max(0, Number(config.value || 0)) / 100);
    if (kind === 'MONTO') return Math.max(0, Math.round(Number(config.value || 0) * 100));
    return 0;
  }
}
module.exports = { DescuentoStrategy, PropinaStrategy };
