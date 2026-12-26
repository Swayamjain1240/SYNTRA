# SYNTRA — Central Orchestrator and Workflow Engine (CORE-09)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-09; role metadata added in GEN-02 |
| Source of truth | `SYNTRA_01` FR-07, FR-12, NFR-02; `SYNTRA_03` §8; `SYNTRA_04` §8; PDF 04 orchestration rules; ADR 0009 |
| Code | `apps/api/src/workflows/`, `apps/api/src/jobs/workflow-tick-handler.js`, migration `0007_workflows_memory.sql` |

## What is implemented

| Requirement | Status | Note |
|---|---|---|
| Decompose objectives into tasks (FR-07) | Done baseline | Deterministic GENESIS and AEGIS templates or custom plan up to 24 tasks |
| Record dependencies (FR-07) | Done | `workflow_task_dependencies` DAG with cycle check; dependent tasks wait for all dependencies |
| Select eligible agents (FR-07) | Done | Active agent in the workflow division with the required capability, or validated explicit `agentId` |
| Safe parallel scheduling (FR-07) | Done | `READY` tasks dispatch up to `max_parallel_tasks` (1–20) per tick |
| Persisted checkpoints and bounded retries (FR-12, NFR-02) | Done | Append-only `workflow_checkpoints`; task retries up to `max_attempts` through `RETRY_WAIT` |
| No workflow state only in memory | Done | All workflow, task, dependency, approval and checkpoint state is in PostgreSQL |
| Plan approval gate | Done | Pending approval by default before start; approve runs, reject cancels |
| Pause, resume, cancel | Done | Persisted transitions; cancel cancels active runs, jobs, approvals and tasks |
| Task-level approval gates and Approval Center UI | Not yet | The only gate is plan-level; Command Center approval gates are in `docs/architecture/command-center.md`; UI is roadmap P10 |
| Cross-division workflows | Not in this engine | Each workflow belongs to one division (`genesis` or `aegis`); the Command Center (CORE-10) links division workflows with an explicit, approved AEGIS handoff |

## States (PDF 03 §8)

```text
Workflow: DRAFT -> PLANNED -> RUNNING -> VERIFYING -> COMPLETED
                 \-> AWAITING_APPROVAL -> RUNNING (approved)
                                        \-> CANCELLED (rejected)
          RUNNING <-> PAUSED
          RUNNING / PLANNED / DRAFT / AWAITING_APPROVAL / PAUSED -> CANCELLED
          RUNNING -> FAILED (task or dispatch failure)

Task: PENDING -> READY -> RUNNING -> SUCCEEDED
                         \-> RETRY_WAIT -> READY
                         \-> FAILED
      pending/ready/retry -> CANCELLED
Approval: PENDING -> APPROVED | REJECTED
```

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/workflows` and need a Bearer token and membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| POST | `/` | `workflows.manage` + division | `201` `{ workflow }`; `200` replay | `400 invalid_division/title/objective/max_parallel_tasks/idempotency_key`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/` | `workflows.read` | `200` `{ workflows }` (own readable divisions, optional `division`, `status`) | `400 invalid_division/status`; `403 forbidden` |
| GET | `/:workflowId` | `workflows.read` + division | `200` `{ workflow }` with tasks, dependencies, approvals, checkpoints | `403 forbidden`; `404 workflow_not_found` |
| POST | `/:workflowId/plan` | `workflows.manage` | `200` `{ workflow }` in `PLANNED` or `AWAITING_APPROVAL` | `400 invalid_plan`, `plan_cycle`; `403 forbidden`; `404 workflow_not_found`; `409 workflow_not_plannable`, `no_eligible_agent`, `agent_not_eligible` |
| POST | `/:workflowId/start` | `workflows.manage` | `200` `{ workflow }` in `RUNNING` | `409 workflow_not_startable` |
| POST | `/:workflowId/approvals/:approvalId/decision` | `workflows.manage` | `200` `{ workflow }`; `RUNNING` or `CANCELLED` | `400 invalid_decision/decision_note`; `404 approval_not_found`; `409 workflow_not_awaiting_approval`, `approval_already_decided` |
| POST | `/:workflowId/pause` | `workflows.manage` | `200` `{ workflow }` in `PAUSED` | `409 workflow_not_pausable` |
| POST | `/:workflowId/resume` | `workflows.manage` | `200` `{ workflow }` in `RUNNING` | `409 workflow_not_resumable` |
| POST | `/:workflowId/cancel` | `workflows.manage` | `200` `{ workflow }` in `CANCELLED` | `409 workflow_not_cancellable` |

