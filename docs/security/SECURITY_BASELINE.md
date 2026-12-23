# SYNTRA — Security Baseline

| Field | Value |
|---|---|
| Status | Baseline for Phase 1 / CORE-01 |
| Applies to | All code, docs, tests, CI and commits |
| Full constitution | The 60-item security constitution is added in the security phase (P2 / CORE-04). This file holds the rules that apply now. |

## Secrets

- `.env` is local only. It must never be committed, logged, pasted in chat, or tracked by git.
- Secrets are read by key name only. Code must not hard-code a secret or a default secret.
- `packages/shared-config` validates only **non-secret** settings and exposes `getSecret(env, key)` for secrets.
- `.env.example` holds safe placeholders only. Add a new variable there first.
- Never return a secret in an HTTP response, error message or log line.
- The experimental LLM provider must not receive secrets, private code, personal data or real AEGIS evidence.

## Access and execution (applies from later phases)

- Deny by default. Authenticate users and authorize every protected resource.
- Enforce workspace, project, division and investigation boundaries.
- Validate tool inputs and outputs against versioned schemas. Use tool allowlists.
- Isolate code execution. Do not expose the host Docker socket or mount secrets into untrusted jobs.
- Apply CPU, memory, time and network-egress limits (`EXECUTION_NETWORK_ENABLED=false` by default).
- Keep audit trails for sensitive actions and approval decisions.
- Require explicit scope and human approval for active security testing, containment, remediation and production deployment.

## Local development defaults in `.env`

| Setting | Value | Note |
|---|---|---|
| `LLM_ENABLED` / `LLM_PROVIDER` | `false` / `none` | No paid or external model call |
| `SMTP_ENABLED` | `false` | No email send |
| `OTEL_ENABLED` | `false` | No telemetry export |
| `COOKIE_SECURE` | `false` | localhost HTTP only; must be `true` in production |
| `EXECUTION_NETWORK_ENABLED` | `false` | Sandbox has no network by default |
| `QDRANT_API_KEY` | empty | local only; do not expose to an untrusted network |

## Check

Run `npm run verify:env` (or `bash infrastructure/scripts/verify-env.sh`). It prints key names only and checks that `.env` is ignored and not tracked.
