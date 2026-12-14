'use strict';
// Patrón Observer/SSE (RF10/RNF08): el KDS recibe solo eventos de su tenant y sucursal.
// SSE evita una dependencia WebSocket adicional; el polling de la UI sigue como respaldo.
class KdsStream {
  constructor({ eventBus, getSnapshot }) {
    this.eventBus = eventBus;
    this.getSnapshot = getSnapshot;
    this.subscribers = new Map();
    this.seen = new Map();
    this.sequence = 0;
  }
  subscribe(tenantId, res, branchId = null) {
    const key = String(tenantId);
    if (!this.subscribers.has(key)) this.subscribers.set(key, new Map());
    this.subscribers.get(key).set(res, branchId == null ? null : String(branchId));
    res.on('close', () => this.subscribers.get(key)?.delete(res));
  }
  async sendSnapshot(tenantId, res, branchId = null) {
    const board = await this.getSnapshot(tenantId, branchId);
    res.write(`id: snapshot-${Date.now()}\n`);
    res.write(`event: snapshot\ndata: ${JSON.stringify(board)}\n\n`);
  }
  publish(payload) {
    const tenantId = String(payload.tenantId);
    const lineId = payload.data?.lineId || payload.data?.orderId || payload.type || 'change';
    const signature = `${payload.type || 'kds'}:${lineId}:${payload.data?.to || ''}`;
    if (!this.seen.has(tenantId)) this.seen.set(tenantId, new Set());
    if (this.seen.get(tenantId).has(signature)) return;
    this.seen.get(tenantId).add(signature);
    if (this.seen.get(tenantId).size > 500) this.seen.set(tenantId, new Set([...this.seen.get(tenantId)].slice(-250)));
    const set = this.subscribers.get(tenantId);
    if (!set || !set.size) return;
    const id = `${payload.type || 'kds'}-${tenantId}-${lineId}-${++this.sequence}`;
    const body = JSON.stringify({ type: payload.type, data: payload.data || {} });
    for (const [res, branchId] of set) {
      if (branchId != null && String(payload.branchId) !== branchId) continue;
      res.write(`id: ${id}\nevent: kds\ndata: ${body}\n\n`);
    }
  }
  start() { this.unsubscribe = this.eventBus.subscribe('*', (payload) => this.publish(payload)); }
  stop() { this.unsubscribe?.(); }
}
module.exports = { KdsStream };
