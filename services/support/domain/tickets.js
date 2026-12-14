'use strict';
const { E } = require('../../../packages/kit');
const STATUSES = ['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED'];
const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const CATEGORIES = ['TECNICO', 'FACTURACION', 'PERSONALIZACION', 'CONSULTA', 'OTRO'];
const NEXT = { OPEN: ['IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED'], IN_PROGRESS: ['WAITING_CUSTOMER', 'RESOLVED', 'CLOSED', 'OPEN'], WAITING_CUSTOMER: ['IN_PROGRESS', 'RESOLVED', 'CLOSED', 'OPEN'], RESOLVED: ['OPEN', 'CLOSED'], CLOSED: [] };
const assertTransition = (from, to) => { if (from !== to && !NEXT[from].includes(to)) throw E.unprocessable('Ese cambio de estado no es posible para el ticket.'); };
// Cuando el cliente responde, el ticket vuelve a la cola del equipo de soporte.
const statusAfterCustomerReply = (s) => (['WAITING_CUSTOMER', 'RESOLVED'].includes(s) ? 'OPEN' : s);
const statusAfterSupportReply = (s) => (s === 'OPEN' ? 'IN_PROGRESS' : s);
module.exports = { STATUSES, PRIORITIES, CATEGORIES, assertTransition, statusAfterCustomerReply, statusAfterSupportReply };
