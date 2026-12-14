'use strict';
const { E } = require('../../../packages/kit');
const { exceedances } = require('./plans');

const STATES = Object.freeze({
  ACTIVE: 'activa',
  EXPIRED: 'vencida',
  SUSPENDED: 'suspendida',
  CANCELLED: 'cancelada',
});

// Patrón DDD Aggregate (RF19/RNF11): Subscription coordina el plan, ciclo de vida y fila del tenant.
class Subscription {
  #row;
  #tenant;

  constructor(subscriptionRow, tenantRow) {
    this.#row = subscriptionRow ? { ...subscriptionRow } : null;
    this.#tenant = { ...tenantRow };
  }

  static create(subscriptionRow, tenantRow) {
    return new Subscription(subscriptionRow, tenantRow);
  }

  static fromRows(subscriptionRow, tenantRow) {
    return new Subscription(subscriptionRow, tenantRow);
  }

  get state() {
    if (this.#tenant.status === 'CANCELLED' || this.#row?.status === 'cancelada') return STATES.CANCELLED;
    if (this.#tenant.status === 'SUSPENDED') return STATES.SUSPENDED;
    if (['PAST_DUE', 'ENDED'].includes(this.#row?.status)) return STATES.EXPIRED;
    return STATES.ACTIVE;
  }

  assertCanChangePlan(plan, usage, { force = false } = {}) {
    if (plan.id === this.#tenant.plan_id || force) return;
    const over = exceedances(plan, usage);
    if (over.length) throw E.unprocessable(`Para pasar a ${plan.name} primero reduce: ${over.join(', ')}.`);
  }

  changePlan(plan, usage, options) {
    if (plan.id === this.#tenant.plan_id) return false;
    this.assertCanChangePlan(plan, usage, options);
    this.#tenant.plan_id = plan.id;
    if (this.#row) {
      this.#row.plan_id = plan.id;
      this.#row.amount = plan.price_monthly;
    }
    return true;
  }

  close() {
    if (this.#tenant.status === 'CANCELLED') throw E.conflict('El servicio ya está cerrado.');
    this.#tenant.status = 'CANCELLED';
    this.#tenant.suspend_reason = 'CIERRE_SOLICITADO';
    if (this.#row) this.#row.status = 'cancelada';
  }

  suspendForNonPayment() {
    this.#tenant.status = 'SUSPENDED';
    this.#tenant.suspend_reason = 'NO_PAGO';
    if (this.#row) this.#row.status = 'PAST_DUE';
  }

  end() {
    if (this.#row) this.#row.status = 'ENDED';
  }

  activateTenant() {
    if (this.#tenant.status !== 'CANCELLED') {
      this.#tenant.status = 'ACTIVE';
      this.#tenant.suspend_reason = null;
    }
  }

  toRows() {
    return {
      subscription: this.#row && { ...this.#row },
      tenant: { ...this.#tenant },
    };
  }
}

module.exports = { STATES, Subscription };
