# SYNTRA — Authentication and Sessions (CORE-04)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-04 |
| Source of truth | `SYNTRA_01` FR-01, NFR-01, NFR-08; ADR 0004 |
| Code | `apps/api/src/auth/`, migration `0002_auth_sessions.sql` |

## What is implemented

| FR-01 item | Status | Note |
|---|---|---|
| Register | Done | Email + password + optional display name; starts a session |
| Login / logout | Done | Lockout after 5 failures for 15 minutes; logout and logout-all |
| Sessions with refresh rotation | Done | Short access JWT + rotating refresh JWT in an HttpOnly cookie; reuse revokes the family |
| Email verification | Not yet | Needs an email provider (`SMTP_ENABLED=false`; SRS §11 defers email) |
| Password recovery | Not yet | Needs email delivery |
| Google OAuth | Not yet | Optional in FR-01; SRS §11 defers it |

## HTTP endpoints

| Method | Path | Auth | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/register` | none | `201` user + access token + refresh cookie | `400 invalid_email`, `password_too_short`, `password_too_long`, `password_required`, `invalid_display_name`; `409 email_taken` |
| POST | `/api/auth/login` | none | `200` user + access token + refresh cookie | `401 invalid_credentials`; `429 account_locked` (with `Retry-After`); `403 account_disabled` |
| POST | `/api/auth/refresh` | refresh cookie | `200` user + new access token + rotated cookie | `401 refresh_required`, `401 invalid_token` (reuse revokes the family), `401 refresh_expired`, `403 account_disabled` |
| POST | `/api/auth/logout` | refresh cookie | `204` cookie cleared | none (idempotent) |
| GET | `/api/auth/me` | Bearer access token | `200` `{ user }` | `401 unauthorized` |
| POST | `/api/auth/logout-all` | Bearer access token | `204`, all sessions revoked | `401 unauthorized` |

Common errors: `400 invalid_json`, `413 payload_too_large`, `500 internal_error` (no details in the body).

User object: `{ id, email, displayName, status, emailVerified, lastLoginAt, createdAt }`. Password hashes and tokens are never in a user object.

## Login and refresh flow

```text
register/login
  -> argon2id verify
  -> new session row (id, family_id, sha256(refresh JWT))
  -> 200 { user, accessToken (15m), tokenType, expiresIn }
     Set-Cookie: syntra_refresh=<refresh JWT>; HttpOnly; Path=/api/auth; SameSite=Lax; Max-Age=604800

protected request
  -> Authorization: Bearer <accessToken>
  -> verify JWT (HS256, secret JWT_ACCESS_SECRET)
  -> load user; reject if missing or disabled

refresh
  -> read syntra_refresh cookie, verify JWT (secret JWT_REFRESH_SECRET)
  -> lock session row FOR UPDATE
  -> hash matches and not revoked and not expired?
     yes -> revoke old row, insert new row in same family, new cookie + new access token
     no  -> reuse: revoke whole family; audit auth.refresh denied; 401
```

## Configuration (names only)

| Key | Local value | Rule |
|---|---|---|
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | set in local `.env` | Two different secrets, 32+ characters; read with `getSecret` |
| `JWT_ACCESS_TTL` / `JWT_REFRESH_TTL` | `15m` / `7d` | Forms: `<number><s|m|h|d>` |
| `COOKIE_SECURE` | `false` | Must be `true` with HTTPS in any shared environment |
| `COOKIE_SAME_SITE` | `lax` | `strict`, `lax` or `none`; the server validates this value |
| `COOKIE_DOMAIN` | empty | A `Domain` attribute is added only for a real domain, not localhost |

## Data model (migration 0002)

- `users` added: `password_hash` (Argon2id PHC string, max 255), `password_changed_at`, `email_verified_at`, `last_login_at`, `failed_login_count` (>= 0), `locked_until`.
- `sessions`: `id` (= refresh token `jti`), `user_id` (cascade delete), `family_id`, `refresh_token_hash` (unique, 64 hex), `rotated_from_session_id`, `user_agent` (max 300), `created_at`, `last_used_at`, `expires_at`, `revoked_at`. Indexes: (user_id, created_at), (family_id), (expires_at).

## Audit events

| Action | Outcomes | Metadata |
|---|---|---|
| `auth.register` | ok | none |
| `auth.login` | ok; denied with `reason: invalid_credentials` or `account_disabled` | reason only |
| `auth.refresh` | denied with `reason: token_reuse` | reason only |
| `auth.logout` | ok | none |
| `auth.logout_all` | ok | `{ revoked: <count> }` |

Division is `core`; `workspace_id` is null. Email, password, token and hash values are never written.

## Security notes and limits

- Passwords: Argon2id, 19 MiB, 2 passes, 1 lane. Password length 12–128. No forced character classes.
- Access token lifetime 15 minutes; logout does not cancel an access token until it expires. `/api/auth/me` still checks that the user is active.
- Refresh token reuse (including a race between two tabs) revokes the whole login chain; the user logs in again.
- No per-IP rate limit exists yet. Only the per-account lockout exists (5 failures, 15 minutes). A lockout can be used to deny login to a known email for 15 minutes; accepted for local use.
- Duplicate registration reports `409 email_taken` (email enumeration). Accepted for local use; a generic response is a follow-up.
- `COOKIE_SECURE=false` and HTTP are for localhost only. CSRF: the refresh cookie is `SameSite=Lax`, only POST endpoints use it, and responses are JSON; no CORS headers are enabled. Add an explicit CSRF and CORS review before a browser frontend is served from another origin.
- Expired and revoked session rows are not purged yet.
- No secret is logged. Server logs use fixed messages (`[auth] unexpected error`, `[auth] audit write failed`).

## How to call it locally

```bash
# Register (auto-login). Cookies go to a temp file.
curl -s -c "$TMPDIR/syntra-cookies.txt" -H 'content-type: application/json' \
  -d '{"email":"demo@example.test","password":"correct-horse-battery","displayName":"Demo"}' \
  http://127.0.0.1:4000/api/auth/register

# Access token from the response body
ACCESS='<paste accessToken>'
curl -s -H "authorization: Bearer $ACCESS" http://127.0.0.1:4000/api/auth/me

# Rotate the refresh token (new cookie is written back)
curl -s -b "$TMPDIR/syntra-cookies.txt" -c "$TMPDIR/syntra-cookies.txt" \
  -X POST http://127.0.0.1:4000/api/auth/refresh

# Logout (clears cookie, revokes session)
curl -s -b "$TMPDIR/syntra-cookies.txt" -X POST http://127.0.0.1:4000/api/auth/logout
```

Never paste a real local account's cookie or token into a shared log. Use test accounts only.

## Checks

```bash
npm test                         # unit tests: passwords, tokens, service, routes
npm run test:integration:auth    # live test on scratch DB syntra_auth_test (created and dropped)
npm run db:migrate               # applies 0002 to the local syntra database
```

The integration test covers register, `/me`, duplicate email, weak password, wrong password, lockout, disabled account, refresh rotation, token reuse family revocation, logout, logout-all, stored hashes and audit metadata.
