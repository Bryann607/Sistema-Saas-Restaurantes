'use strict';
// Roles heredados del modelo Luxury + SUPERADMIN (dueño de la plataforma).
const ROLES = Object.freeze({
  SUPERADMIN: 'SUPERADMIN',
  ADMINISTRADOR: 'ADMINISTRADOR',
  ADMINISTRADOR_SUCURSAL: 'ADMINISTRADOR_SUCURSAL',
  GERENTE: 'GERENTE',
  JEFE_COCINA: 'JEFE_COCINA',
  COCINERO: 'COCINERO',
  MESERO: 'MESERO',
  CAJERO: 'CAJERO',
});
const STAFF_ROLES = Object.values(ROLES).filter((r) => r !== ROLES.SUPERADMIN);
const RANK = { GERENTE: 100, ADMINISTRADOR: 80, ADMINISTRADOR_SUCURSAL: 70, JEFE_COCINA: 60, COCINERO: 40, CAJERO: 40, MESERO: 20 };
const isStaffRole = (r) => STAFF_ROLES.includes(r);
module.exports = { ROLES, STAFF_ROLES, RANK, isStaffRole };
