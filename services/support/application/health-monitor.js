'use strict';
// Monitor de salud: consulta /health de cada servicio, guarda latencia/estado y avisa cuando uno cae o se recupera.
class HealthMonitor {
  constructor({ targets, repo, events, clock = () => new Date(), timeoutMs = 2500 }) { Object.assign(this, { targets, repo, events, clock, timeoutMs }); this.last = new Map(); }
  async checkOne([service, url]) {
    const t0 = Date.now(); let status = 'down'; let detail = null;
    try {
      const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(this.timeoutMs) });
      const body = await res.json().catch(() => ({}));
      status = res.ok && body.status === 'ok' && body.db !== false ? 'up' : 'degraded';
      if (status === 'degraded') detail = 'Responde pero reporta un problema interno';
    } catch (e) { detail = e.name === 'TimeoutError' ? 'Sin respuesta (timeout)' : 'No se pudo conectar'; }
    const latencyMs = Date.now() - t0; const at = this.clock().toISOString();
    await this.repo.insert({ service, status, latencyMs, detail, at });
    const before = this.last.get(service);
    if (before && before !== status) await this.events.insert({ source: 'monitor', type: status === 'up' ? 'monitor.service_recovered' : 'monitor.service_down', data: { service, status, detail } }, at);
    this.last.set(service, status);
    return { service, status, latencyMs, detail, checkedAt: at };
  }
  checkAll() { return Promise.all(Object.entries(this.targets).map((t) => this.checkOne(t))); }
  async snapshot() {
    const out = [];
    for (const service of Object.keys(this.targets)) {
      const rows = await this.repo.recent(service, 60);
      const latest = rows[0];
      const up = rows.filter((r) => r.status === 'up').length;
      out.push({ service, status: latest?.status || 'unknown', latencyMs: latest?.latency_ms ?? null, detail: latest?.detail ?? null, checkedAt: latest?.checked_at ?? null, uptimePct: rows.length ? Math.round((up / rows.length) * 1000) / 10 : null, latencyHistory: rows.slice(0, 30).reverse().map((r) => r.latency_ms) });
    }
    return out;
  }
  start(everyMs = 15_000) {
    this.checkAll().catch(() => {});
    this.timer = setInterval(() => this.checkAll().catch(() => {}), everyMs); this.timer.unref();
    this.pruner = setInterval(async () => { await this.repo.prune(new Date(Date.now() - 86_400_000).toISOString()); }, 3_600_000); this.pruner.unref();
  }
}
module.exports = { HealthMonitor };
