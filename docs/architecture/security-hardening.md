# SYNTRA — Local HTTP Security Guard (CORE-14)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-14 (P9 hardening, local scope) |
| Source of truth | `SYNTRA_01` NFR-01, NFR-07, NFR-08; `SYNTRA_04` §8; ADR 0004, ADR 0005, ADR 0035 |
| Code | `apps/api/src/security/http-guard.js`, `apps/api/src/app.js`, `apps/api/src/server.js` |
| Related | `docs/security/SECURITY_BASELINE.md`, `docs/architecture/authentication.md`, `docs/architecture/web-frontend.md` |

## Purpose

The local API runs on `127.0.0.1` with a same-origin Vite proxy. Before CORE-14 there was no Origin check on state-changing requests and no request rate limit. This subpart adds a small in-process guard with safe local defaults and environment overrides.

## Behavior

### Origin check

- Applies to state-changing methods: `POST`, `PUT`, `PATCH`, `DELETE`.
- If an `Origin` header is present, it must be in the allowed list (case-insensitive, trailing slash ignored). Otherwise the API returns `403 { "error": "invalid_origin" }`.
- If no `Origin` header is present, the request passes. This keeps curl, scripts and normal tests working.
- Safe methods (`GET`, `HEAD`, `OPTIONS`) are not blocked by the Origin check.
- The guard adds no CORS headers. Cross-origin browser use still needs a reviewed CORS policy; the Vite dev proxy keeps the browser on one origin.

Default allowed origins:

- `http://localhost:5173` and `http://127.0.0.1:5173` (Vite dev server)
- `http://localhost:4173` and `http://127.0.0.1:4173` (Vite preview)
- `http://localhost:4000` and `http://127.0.0.1:4000` (local API)

Override with `CORS_ALLOWED_ORIGINS` (comma-separated list).

### Rate limits

- In-memory fixed-window buckets per IP, separate for auth routes (`/api/auth/*`) and other API routes.
- Defaults: 600 requests per minute per IP for the API, 60 requests per minute per IP for auth.
- Over the limit returns `429 { "error": "rate_limited" }` with a `retry-after` header.
- Override with `RATE_LIMIT_MAX` and `AUTH_RATE_LIMIT_MAX` (positive integers, per minute).
- State is per API process. A restart clears the counters. Old buckets are pruned when the map grows past 5,000 entries. When no `req.ip` is present, the socket address is used.

## Order in the request path

Security headers → request metrics → HTTP guard → JSON body parser (`32kb`) → cookie parser → routes.

The guard runs before body parsing, so rejected requests do not read a body.

## Tests

`apps/api/test/http-guard.test.js` covers:

- default and environment origin list parsing;
- foreign `Origin` rejected with `403 invalid_origin` on POST and PUT;
- allowed origin (case and trailing-slash insensitive) and absent origin accepted;
- safe methods not blocked by a foreign `Origin`;
- per-IP limit `429 rate_limited` with `retry-after`, separate auth bucket, recovery after the window.

`npm run verify:security` checks wiring, error codes, absence of wildcard bind/CORS headers/provider calls, env overrides and the CI step.

## Still open

These items remain deferred and recorded in the DUCK review:

- CORS headers for a separate web origin.
- CSRF token in addition to the Origin check (needed if cookies are sent cross-site).
- Persistent/distributed rate limiting (Redis) and account-based limits.
- Least-privilege PostgreSQL application role (the local user is still the container superuser).
- `COOKIE_SECURE=true` for HTTPS deployments; the local default stays `false` for HTTP localhost.
- Backup of object storage and Redis; current backup covers PostgreSQL only.
- Per-workflow model cost budgets and full P9 load/failure testing.
