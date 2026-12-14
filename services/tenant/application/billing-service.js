'use strict';
const { E } = require('../../../packages/kit');
const T = require('../domain/tenant');
const { Subscription } = require('../domain/subscription');

// Facturación: ciclo de cobro, pagos (pasarela SIMULADA) y suspensión por falta de pago.
class BillingService {
  constructor(d) { Object.assign(this, d); }
  now() { return this.clock().toISOString(); }

  async #ensurePending(tenant, plan, sub, dueAt, concept) {
    const existing = await this.invoices.pendingFor(tenant.id);
    if (existing) return { invoice: existing, created: false };
    const id = await this.invoices.insert({ tenant_id: tenant.id, subscription_id: sub?.id, concept, amount: plan.price_monthly, currency: plan.currency, issued_at: this.now(), due_at: dueAt });
    return { invoice: await this.invoices.byId(id), created: true };
  }

  // Se ejecuta cada minuto y a demanda desde el panel de superadmin.
  async runCycle(asOf) {
    const now = asOf ? new Date(asOf) : this.clock();
    const { graceDays } = await this.settings.all();
    const summary = { invoicesCreated: 0, suspended: 0 };
    for (const t of await this.tenants.list()) {
      if (!T.ACTIVE_STATUSES.includes(t.status)) continue;
      const sub = await this.subs.current(t.id);
      const plan = await this.plans.byId(t.plan_id);
      const renewal = t.status === 'TRIAL' ? t.trial_ends_at : sub?.period_end;
      if (!renewal || now < new Date(renewal)) continue;
      const { created, invoice } = await this.#ensurePending(t, plan, sub, T.addDays(renewal, graceDays), t.status === 'TRIAL' ? `Primera mensualidad · plan ${plan.name}` : `Renovación mensual · plan ${plan.name}`);
      if (created) { summary.invoicesCreated++; this.events.publish('invoice.issued', { tenantId: t.id, data: { number: invoice.number } }); }
      if (now > new Date(invoice.due_at)) {
        const aggregate = Subscription.fromRows(sub, t);
        aggregate.suspendForNonPayment();
        const rows = aggregate.toRows();
        await this.tenants.update(t.id, { status: rows.tenant.status, suspend_reason: rows.tenant.suspend_reason }, now.toISOString());
        if (rows.subscription) await this.subs.update(rows.subscription.id, { status: rows.subscription.status });
        summary.suspended++;
        this.events.publish('tenant.status_changed', { tenantId: t.id, data: { to: 'SUSPENDED', reason: 'NO_PAGO' } });
      }
    }
    return summary;
  }

  async #settle(invoice, { method, reference, actor }) {
    if (invoice.status !== 'PENDING') throw E.conflict('Esa factura ya no está pendiente.');
    const now = this.now();
    const t = await this.tenants.byId(invoice.tenant_id);
    const plan = await this.plans.byId(t.plan_id);
    const prev = await this.subs.current(t.id);
    const renewingOnTime = prev?.status === 'ACTIVE' && new Date(prev.period_end) > new Date(now);
    const start = renewingOnTime ? prev.period_end : now;
    const aggregate = Subscription.fromRows(prev, t);
    aggregate.end();
    aggregate.activateTenant();
    const rows = aggregate.toRows();
    await this.tenants.db.tx(async () => {
      await this.invoices.update(invoice.id, { status: 'PAID', paid_at: now, method, reference: reference || null });
      if (rows.subscription) await this.subs.update(rows.subscription.id, { status: rows.subscription.status });
      const subId = await this.subs.insert({ tenant_id: t.id, plan_id: plan.id, status: 'ACTIVE', period_start: start, period_end: T.addMonths(start, 1), amount: plan.price_monthly, currency: plan.currency, created_at: now });
      await this.invoices.update(invoice.id, { subscription_id: subId });
      if (rows.tenant.status !== t.status || rows.tenant.suspend_reason !== t.suspend_reason) await this.tenants.update(t.id, { status: rows.tenant.status, suspend_reason: rows.tenant.suspend_reason }, now);
    });
    this.events.publish('invoice.paid', { tenantId: t.id, actor, data: { number: invoice.number, method } });
    return this.invoices.byId(invoice.id);
  }

  // El dueño paga (simulado): usa la factura pendiente o genera una nueva con el precio del plan.
  async payNow(tenantId, { method, reference, actor }) {
    const t = await this.tenants.byId(tenantId);
    const plan = await this.plans.byId(t.plan_id);
    const sub = await this.subs.current(tenantId);
    const { invoice } = await this.#ensurePending(t, plan, sub, T.addDays(this.now(), 3), `Mensualidad · plan ${plan.name}`);
    return this.#settle(invoice, { method, reference: reference || `SIM-${Date.now()}`, actor });
  }
  async markPaid(invoiceId, { method, reference, actor }) {
    const invoice = await this.invoices.byId(invoiceId);
    if (!invoice) throw E.notFound('Factura no encontrada.');
    return this.#settle(invoice, { method, reference, actor });
  }
  async voidInvoice(invoiceId, actor) {
    const inv = await this.invoices.byId(invoiceId);
    if (!inv) throw E.notFound('Factura no encontrada.');
    if (inv.status !== 'PENDING') throw E.conflict('Solo se anulan facturas pendientes.');
    await this.invoices.update(inv.id, { status: 'VOID' });
    this.events.publish('invoice.voided', { tenantId: inv.tenant_id, actor, data: { number: inv.number } });
    return this.invoices.byId(inv.id);
  }
}
module.exports = { BillingService };
