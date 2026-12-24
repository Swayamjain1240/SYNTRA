# SYNTRA — LLM Usage and Quota Management (CORE-08)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-08 |
| Source of truth | `SYNTRA_01` FR-16, NFR-07; `SYNTRA_03` §9; ADR 0008 |
| Code | `apps/api/src/usage/`, `apps/api/src/jobs/agent-run-handler.js`, migration `0006_llm_usage.sql` |

## Data model (migration 0006)

`llm_usage` is an append-only ledger. One row is written for each gateway request that returns `metadata.llm` in a valid agent result.

| Column | Notes |
|---|---|
| `workspace_id` | FK to `workspaces(id)`, cascade on workspace delete (no delete route exists yet) |
| `workflow_id`, `task_id` | From the run; workflow attribution for FR-16 |
| `run_id`, `agent_id` | Run that produced the usage row |
| `correlation_id` | From the run for end-to-end tracing |
| `provider`, `model`, `task_class` | Selected provider, served model, policy task class |
| `status` | `ok`, `failed` (provider/gateway error) or `denied` (policy denied before call) |
| `prompt_tokens`, `completion_tokens`, `total_tokens` | Non-negative integers; `total_tokens` is at least the sum |
| `tokens_estimated` | True when the provider omitted usage and the gateway estimated |
| `latency_ms` | Gateway call duration (0..3,600,000) |
| `estimated_cost_usd` | `numeric(12,6)`, >= 0 |
| `cost_estimated` | True when prices are configured estimates |
| `attempts` | 0..10 provider attempts |
| `request_id`, `error_code` | Optional safe tokens (`^[A-Za-z0-9._:-]+$`, max 120) |
| `created_at` | Timestamp; quota window uses UTC day |

Indexes: `(workspace_id, created_at DESC, id DESC)`, `(workspace_id, workflow_id, created_at DESC)`, `(workspace_id, provider, model)`.

Trigger `llm_usage_no_update` blocks every `UPDATE` and `DELETE` with `llm_usage is append-only`. No prompt, response, message or credential content is stored. There is no retention purge yet; it needs a reviewed script or migration with the trigger handled explicitly.

## Recording path

1. Worker handler loads the run and checks terminal state.
2. When `LLM_ENABLED=true`, it calls `usageService.checkQuota(run)`. A denial throws non-retryable `workspace_quota_exceeded` or `workflow_quota_exceeded`; the dead-letter handler marks the run `FAILED` with that error code. The runtime is not called.
3. Worker loads `agent_versions.model_policy` for the run and passes it to the runtime client as `{ modelPolicy }`.
4. After the runtime result passes contract and identity checks, the handler records `result.metadata.llm` through `usageService.recordLlmUsage({ run, llm })` (best-effort; a write error logs `[runs] usage write failed` without details and does not change the run outcome).
5. The worker finishes the run and audits `agent.run.complete` as in CORE-07.

`recordLlmUsage` validates types and ranges. Invalid or missing metadata returns `null` and writes nothing. Unknown fields such as prompt text or keys are dropped.

## Quota rules

- Window: current UTC day (`created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`).
- Counted statuses: `ok` and `failed`. Policy denials (`denied`) do not consume quota.
- Workspace ceiling `LLM_WORKSPACE_DAILY_REQUEST_LIMIT` (default 500), workflow ceiling `LLM_WORKFLOW_DAILY_REQUEST_LIMIT` (default 100). `0` means unlimited.
- Workspace is checked before workflow.
- Quota is enforced by the worker only when `LLM_ENABLED=true`. When disabled, usage rows are still recorded (if present) but runs are not blocked, because no gateway calls happen.
- Quota state in the API: `ok`, `warning` at >= 80% of the limit, `exceeded` at the limit, `unlimited` when limit is `0` or null. `remaining` is never negative.

## HTTP endpoint

`GET /api/workspaces/:workspaceId/usage`

- Auth: Bearer access token, workspace membership, permission `usage.read` (all roles: owner, admin, developer, security_analyst, viewer).
- Query filters: `workflowId` (UUID), `provider` (`^[a-z0-9][a-z0-9._-]{0,79}$`), `limit` (1..100, default 50). Filters apply to `summary`, `byModel`, `byWorkflow` and `recent`.

Response `200 { "usage": { ... } }`:

```json
{
  "summary": {
    "requests": 5, "okRequests": 4, "failedRequests": 1, "deniedRequests": 0,
    "promptTokens": 400, "completionTokens": 160, "totalTokens": 560,
    "totalLatencyMs": 1250, "estimatedCostUsd": 0.004
  },
  "quota": {
    "workspace": { "limit": 500, "used": 5, "remaining": 495, "status": "ok" },
    "workflow": null,
    "window": "UTC day"
  },
  "byModel": [{ "provider": "bansos", "model": "plan-model", "requests": 5, "totalTokens": 560, "estimatedCostUsd": 0.004 }],
  "byWorkflow": [{ "workflowId": "...", "requests": 3, "totalTokens": 336, "estimatedCostUsd": 0.0024 }],
  "recent": [{ "id": "...", "workspaceId": "...", "workflowId": "...", "runId": "...", "provider": "bansos", "model": "plan-model", "status": "ok", "totalTokens": 140, "estimatedCostUsd": 0.001, "createdAt": "..." }],
  "filters": { "workflowId": null, "provider": null, "limit": 50 }
}
```

- `quota.workflow` is filled when `?workflowId=` is given; otherwise it is `null` (no single workflow to report).
- `quota.workspace` and `quota.workflow.used` count all requests for the day, not the filtered subset.
- Errors: `400 invalid_workflow_id`, `invalid_provider`, `invalid_limit`; `401 unauthorized`; `403 forbidden`; `404 workspace_not_found` (also for non-members, as on other workspace routes); `500 internal_error` with no details.
- Recent row keys: `id, workspaceId, workflowId, taskId, runId, agentId, correlationId, provider, model, taskClass, status, promptTokens, completionTokens, totalTokens, tokensEstimated, latencyMs, estimatedCostUsd, costEstimated, attempts, requestId, errorCode, createdAt`.

## Visibility and limits

- Viewers can read usage. No usage data is returned to non-members; they get `404 workspace_not_found`.
- Audit events are not added for usage reads in CORE-08; run completion audits remain as in CORE-07.
- `byModel` and `byWorkflow` return at most 50 groups ordered by request count.
- Quota denial is a hard stop for that run only. It does not disable the agent; later runs are also denied until the UTC day changes or the limit increases.
- No alert delivery (webhook/email) exists. `warning` is visible in the API response only.
- Run deletion is out of scope; usage rows keep `run_id` as a plain UUID without a foreign key so future run retention cannot break the ledger.

## Checks

```bash
npm run db:migrate
npm run test:integration:usage
npm run verify:llm
```
