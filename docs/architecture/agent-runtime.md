# SYNTRA — Agent Runtime (CORE-07)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-07 |
| Source of truth | `SYNTRA_01` FR-08, FR-12, NFR-02, NFR-06; `SYNTRA_02` §5, §6, P3, P4; `SYNTRA_03` §7, §8, §9; `SYNTRA_04` §8, §11; ADR 0007 |
| Code | `services/ai-runtime/app/`, `apps/api/src/runs/`, `apps/api/src/runtime/`, migration `0005_agent_runtime_jobs.sql` |

## What is implemented

| Requirement | Status | Note |
|---|---|---|
| Schema-validated task input (FR-08) | Done | API and Python runtime both call the `agent-task` contract check before work |
| Structured result with status, outputs, artifacts, metadata (FR-08) | Done | API and Python runtime both call the `agent-result` contract check before saving |
| Run record with states (PDF 03 §8) | Done | `CREATED → ACTIVE → SUCCEEDED / FAILED / TIMED_OUT / CANCELLED` in `agent_runs` |
| Asynchronous execution (NFR-06) | Done | `POST .../runs` stores the run and a job; a worker executes it |
| Bounded retries and dead-letter (FR-12, NFR-02) | Done | Worker retries up to `max_attempts` with backoff, then dead-letters |
| Timeout (NFR-02) | Done | Runtime time limit and HTTP client timeout; final timeout becomes `TIMED_OUT` |
| LLM provider call (CORE-08) | Done | Gateway in `app/llm/`; disabled by default returns the CORE-07 base executor result. When enabled, the worker passes `modelPolicy` and the gateway calls the provider. See `llm-gateway.md` |
| Tool execution / sandbox (FR-09) | Not yet | No tool call and no shell or code execution exists |
| Workflow/task orchestration (CORE-09) | Done baseline | Workflow engine creates task runs and dispatch jobs with contract-validated inputs; see `docs/architecture/orchestrator.md` |

## Run lifecycle

```text
API POST /runs  ──►  agent_runs: CREATED  +  background_jobs: pending
Worker claim    ──►  agent_runs: ACTIVE   +  background_jobs: running (lease)
Runtime result  ──►  SUCCEEDED / FAILED / TIMED_OUT / CANCELLED  (valid result saved)
Runtime error   ──►  retry (bounded)  ──►  dead_letter  ──►  run FAILED or TIMED_OUT
API cancel      ──►  run CANCELLED, job cancelled, worker discards any late result
```

