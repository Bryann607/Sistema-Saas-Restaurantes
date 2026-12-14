'use strict';
// Patrón Factory Method (RF05/RNF09): comprobantes internos de control, sin emisión SUNAT.
class ComprobanteFactory {
  create(order, totals) { throw new Error('ComprobanteFactory requiere crearComprobante'); }
  crearComprobante(order, totals) {
    const document = this.build(order, totals);
    return { ...document, tipoControl: 'INTERNO', sunat: false };
  }
}
class BoletaInternaFactory extends ComprobanteFactory {
  build(order, totals) { return { serie: 'B001', number: totals.number, type: 'BOLETA_INTERNA', subtotal: totals.subtotal, tax: totals.tax, total: totals.total, customer: totals.customerName }; }
}
class NotaVentaFactory extends ComprobanteFactory {
  build(order, totals) { return { serie: 'T001', number: totals.number, type: 'NOTA_VENTA', subtotal: totals.subtotal, tax: totals.tax, total: totals.total, customer: totals.customerName }; }
}
const createComprobanteFactory = (kind = 'BOLETA') => kind === 'NOTA_VENTA' ? new NotaVentaFactory() : new BoletaInternaFactory();
module.exports = { ComprobanteFactory, BoletaInternaFactory, NotaVentaFactory, createComprobanteFactory };
