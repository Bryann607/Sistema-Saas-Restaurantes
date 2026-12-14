'use strict';
// Patrón State (RF02/RNF07): las dimensiones de preparación y pago son independientes.
// La transición de pago nunca modifica el estado ni el historial de preparación.
const { E } = require('../../../packages/kit');
const permissions = require('./role-permissions');

const LINE = Object.freeze({
  PENDIENTE: 'PENDIENTE',
  EN_PREPARACION: 'EN_PREPARACION',
  LISTO: 'LISTO',
  ENTREGADO: 'ENTREGADO',
  CANCELADO: 'CANCELADO',
});

// Patrón State (RF02/RNF07): cada estado de línea define sus avances y anulaciones válidos.
class LinePreparationState {
  constructor(value) { this.value = value; }

  advance() { throw E.conflict('Ese producto ya no tiene más pasos.'); }

  cancel(user, order, line) {
    if (['PAGADO', 'CANCELADO', 'POR_COBRAR'].includes(order.status) || order.bill_requested) throw E.conflict('La cuenta ya está cerrada o en cobro.');
    if (this.value === LINE.CANCELADO) throw E.conflict('Ese producto ya está anulado.');
    if (this.value === LINE.ENTREGADO) throw E.conflict('Un producto entregado no se puede anular.');
    if (permissions.can(user.role, 'PREPARATION_CANCEL') || this.canWaiterCancel(user, order, line)) return new CancelledLineState();
    throw E.forbidden('Cocina ya empezó este plato: solo Administración o Gerencia puede anularlo.');
  }

  canWaiterCancel() { return false; }
}

class PendingLineState extends LinePreparationState {
  constructor() { super(LINE.PENDIENTE); }

  advance(user, order, line) {
    if (line.station === 'DIRECTO') throw E.conflict('Los productos de servicio directo no pasan por cocina.');
    if (!permissions.can(user.role, 'PREPARATION_ADVANCE')) throw E.forbidden('Solo cocina puede cambiar la preparación.');
    return new InPreparationLineState();
  }

  canWaiterCancel(user, order) {
    return user.role === 'MESERO' && order.waiter_id === String(user.sub);
  }
}

class InPreparationLineState extends LinePreparationState {
  constructor() { super(LINE.EN_PREPARACION); }

  advance(user) {
    if (!permissions.can(user.role, 'PREPARATION_ADVANCE')) throw E.forbidden('Solo cocina puede cambiar la preparación.');
    return new ReadyLineState();
  }
}

class ReadyLineState extends LinePreparationState {
  constructor() { super(LINE.LISTO); }

  advance(user, order) {
    if (!permissions.can(user.role, 'PREPARATION_DELIVER') || order.waiter_id !== String(user.sub)) throw E.forbidden('Solo el mesero responsable confirma la entrega.');
    return new DeliveredLineState();
  }

  canWaiterCancel(user, order, line) {
    return user.role === 'MESERO' && order.waiter_id === String(user.sub) && line.station === 'DIRECTO';
  }
}

class DeliveredLineState extends LinePreparationState {
  constructor() { super(LINE.ENTREGADO); }
}

class CancelledLineState extends LinePreparationState {
  constructor() { super(LINE.CANCELADO); }
}

const LINE_STATE_TYPES = Object.freeze({
  [LINE.PENDIENTE]: PendingLineState,
  [LINE.EN_PREPARACION]: InPreparationLineState,
  [LINE.LISTO]: ReadyLineState,
  [LINE.ENTREGADO]: DeliveredLineState,
  [LINE.CANCELADO]: CancelledLineState,
});

const createLineState = (value) => {
  const StateType = LINE_STATE_TYPES[value];
  if (!StateType) throw E.conflict('Estado de preparación inválido.');
  return new StateType();
};

class PaymentState {
  static STATES = ['PENDIENTE', 'PARCIAL', 'PAGADO', 'ANULADO'];
  constructor(value = 'PENDIENTE') {
    if (!PaymentState.STATES.includes(value)) throw E.conflict('Estado de pago inválido.');
    this.value = value;
  }
  afterPayment(remainingCents, paidCents) {
    if (paidCents <= 0) return this.value;
    this.value = remainingCents === 0 ? 'PAGADO' : 'PARCIAL';
    return this.value;
  }
  annul() { this.value = 'ANULADO'; return this.value; }
}

module.exports = {
  PaymentState,
  LINE,
  LinePreparationState,
  PendingLineState,
  InPreparationLineState,
  ReadyLineState,
  DeliveredLineState,
  CancelledLineState,
  createLineState,
};
