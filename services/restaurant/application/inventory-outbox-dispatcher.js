'use strict';

// Patrón Outbox (RNF10): entrega eventual con reintentos exponenciales, sin bloquear pedidos.
class InventoryOutboxDispatcher {
  constructor({
    outbox,
    inventoryClient,
    clock = () => new Date(),
    logger = console,
    pollMs = 1000,
    baseDelayMs = 1000,
    maxDelayMs = 60000,
    batchSize = 50,
  }) {
    Object.assign(this, { outbox, inventoryClient, clock, logger, pollMs, baseDelayMs, maxDelayMs, batchSize });
    this.timer = null;
    this.processing = false;
  }

  now() { return this.clock().toISOString(); }

  start() {
    if (this.timer) return;
    const dispatch = () => {
      this.dispatchDue().catch((error) => this.logger.error(`[restaurant] error procesando outbox: ${error.message}`));
    };
    dispatch();
    this.timer = setInterval(dispatch, this.pollMs);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async dispatchDue() {
    if (this.processing) return;
    this.processing = true;
    try {
      const events = await this.outbox.due(this.now(), this.batchSize);
      for (const event of events) await this.#deliver(event);
    } finally {
      this.processing = false;
    }
  }

  async #deliver(event) {
    const attempt = await this.outbox.markAttempt(event.tenant_id, event.id, this.now());
    if (attempt == null) return;

    try {
      const payload = typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload;
      if (!payload?.data || event.event_type !== 'order.line_advanced') throw new Error('Evento de outbox inválido.');
      await this.inventoryClient.post('/internal/consume', {
        tenantId: event.tenant_id,
        actor: payload.actor,
        ...payload.data,
      });
    } catch (error) {
      const delay = Math.min(this.baseDelayMs * (2 ** Math.min(attempt - 1, 30)), this.maxDelayMs);
      const nextAttemptAt = new Date(this.clock().getTime() + delay).toISOString();
      await this.outbox.scheduleRetry(event.tenant_id, event.id, nextAttemptAt, error);
      this.logger.warn(`[restaurant] outbox ${event.id} reintentará en ${delay}ms: ${error.message}`);
      return;
    }

    await this.outbox.markDelivered(event.tenant_id, event.id, this.now());
  }
}

module.exports = { InventoryOutboxDispatcher };