- Every run stores `task_id`, `workflow_id`, `agent_id`, `agent_version_id`, `division`, `contract_version`, `correlation_id` and the validated task JSON.
- The agent version is the current newest version at creation time. The version must be active and its `contract_version` must match the task.
- A valid terminal result from the runtime (including a valid `FAILED` or `TIMED_OUT` result) completes the job. Invalid runtime output is rejected (`invalid_agent_result`) and dead-lettered.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/agents/:agentId/runs` and need a Bearer access token and workspace membership.

| Method | Path | Permission | Success | Errors |
|---|---|---|---|---|
| POST | `/` | `agents.run` | `201` new `{ run }`; `200` replay with same idempotency key | `400 invalid_agent_task`, `task_mismatch`, `contract_version_mismatch`, `invalid_idempotency_key`; `403 forbidden`; `404 workspace_not_found`, `agent_not_found`; `409 agent_not_active` |
| GET | `/` | `agents.read` | `200` `{ runs }` (newest 100, optional `?status=`) | `400 invalid_status`; `404 workspace_not_found`, `agent_not_found` |
| GET | `/:runId` | `agents.read` | `200` `{ run }` | `404 workspace_not_found`, `agent_not_found`, `run_not_found` |
| POST | `/:runId/cancel` | `agents.run` | `200` `{ run }` status `CANCELLED` | `403 forbidden`; `404 workspace_not_found`, `agent_not_found`, `run_not_found`; `409 run_not_cancellable` |

Request body for POST:

```json
{
  "task": {
    "contractVersion": "1.0",
    "taskId": "55555555-5555-4555-8555-555555555555",
    "workspaceId": "<workspaceId>",
    "workflowId": "66666666-6666-4666-8666-666666666666",
    "agentId": "<agentId>",
    "division": "genesis",
    "objective": "Plan the backend work.",
    "inputs": [],
    "constraints": []
  },
  "idempotencyKey": "optional-key-1"
}
```

- `task.workspaceId` and `task.agentId` must match the route. `task.division` must match the agent division.
- Only an `active` agent can run. Draft, disabled and retired agents return `409 agent_not_active`.
- `agents.run` is allowed for owner, admin, developer and security_analyst. Viewer cannot create or cancel runs. All roles can read runs.
- Role permission is added to the existing workspace matrix in `apps/api/src/workspaces/permissions.js` (see `docs/architecture/workspaces.md`).
- Idempotency: the same `idempotencyKey` in one workspace returns the existing run with `200`; it does not create a second run or job. Key pattern: `^[A-Za-z0-9._:-]{1,120}$`.
- A run response: `{ id, workspaceId, agentId, agentVersionId, taskId, workflowId, division, contractVersion, status, task, result, error, idempotencyKey, correlationId, createdAt, startedAt, finishedAt, updatedAt }`. `error` is `{ code, message }` or `null`.
- `status` query values: `CREATED`, `ACTIVE`, `SUCCEEDED`, `FAILED`, `TIMED_OUT`, `CANCELLED`.

## Python AI runtime

`services/ai-runtime` is a FastAPI app with pinned dependencies in `requirements.txt` (FastAPI 0.142.2, Starlette 1.7.0, Pydantic 2.14.4, Uvicorn 0.54.0, httpx 0.28.1 for tests).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | None | `200 { status: "ok", app, env }` |
| POST | `/internal/agent-runs/execute` | `x-internal-token` header | Validate task, execute base task, validate result, return result |

- The runtime binds to `127.0.0.1` only (`AI_RUNTIME_PORT`, default 8000). It reads the root `.env` through `app/env.py`.
- `app/config.py` supplies typed frozen config and requires `AI_RUNTIME_INTERNAL_TOKEN` through `get_secret`; missing values fail closed with key names only.
- Token check uses constant-time comparison. Wrong or missing token returns `401 { error: "unauthorized" }`.
- Limits: request body 64 KiB (`413 payload_too_large`), timeout `EXECUTION_TIMEOUT_SECONDS` (default 120), plus `EXECUTION_MEMORY_LIMIT_MB`, `EXECUTION_CPU_LIMIT`, `EXECUTION_NETWORK_ENABLED` in config for the future sandbox.
- Invalid task JSON or contract: `400 invalid_agent_task` (malformed JSON: `400 invalid_json`). Invalid result from the executor: `422 invalid_agent_result`. Unexpected errors: `500 internal_error`. No payload values or stack traces are returned.
- The base executor makes **no model call, no tool call and no shell call**. It returns a valid `SUCCEEDED` result with the objective text and `metadata: { runtime, executor, modelCalled: false, toolCalled: false }`. A timeout returns a valid `TIMED_OUT` result with error code `execution_timeout`; an executor exception returns a valid `FAILED` result with error code `executor_error`.
- Contract validation in Python (`app/contracts.py`) reads the same JSON Schema files from `packages/contracts/schemas/v1/` and implements the same keyword subset as `@syntra/contracts`. Tests cover the same cases in both runtimes to limit drift.

## Contract checks on both sides

1. API validates `agent-task` before creating a run. Invalid tasks never reach a job.
2. Python runtime validates the task again before execution.
3. Python runtime validates the result before returning it.
4. API worker validates the result again and checks that `taskId`, `workspaceId` and `agentId` match the stored run. An invalid or mismatched result is dead-lettered and the run is marked `FAILED` with a stable error code.

## Data model (migration 0005)

- `agent_runs`: `workspace_id`, `agent_id`, `agent_version_id` (composite FK to `agent_versions` keeps workspace, agent and version consistent), `task_id`, `workflow_id`, `division`, `contract_version`, `status` (6 states), `idempotency_key` (unique per workspace when set), `correlation_id`, `task` JSONB, `result` JSONB (nullable), `error_code`, `error_message`, `created_by_user_id`, timestamps with `updated_at` trigger.
- Indexes: `(workspace_id, agent_id, created_at DESC, id DESC)`, `(workspace_id, status)`, unique `(workspace_id, idempotency_key)` where set.
- `agent_versions` gains a unique `(workspace_id, agent_id, id)` constraint in 0005 to support the composite run FK. Migration 0004 is not edited.

## Audit events

Division `core`; no task payload, result payload, email, password or token in metadata.

| Action | Outcomes | Metadata |
|---|---|---|
| `agent.run.create` | ok, denied | `{ division, status, correlationId }`; denied reason |
| `agent.run.access` | denied | reason (`not_member`, `insufficient_role`, `agent_not_found`, `run_not_found`) |
| `agent.run.cancel` | ok, denied | `{ status: "CANCELLED" }`; denied reason |
| `agent.run.complete` | ok, error | `{ status, errorCode }` (worker) |

## Security notes and limits

- Every query is scoped by `workspace_id`, and cross-workspace runs return `404`.
- The internal runtime token stays server-side. It is sent only to the runtime endpoint, is never returned in responses, never written to audit rows and never printed by the worker.
- CORE-08 adds the LLM Gateway (`services/ai-runtime/app/llm/`). No direct provider call may be added outside it. With `LLM_ENABLED=false` no provider key is needed and the base executor runs as in CORE-07. See `docs/architecture/llm-gateway.md` and `docs/architecture/usage.md`.
- No sandbox container exists yet. `EXECUTION_TIMEOUT_SECONDS` etc. are read now; CPU, memory, disk and network isolation belong to the sandbox/tool broker phase. Do not execute untrusted code in this runtime.
- The Python timeout uses a thread pool; a stuck thread cannot be force-killed. It is a bound for the response, not a hard sandbox limit.

## Checks

```bash
python -m unittest discover -s services/ai-runtime/tests -v
npm test
npm run test:integration:runtime
npm run verify:runtime
npm run verify:llm
```

Details: `docs/architecture/background-jobs.md`, `docs/architecture/agent-contracts.md`, ADR 0007.
