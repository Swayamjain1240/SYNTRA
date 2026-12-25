// In-process API request counters for the local observability overview (CORE-10).
// Counters reset on process restart; they are not durable telemetry.

export function createRequestMetrics({ now = () => Date.now() } = {}) {
  const startedAt = now();
  let requests = 0;
  let errors = 0;
  let totalMs = 0;
  let maxMs = 0;

  function middleware(req, res, next) {
    const start = now();
    res.on('finish', () => {
      const duration = Math.max(0, now() - start);
      requests += 1;
      if (res.statusCode >= 500) errors += 1;
      totalMs += duration;
      if (duration > maxMs) maxMs = duration;
    });
    next();
  }

  function snapshot() {
    return {
      uptimeSeconds: Math.max(0, Math.floor((now() - startedAt) / 1000)),
      requests,
      errors,
      errorRate: requests > 0 ? Math.round((errors / requests) * 10000) / 10000 : 0,
      avgLatencyMs: requests > 0 ? Math.round(totalMs / requests) : 0,
      maxLatencyMs: maxMs,
    };
  }

  return { middleware, snapshot };
}
