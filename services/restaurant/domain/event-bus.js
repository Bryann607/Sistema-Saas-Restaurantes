'use strict';
// Patrón Observer (RF02/RNF09/RNF10): suscriptores desacoplados consumen eventos de dominio.
class DomainEventBus {
  constructor() { this.subscribers = new Map(); }
  subscribe(type, handler) {
    const key = type === '*' ? '*' : type;
    if (!this.subscribers.has(key)) this.subscribers.set(key, new Set());
    this.subscribers.get(key).add(handler);
    return () => this.subscribers.get(key)?.delete(handler);
  }
  publish(type, payload = {}) {
    for (const handler of this.subscribers.get(type) || []) Promise.resolve().then(() => handler(payload)).catch((e) => console.warn(`[event-bus] ${type}: ${e.message}`));
    for (const handler of this.subscribers.get('*') || []) Promise.resolve().then(() => handler({ type, ...payload })).catch((e) => console.warn(`[event-bus] ${type}: ${e.message}`));
  }
}
module.exports = { DomainEventBus };
