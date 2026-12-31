# ADR 0035 — Local HTTP Security Guard (CORE-14)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-31 |
| Scope | Phase 1 / CORE-14 (P9 hardening: Origin check and per-IP rate limits) |
| Related | ADR 0004, ADR 0005, ADR 0022, ADR 0031 |

## Context

SRS NFR-01 requires security controls and NFR-07 requires rate limits. The local API binds to `127.0.0.1` and the web client uses a same-origin Vite proxy. Until CORE-14 the API accepted any `Origin` header on state-changing requests and had no request rate limit. This leaves local browser sessions open to cross-site form or fetch attempts and gives no protection against a local loop that floods auth or read routes.

A full CORS/CSRF policy for separate origins, Redis-backed rate limits and a least-privilege database role are larger changes that need deployment context.

## Decision

1. **Add one small HTTP guard middleware** in `apps/api/src/security/http-guard.js`, mounted after request metrics and before the JSON body parser.
2. **Origin check on state-changing methods.** `POST`, `PUT`, `PATCH` and `DELETE` with an `Origin` header must match an allowlist (case-insensitive, trailing slash ignored). Other origins get `403 invalid_origin`. Requests with no `Origin` header pass so local scripts and tests keep working. Safe methods are not blocked. No CORS headers are added.
3. **Localhost-only default allowlist.** Vite dev (`5173`), Vite preview (`4173`) and local API (`4000`) on `localhost` and `127.0.0.1`. Override with `CORS_ALLOWED_ORIGINS`.
4. **Per-IP fixed-window rate limits in memory.** Separate buckets for `/api/auth/*` and other routes. Defaults are 60 requests per minute for auth and 600 per minute for the API. Over the limit returns `429 rate_limited` with `retry-after`. Override with `AUTH_RATE_LIMIT_MAX` and `RATE_LIMIT_MAX`.
5. **Bounded memory.** Buckets are pruned past 5,000 entries; state resets on process restart. This is a local guard, not a distributed limiter.
6. **No scope creep.** No CORS headers, CSRF token, Redis limiter, database role change, cookie default change or backup change is added in CORE-14.

## Consequences

- Local browser requests through the Vite proxy still work because their `Origin` is the dev-server origin. A foreign origin cannot send state-changing requests from a browser.
- Flooding auth or API routes from one IP is bounded per process. Limits can be tuned by environment variables.
- `npm run verify:security` checks wiring and unsafe patterns; CI runs it.
- Remaining hardening items (CORS for separate origins, CSRF token, distributed limits, least-privilege DB role, secure cookies on HTTPS, backups for non-PostgreSQL stores, model cost budgets) stay tracked in `docs/architecture/security-hardening.md` and the DUCK review.
