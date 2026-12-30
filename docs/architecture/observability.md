# SYNTRA — Observability, Monitoring and Audit Views (CORE-10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-10 (web monitoring view added in Phase 4 / P10) |
| Source of truth | `SYNTRA_01` FR-13, FR-17, NFR-05, NFR-09; `SYNTRA_03` §12; `SYNTRA_04` §12; ADR 0010 |
| Code | `apps/api/src/observability/`, migration `0008_command_center_observability.sql` |

## Purpose

Web view (P10): `apps/web` route `#/w/:workspaceId/monitoring` shows overview counts, recent workflows, run failures, pending approvals, registered agents, audit events and a correlation trace lookup from these read-only endpoints. Dashboard, inbox and usage pages use the same persisted overview/notification/usage data. No live push or browser-only state exists.

Show workflow, task and agent status, blockers, approval waits, errors, queue depth and usage from persisted state. Correlate a request across command, workflow, task, agent run, job and model usage with one `correlation_id`. Nothing here reads Redis or process memory as a source of truth; process memory is used only for local API request counters.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/observability`, need a Bearer token and membership, and use `observability.read` or `audit.read` (both granted to all roles).

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| GET | `/overview` | `observability.read` | `200` `{ overview }` | `401 unauthorized`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/audit` | `audit.read` | `200` `{ events }` | `400 invalid_action/outcome/division/resource_type/limit`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/traces/:correlationId` | `observability.read` | `200` `{ trace }` | `400 invalid_correlation_id`; `403 forbidden`; `404 workspace_not_found`, `trace_not_found` |

Division scope: owner/admin/viewer read both divisions; `developer` reads GENESIS only; `security_analyst` reads AEGIS only. Core control-plane audit events remain visible to all members. A `?division=` filter for a division the caller cannot read returns `403 forbidden`.

### Overview fields

- `generatedAt`, `scope.divisions`.
- `workflows`: `total`, `active` (`RUNNING`), `byStatus`, `completed`, `avgCompletedDurationMs`, `recent` (10 latest readable workflows with id, division, title, status, correlationId, errorCode, timestamps).
- `tasks`: `total`, `byStatus`, `retried` (tasks with `attempt_count > 1`).
- `runs`: `total`, `byStatus`, `failed`, `timedOut`, `recentFailures` (5 latest failed or timed-out runs with ids and error code).
- `queue`: `byQueueStatus`, `byStatus`, `pending`, `running`, `deadLetter`, `staleLeases` (running jobs whose lease has expired).
- `commands`: `total`, `byStatus` for commands whose divisions are all readable.
- `approvals`: `pendingWorkflow`, `pendingCommand`, `pendingTotal`, `items` with type, gate, division(s), workflow/command id, title and createdAt. This answers "why is it waiting".
- `notifications.unread`: the caller's unread count.
- `usage`: `{ summary, quota }` from the usage service (null if the summary fails).
- `audit.recent`: 10 latest readable audit events without metadata.
- `api`: `{ uptimeSeconds, requests, errors, errorRate, avgLatencyMs, maxLatencyMs }` from process-local counters; null if no metrics middleware is attached.

Optional summary failures (usage or notification count) are logged as fixed lines and do not fail the overview.

### Audit query

`GET .../audit` returns audit events newest first with `id, workspaceId, actorUserId, action, resourceType, resourceId, division, outcome, metadata, createdAt`.

Filters: `action` (`^[a-z][a-z0-9_.]{0,119}$`), `outcome` (`ok`, `denied`, `error`), `division` (`core`, `genesis`, `aegis`), `resourceType` (`^[a-z][a-z0-9_]{0,79}$`), `limit` 1–100 (default 50). Audit rows stay append-only; this endpoint never writes or changes them.

Audit metadata is designed to hold IDs, counts, scopes and error codes only. Objectives, memory content, approval notes, prompts, tokens and secrets are not stored there (verified by phase tests).

### Correlation trace

`GET .../traces/:correlationId` validates the id (`^[A-Za-z0-9._:-]{1,120}$`) and returns:

- `workflows`: readable workflows with the correlation id.
- `tasks`: tasks of those workflows (task key, title, status, attempt count, run id, error code, timestamps).
- `runs`: agent runs of those workflows (ids, division, status, error code, timestamps).
- `jobs`: background jobs with the correlation id in readable division queues (type, status, attempts, error code, timestamps; no payload).
- `usage`: `llm_usage` rows of those workflows (provider, model, task class, status, tokens, latency, estimated cost, attempts, error code, timestamps).

A command, its GENESIS and AEGIS workflows, their tasks, runs and jobs share one correlation id, so a single call shows the full chain. Division scoping hides AEGIS items from a developer.

## Request metrics

`createRequestMetrics()` attaches an Express middleware that counts finished requests, 5xx responses, average and maximum latency (ms) and uptime since process start. It is in-memory only: counters reset on restart, are per API process and are not exported. OpenTelemetry stays disabled (`OTEL_ENABLED=false`); no dashboards or log shipping exist yet.

## Security notes and limits

- Overview, audit and trace queries are read-only and filtered by workspace and readable divisions; non-members get `404 workspace_not_found`.
- Trace and overview responses omit task objectives, job payloads, handoff scope text and usage request ids. Job payloads carry only IDs.
- Audit reads are not themselves audited (read-only view of already-audited actions).
- `llm_usage` has no division column; trace filters usage by workflow IDs that passed the readable-division check.
- Stale leases are counted, not reaped here; the worker reaps stale leases on its next tick.
- There is no alert evaluator loop, metric retention or external notification channel yet. Quota alerts are emitted when the worker records usage (see `docs/architecture/notifications.md`).

## Checks

```bash
npm test
npm run test:integration:command-center
npm run verify:command-center
```

Related: ADR 0010, `docs/architecture/command-center.md`, `docs/architecture/notifications.md`, `docs/architecture/background-jobs.md`.
