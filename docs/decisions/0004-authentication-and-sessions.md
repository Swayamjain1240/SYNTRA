# ADR 0004 — Authentication, Password Hashing and Session Rotation

| Field | Value |
|---|---|
| Date | 2026-12-23 |
| Status | Accepted for Phase 1 / CORE-04 |
| Related | FR-01, NFR-01, NFR-08; `docs/source/SYNTRA_01_Requirements_Specification_v1.1.pdf` §6, §9, §11; ADR 0003; `docs/architecture/authentication.md` |

## Context

- FR-01 requires register, login/logout, email verification and recovery. Google OAuth is optional.
- The SRS (§11) says Google OAuth and email delivery are enabled only when their implementation phases arrive. Local `.env` has `SMTP_ENABLED=false` and no OAuth client.
- `.env.example` already provides `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL=7d`, `COOKIE_SECURE=false`, `COOKIE_SAME_SITE=lax`, `COOKIE_DOMAIN`.
- CORE-03 provides `users`, append-only `audit_events` and the `@syntra/database` pool. The API was a plain `node:http` health skeleton.
- The requirements name Argon2id or bcrypt and short-lived access tokens with refresh rotation.

## Decision

1. **Password storage:** Argon2id through `@node-rs/argon2` (prebuilt binary, no compiler needed). Parameters: `memoryCost 19456` KiB, `timeCost 2`, `parallelism 1`. Salt is random per hash. Only the PHC string is stored in `users.password_hash`.
2. **Password policy:** 12 to 128 characters, not only whitespace, no forced character classes. No password hints. Passwords never enter logs, audit rows or responses.
3. **Access token:** JWT HS256 signed with `JWT_ACCESS_SECRET`, lifetime `JWT_ACCESS_TTL` (15m). Claims: `sub`, `typ=access`, `iss=syntra`, `aud=syntra-api`. Sent as `Authorization: Bearer`. Not stored in the database. Every request also loads the user, so a disabled account loses access before the token expires.
4. **Refresh token:** JWT HS256 signed with a different secret `JWT_REFRESH_SECRET`, lifetime `JWT_REFRESH_TTL` (7d). Claims: `sub`, `jti` (session id), `fam` (family id), `typ=refresh`. Delivered only in the HttpOnly cookie `syntra_refresh` with `Path=/api/auth`, `SameSite` from `COOKIE_SAME_SITE`, `Secure` from `COOKIE_SECURE`, and `Domain` only when `COOKIE_DOMAIN` is not localhost. The JSON body returns the access token only.
5. **Server-side sessions:** migration `0002_auth_sessions.sql` adds the `sessions` table. One row per refresh token; only the SHA-256 hash of the token is stored. A family is one login chain.
6. **Refresh rotation and reuse detection:** each refresh runs in one transaction with `SELECT ... FOR UPDATE` on the session row. A valid token marks the old row revoked and inserts a new row in the same family (`rotated_from_session_id` links the chain). Reuse of a revoked token, or a token whose hash does not match, revokes every active session in the family and writes an `auth.refresh` denied audit event. Parallel use of one refresh token is treated as reuse (fail closed).
7. **Login protection:** unknown email and wrong password return the same `401 invalid_credentials`; unknown emails still run a dummy Argon2 verify. Five failed logins lock the account for 15 minutes (`429 account_locked` with `Retry-After`). A disabled account returns `403 account_disabled` after the password check.
8. **Logout:** `POST /api/auth/logout` revokes the current session and clears the cookie. `POST /api/auth/logout-all` (access token required) revokes all sessions of the user. A stateless access token can stay valid until its 15-minute expiry; this is accepted because the lifetime is short.
9. **Registration:** email is trimmed and lower-cased; a duplicate returns `409 email_taken`. Registration starts a session (auto-login). Duplicate-email reporting allows account enumeration; accepted for local development and recorded as a follow-up.
10. **HTTP layer:** Express 5 on `127.0.0.1`. JSON body limit 32 KB. Malformed JSON returns `400 invalid_json`, oversize body `413 payload_too_large`, unexpected errors `500 internal_error` with no stack or SQL text. `x-powered-by` is off; responses set `cache-control: no-store`, `x-content-type-options: nosniff`, `referrer-policy: no-referrer`.
11. **Audit:** `auth.register`, `auth.login`, `auth.refresh`, `auth.logout`, `auth.logout_all` write to `audit_events` in division `core` with no workspace. Metadata holds only a short reason or count. No email, password, hash or token is written. An audit write failure logs a fixed message and does not block authentication (local-first availability choice; revisit for production).
12. **Deferred parts of FR-01:** email verification, password recovery, password change, Google OAuth and multi-factor authentication are not built. They need an email provider or OAuth client, which the SRS defers. The `users.email_verified_at` column exists for the later verification phase.

## Consequences

- Users can now register, log in, refresh, use `/api/auth/me` and log out. `sessions` rows grow on every rotation; a cleanup job for expired and revoked rows is a follow-up.
- CORE-05 builds workspace membership and roles on top of the authenticated user.
- The 60-item security constitution is still a later subpart; this ADR covers the authentication controls needed now.
- Local settings (`COOKIE_SECURE=false`, no HTTPS, no CORS policy, no per-IP rate limit) are not safe for a shared deployment.
