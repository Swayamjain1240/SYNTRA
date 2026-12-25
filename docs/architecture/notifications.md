# SYNTRA — In-App Notifications (CORE-10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-10 (in-app only; no email or webhook) |
| Source of truth | `SYNTRA_01` FR-13, NFR-07, NFR-09; `SYNTRA_03` §3, §12; ADR 0010 |
| Code | `apps/api/src/notifications/`, migration `0008_command_center_observability.sql` |

## Purpose

Tell a workspace member that something needs attention: a plan or AEGIS handoff waiting for approval, a workflow or command that completed or failed, and an LLM request quota that reached the warning or exceeded level. `SMTP_ENABLED=false` and no email or webhook provider is selected, so delivery is in-app only and stored in PostgreSQL.

## Data model (migration 0008)

`notifications`: id, `workspace_id` (cascade), `user_id` (cascade), `kind` (`^[a-z][a-z0-9_.]{1,79}$`), `severity` (`info`, `warning`, `critical`), `title` 1–200, `body` <= 1000, `payload` JSONB object, optional `dedupe_key` 1–200, `read_at`, `created_at`.

- Unique index `(workspace_id, user_id, dedupe_key)` where the key is set: a duplicate event creates nothing.
- Inbox index `(workspace_id, user_id, created_at DESC, id DESC)` and partial unread index.
- There is no update or delete trigger; the API only sets `read_at`.

## Kinds and triggers

| Kind | Severity | Recipient | Trigger |
|---|---|---|---|
| `workflow.approval_required` | info | Members who can manage the workflow division | Workflow plan enters `AWAITING_APPROVAL` (CORE-09 service) |
| `command.approval_required` | info | Members who can manage every command division | Command plan enters `AWAITING_APPROVAL` |
| `command.handoff_required` | warning | Same as above | The planned command has an `aegis_handoff` gate |
| `workflow.completed` | info | Workflow creator | Worker tick completes the workflow |
| `workflow.failed` | warning | Workflow creator | Worker tick fails the workflow |
| `command.completed` | info | Command creator | Command read reconciles all workflows as `COMPLETED` |
| `command.failed` | warning | Command creator | Command read reconciles a failure or cancellation |
| `usage.quota_warning` | warning | Workspace owners and admins | Recorded LLM usage reaches 80% of the daily UTC request limit |
| `usage.quota_exceeded` | critical | Workspace owners and admins | Recorded LLM usage reaches the daily UTC request limit |

Dedupe keys: `workflow_approval:<workflowId>`, `command_approval:<commandId>:<gate>`, `workflow_terminal:<workflowId>:<outcome>`, `command_terminal:<commandId>:<status>`, `quota:<scope>:<scopeId>:<UTC date>:<status>`.

## Content rules

- Titles and bodies are fixed text. No objective, handoff target, scope text, approval note, memory content, provider response, email or secret is copied.
- Payloads carry IDs, divisions, gate, counts, status, window and date only. Example: `{ "commandId": "...", "gate": "aegis_handoff", "divisions": ["genesis","aegis"], "correlationId": "..." }`.
- Notification creation failures are logged as fixed lines (`[workflows] notification failed`, `[commands] notification failed`, `[runs] usage alert failed`) and never fail the workflow, command or run.
- Recipient selection uses the workspace role matrix: plan approvals need `workflows.manage`/`commands.manage` and the right division; quota alerts need `workspace.update` (owner/admin) and both divisions.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/notifications` and need a Bearer token and membership. Notifications belong to one user; a member cannot read or change another user's rows.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| GET | `/` | `notifications.read` | `200` `{ notifications, unreadCount }`; optional `status=unread|read`, `limit` 1–100 (default 50) | `400 invalid_status/limit`; `403 forbidden`; `404 workspace_not_found` |
| POST | `/:notificationId/read` | `notifications.manage` | `200` `{ notification }` with `readAt` | `404 notification_not_found`; `403 forbidden` |
| POST | `/read-all` | `notifications.manage` | `200` `{ updated }` | `403 forbidden`; `404 workspace_not_found` |

Notification object: `{ id, workspaceId, userId, kind, severity, title, body, payload, readAt, createdAt }`. `notifications.read`/`notifications.manage` are granted to all workspace roles (viewer included) because rows are caller-owned.

## Quota alert flow

When the worker finishes a run with LLM usage metadata, it saves the usage row and then calls `checkQuotaAlerts(run)`. The service counts today's UTC `ok` and `failed` requests for the workspace and (when present) the workflow, compares them with `LLM_WORKSPACE_DAILY_REQUEST_LIMIT` and `LLM_WORKFLOW_DAILY_REQUEST_LIMIT`, and creates a warning at `ceil(limit * 0.8)` and an exceeded alert at the limit. A limit of `0` means unlimited and sends nothing. Alert creation is deduplicated per scope, day and state; a second run at the same state sends nothing. With `LLM_ENABLED=false` no usage rows are written, so no quota alerts are sent.

## Limits and follow-ups

- No email, SMS, webhook, Socket.IO or desktop delivery. No outbound network call is made for notifications.
- No per-user notification preferences, mute or retention cleanup yet.
- Alerts are sent only when a usage row is recorded; there is no scheduled quota check at midnight or independent alert loop.
- Notifications are not audited. The actions that cause them are already audited.

## Checks

```bash
npm test
npm run test:integration:command-center
npm run verify:command-center
```

Related: ADR 0010, `docs/architecture/observability.md`, `docs/architecture/command-center.md`, `docs/architecture/usage.md`.
