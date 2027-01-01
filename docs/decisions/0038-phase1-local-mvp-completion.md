# ADR 0038 — Phase 1 Local MVP Completion

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2027-01-01 |
| Decision | Complete local account recovery/verification, invitations, management UI, AEGIS evidence flow and artifact/report completion without enabling external providers |

## Context

The local baseline had auth sessions, workspaces, agent registry, memory, workflows, AEGIS evidence ingestion/parsing and artifacts. Missing pieces blocked a complete local demo: email verification and password recovery, workspace invitations, management pages, safe evidence download, AEGIS analysis/report visibility, artifact upload/delete and report export.

## Decision

1. **Local token delivery.** When `SMTP_ENABLED=false` in local mode, email verification, password reset and invitation creation return a one-time `localToken` (or `token` for reset) in the API response. When `SMTP_ENABLED=true` and no SMTP adapter is configured, these routes fail closed with `503 email_delivery_unconfigured`. Real SMTP delivery is deferred.
2. **Token storage.** Auth and invitation tokens are random 32-byte values. Only SHA-256 hashes are stored. Tokens expire (verification 24 hours, reset 1 hour, invitation 7 days) and are single use.
3. **Invitation acceptance.** An invited user must be logged in with the invited email address. Acceptance inserts membership once and marks the invitation accepted. Revoking an invitation deletes the pending row.
4. **Artifact retention.** Phase 1 keeps artifacts until an authorized manager deletes them. Deletion needs `artifacts.manage` and division management scope, is audited with kind/size/hash only, and has no automatic expiry. A fixed retention period needs a later requirement decision; automatic purge belongs to Phase 3 shared storage work.
5. **AEGIS evidence download.** `GET .../evidence/:evidenceId/download` needs investigation read and `evidence.access`, verifies SHA-256 and size before sending bytes, and writes an `evidence.download` audit row without content, filename or source. The AEGIS page can parse, list analysis history and download evidence within permissions.
6. **Report analyses and rework.** The aggregate report includes bounded analysis metadata (format, line count, truncation, indicator count, severity levels, result hash) and never raw content. The AEGIS page can export report JSON. "Create GENESIS rework draft" creates a normal DRAFT GENESIS workflow from report findings/remediations; the standard plan/approval gate still applies, so nothing runs without human approval.
7. **Management UI.** New workspace views expose members/invitations, account settings/email verification, agent registry/version/status, memory and workflow plan/detail/approval flows. All permission checks stay in the API.

## Consequences

- No external mail or model provider is needed for local acceptance.
- `SMTP_ENABLED=true` refuses local token endpoints until a real adapter exists.
- Managers must delete artifacts explicitly; no automatic expiry runs.
- Evidence bytes and raw analysis content stay out of reports, audit metadata and web storage.
- Google OAuth, SMTP delivery, automatic retention policy and stored report publication remain deferred.
