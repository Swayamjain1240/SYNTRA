// Local HTTP guard for SYNTRA (CORE-14).
// Checks the Origin header on state-changing requests and applies in-memory
// per-IP rate limits. Same-origin local proxy requests and non-browser clients
// without an Origin header are allowed. No CORS headers are added.

export const DEFAULT_ALLOWED_ORIGINS = Object.freeze([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4000',
  'http://127.0.0.1:4000',
]);

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const DEFAULT_RATE_LIMIT = { windowMs: 60000, max: 600 };
const DEFAULT_AUTH_RATE_LIMIT = { windowMs: 60000, max: 60 };
const MAX_BUCKETS = 5000;

function normalizeOrigin(value) {
  return String(value || '').trim().replace(/\/$/, '').toLowerCase();
}

export function parseAllowedOrigins(value) {
  const list = String(value || '')
    .split(',')
    .map((item) => normalizeOrigin(item))
    .filter(Boolean);
  return list.length > 0 ? list : [...DEFAULT_ALLOWED_ORIGINS];
}

function normalizeLimit(value, fallback) {
  if (!value || typeof value !== 'object') return fallback;
  const windowMs = Number(value.windowMs);
  const max = Number(value.max);
  return {
    windowMs: Number.isFinite(windowMs) && windowMs >= 1000 ? Math.trunc(windowMs) : fallback.windowMs,
    max: Number.isFinite(max) && max >= 1 ? Math.trunc(max) : fallback.max,
  };
}

export function createHttpGuard({
  allowedOrigins = DEFAULT_ALLOWED_ORIGINS,
  rateLimit = DEFAULT_RATE_LIMIT,
  authRateLimit = DEFAULT_AUTH_RATE_LIMIT,
  now = () => Date.now(),
} = {}) {
  const origins = new Set(
    (Array.isArray(allowedOrigins) ? allowedOrigins : [allowedOrigins])
      .map((item) => normalizeOrigin(item))
      .filter(Boolean),
  );
  const apiLimit = normalizeLimit(rateLimit, DEFAULT_RATE_LIMIT);
  const loginLimit = normalizeLimit(authRateLimit, DEFAULT_AUTH_RATE_LIMIT);
  const buckets = new Map();

  function prune(time) {
    if (buckets.size <= MAX_BUCKETS) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= time) buckets.delete(key);
    }
    while (buckets.size > MAX_BUCKETS) {
      const first = buckets.keys().next().value;
      buckets.delete(first);
    }
  }

  function checkRate(key, limit) {
    const time = now();
    prune(time);
    const bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= time) {
      buckets.set(key, { count: 1, resetAt: time + limit.windowMs });
      return { allowed: true, remaining: limit.max - 1 };
    }
    bucket.count += 1;
    if (bucket.count > limit.max) {
      return { allowed: false, remaining: 0 };
    }
    return { allowed: true, remaining: limit.max - bucket.count };
  }

  function middleware(req, res, next) {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const isAuth = String(req.path || '').startsWith('/api/auth/');
    const limit = isAuth ? loginLimit : apiLimit;
    const outcome = checkRate(`${isAuth ? 'auth' : 'api'}:${ip}`, limit);
    if (!outcome.allowed) {
      res.setHeader('retry-after', String(Math.ceil(limit.windowMs / 1000)));
      return res.status(429).json({ error: 'rate_limited' });
    }

    const method = String(req.method || 'GET').toUpperCase();
    if (!SAFE_METHODS.has(method)) {
      const rawOrigin = req.headers?.origin;
      if (rawOrigin !== undefined && rawOrigin !== '') {
        const origin = normalizeOrigin(rawOrigin);
        if (!origins.has(origin)) {
          return res.status(403).json({ error: 'invalid_origin' });
        }
      }
    }
    return next();
  }

  middleware.allowedOrigins = [...origins];
  middleware.bucketCount = () => buckets.size;
  return middleware;
}
