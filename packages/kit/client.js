'use strict';
// Cliente HTTP entre servicios (adaptador de salida). Timeout + un reintento en GET.
const { AppError } = require('./http');
function createClient(baseUrl, { internalKey, timeoutMs = 4000, name = 'service' } = {}) {
  const call = async (method, path, body, token, retry = false) => {
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'x-internal-key': internalKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      const data = text ? JSON.parse(text) : null;
      if (!res.ok) throw new AppError(res.status, data?.error?.code || 'UPSTREAM', data?.error?.message || `Error de ${name}`);
      return data;
    } catch (err) {
      if (err instanceof AppError) throw err;
      if (method === 'GET' && !retry) return call(method, path, body, token, true);
      throw new AppError(503, 'UPSTREAM_UNAVAILABLE', `No se pudo contactar al servicio ${name}.`);
    }
  };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b ?? {}), put: (p, b) => call('PUT', p, b ?? {}), delete: (p) => call('DELETE', p, {}) };
}
// Publicador de eventos hacia el servicio de soporte/monitoreo. Nunca bloquea ni rompe el flujo principal.
function createEventPublisher(supportClient, source) {
  return {
    publish(type, { tenantId = null, actor = null, data = {} } = {}) {
      supportClient.post('/internal/events', { source, type, tenantId, actor, data: { ...data, requestId: data.requestId || null } }).catch((e) => console.warn(`[${source}] evento perdido (${type}): ${e.message}`));
    },
  };
}
module.exports = { createClient, createEventPublisher };