Create body: `{ "division": "genesis", "title": "Build API", "objective": "Build a local-first API.", "maxParallelTasks": 4, "idempotencyKey": "optional-key", "projectId": "optional-uuid" }`. `projectId` (GEN-01) is allowed for GENESIS only and must reference an `ACTIVE` project in the same workspace (`400 invalid_project`, `404 project_not_found`, `409 project_not_active`).

Plan body: `{ "requireApproval": true, "tasks": [ { "key": "a", "title": "Task A", "objective": "Optional override", "capability": "project.planning", "agentId": "optional-uuid", "dependsOn": [], "maxAttempts": 2 } ] }`. Omit `tasks` to use the division template. Task keys match `^[a-z0-9][a-z0-9_-]{0,63}$`.

- Division write policy: owner/admin both divisions; `developer` GENESIS only; `security_analyst` AEGIS only; `viewer` cannot manage workflows.
- Division read policy: owner/admin/viewer both divisions; `developer` GENESIS only; `security_analyst` AEGIS only.
- Idempotency key: same workspace and key returns the existing workflow with `200`.

## Worker and engine flow

```text
approve / start / resume  ->  RUNNING + root tasks READY + background_jobs(workflow.tick)
worker claims workflow.tick -> engine.tick(workflowId)
  -> loads up to 5 scoped memory records for workspace + division + workflow
  -> engineStore.tickWorkflow in one transaction (workflow row FOR UPDATE)
       reconcile RUNNING task runs: SUCCEEDED -> task SUCCEEDED; FAILED/TIMED_OUT/CANCELLED/missing
         -> RETRY_WAIT + delayed tick if attempt_count < max_attempts
         -> FAILED -> workflow FAILED, cancel remaining tasks/runs/jobs, checkpoint workflow_failed
       promote PENDING/RETRY_WAIT tasks whose dependencies all SUCCEEDED -> READY
       dispatch READY tasks up to free parallel slots:
         active division agent + supported contract version + valid task contract
         create agent_runs(task) + background_jobs(agent.run) + task RUNNING
       all tasks SUCCEEDED -> VERIFYING checkpoint -> COMPLETED checkpoint
       changed -> progress checkpoint; retry -> delayed workflow.tick job
agent.run finishes or dead-letters -> onRunFinished(run) -> scheduleForRun enqueues workflow.tick
```

- Task runs use unique idempotency keys `wf:<workflowId>:<taskId>:<attempt>`; the run job uses `run:<runId>`.
- Task inputs: `workflow_objective`, one `dependency.<task_key>` per dependency, and up to five `memory.<key>` entries. Descriptions are clipped to 1000 characters and total inputs capped at 50.
- Since GEN-02 the dispatch SELECT also reads `a.slug` and `a.role` and, when present, adds `metadata.agentRole` and `metadata.agentSlug`. Other metadata (`workflowId`, `taskKey`, `attempt`) is unchanged, and tasks without an agent record keep the CORE metadata. The AI runtime uses `agentRole` to route GENESIS tasks to the Product Manager or Business Analyst role executor (see `docs/architecture/genesis-agents.md`).
- A paused or cancelled workflow tick is a no-op, so no task is dispatched for it.
- `WORKFLOW_RETRY_DELAY_MS` (default 1000) sets the task retry delay. In tests use `0`.
- `jobMaxAttempts` is passed to each run job from `JOB_MAX_ATTEMPTS` (bounded 1–10).

