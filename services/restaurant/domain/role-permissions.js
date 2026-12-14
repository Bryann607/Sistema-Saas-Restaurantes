'use strict';
// Patrón SOLID/OCP (RF02/RNF07): permisos declarativos por acción y rol.
// Agregar un rol solo requiere declarar una entrada aquí, no cambiar assertCanAdvance/Cancel.
const ROLE_ACTIONS = Object.freeze({
  ADMINISTRADOR: ['PREPARATION_ADVANCE', 'PREPARATION_CANCEL', 'APPLY_DISCOUNT', 'OPEN_SHIFT', 'CLOSE_SHIFT'],
  GERENTE: ['PREPARATION_ADVANCE', 'PREPARATION_CANCEL', 'APPLY_DISCOUNT', 'OPEN_SHIFT', 'CLOSE_SHIFT'],
  JEFE_COCINA: ['PREPARATION_ADVANCE'],
  COCINERO: ['PREPARATION_ADVANCE'],
  MESERO: ['PREPARATION_DELIVER', 'PREPARATION_CANCEL_OWN_UNSTARTED'],
  CAJERO: ['TAKE_PAYMENT'],
});

const can = (role, action) => (ROLE_ACTIONS[role] || []).includes(action);
module.exports = { ROLE_ACTIONS, can };
