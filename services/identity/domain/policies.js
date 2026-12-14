'use strict';
const { E } = require('../../../packages/kit');
const { ROLES, isStaffRole } = require('./roles');

const MAX_FAILURES = 4;          // al 4.º intento fallido se bloquea (igual que Luxury)
const WARN_AT = 3;               // al 3.º se avisa
const LOCK_MINUTES = 15;

const assertPasswordPolicy = (p) => {
  if (typeof p !== 'string' || p.length < 8 || p.length > 100 || !/[A-Za-z]/.test(p) || !/\d/.test(p))
    throw E.badRequest('La contraseña debe tener al menos 8 caracteres, con letras y números.');
};

// Qué le pasa a un contador de intentos tras un fallo.
const registerFailure = (state, now) => {
  const failures = (state?.failures || 0) + 1;
  const locked = failures >= MAX_FAILURES;
  return {
    failures: locked ? 0 : failures,
    lockedUntil: locked ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null,
    warn: !locked && failures === WARN_AT,
    locked,
  };
};
const minutesLeft = (lockedUntil, now) => Math.max(1, Math.ceil((new Date(lockedUntil) - now) / 60_000));

// Reglas para gestionar personal dentro de un restaurante.
const assertCanManageStaff = (actor, target) => {
  if (![ROLES.ADMINISTRADOR, ROLES.SUPERADMIN].includes(actor.role)) throw E.forbidden('Solo Administración general puede gestionar al personal.');
  if (target && target.is_owner && actor.role !== ROLES.SUPERADMIN && Number(actor.sub) !== target.id)
    throw E.forbidden('La cuenta del dueño solo la puede modificar el propio dueño.');
};
const assertValidStaffRole = (role) => { if (!isStaffRole(role)) throw E.badRequest('Ese rol no existe.'); };

module.exports = { assertPasswordPolicy, registerFailure, minutesLeft, assertCanManageStaff, assertValidStaffRole, WARN_AT, MAX_FAILURES, LOCK_MINUTES };