## Error codes

`invalid_division`, `division_forbidden` (mapped to `403 forbidden`), `invalid_title`, `invalid_objective`, `invalid_max_parallel_tasks`, `invalid_idempotency_key`, `invalid_status`, `invalid_plan`, `plan_cycle`, `no_eligible_agent`, `agent_not_eligible`, `workflow_not_found`, `workflow_not_plannable`, `workflow_not_startable`, `workflow_not_awaiting_approval`, `approval_not_found`, `approval_already_decided`, `workflow_not_pausable`, `workflow_not_resumable`, `workflow_not_cancellable`, `invalid_decision`, `invalid_decision_note`.

Unexpected errors return `500 internal_error` with no details. Workflow IDs that are not UUIDs return `404 workflow_not_found`.

## Data model (migration 0007)

- `workflows`: workspace FK cascade, division check, title 1–160, objective 1–4000, status check, optional idempotency key (unique per workspace), correlation id, `max_parallel_tasks` 1–20, error code/message, creator, timestamps with `updated_at` trigger.
- `workflow_tasks`: composite FK to workflow cascade, composite FK to active/any workspace agent (`ON DELETE RESTRICT`), key regex, position, objective, capability, agent, attempts 1–10, `attempt_count`, status check, plain `run_id` uuid, result summary up to 4000, error fields, ready/start/finish timestamps, unique `(workflow_id, task_key)`.
- `workflow_task_dependencies`: PK `(task_id, depends_on_task_id)`, no self dependency, composite FKs to tasks and workflow.
- `workflow_approvals`: gate, JSONB scope, PENDING/APPROVED/REJECTED, requester and decider, note up to 1000, one pending approval per workflow gate; trigger `workflow_approvals_final` makes a decision final.
- `workflow_checkpoints`: sequence per workflow, label, JSONB state, append-only trigger `workflow_checkpoints_no_update`.
- `agent_runs.workflow_id` and `task_id` (plain UUIDs from CORE-07) are now populated by the orchestrator; `agent_runs` has no workflow foreign key.

## Audit events

Division `core`; metadata stores IDs, task keys, attempts, status and error codes only. No objective text, memory content or approval notes.

| Action | Outcomes | Metadata |
|---|---|---|
| `workflow.create` | ok; denied | `{ division, status, maxParallelTasks, correlationId }` |
| `workflow.access` | denied | reason |
| `workflow.plan` | ok; denied | `{ taskCount, requireApproval, status }` |
| `workflow.start` / `pause` / `resume` / `cancel` | ok; denied | `{ status }` |
| `workflow.approval` | ok; denied | `{ approvalId, decision }` |
| `workflow.task_dispatch` / `task_complete` / `task_retry` / `failed` / `complete` | ok; error | `{ taskKey, errorCode, attempt }` (worker) |

## Security notes and limits

- Every query is scoped by `workspace_id`; cross-workspace and non-member access returns `404 workspace_not_found`.
- The tick transaction locks the workflow row, so two workers cannot dispatch the same task twice. A worker crash is covered by job lease recovery in `background-jobs.md`.
- Task dispatch re-checks agent lifecycle, division and contract version before creating a run. A changed agent fails the workflow with `agent_not_active`, `contract_version_mismatch` or `invalid_workflow_task`.
- Orchestration does not call an LLM, tool or shell. Execution stays inside the existing run contract and runtime.
- Task input includes dependency summaries and memory content; do not store secrets in objectives or memory. Audit metadata never copies content.

## Checks

```bash
npm test
npm run test:integration:workflows
npm run verify:workflows
```

Details: `docs/architecture/memory.md`, ADR 0009.
