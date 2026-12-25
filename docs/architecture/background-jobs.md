# SYNTRA — Background Jobs (CORE-07)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-07 |
| Source of truth | `SYNTRA_01` FR-12, NFR-02, NFR-06; `SYNTRA_03` §7, §8; `SYNTRA_04` §11; ADR 0007 |
| Code | `apps/api/src/jobs/`, migration `0005_agent_runtime_jobs.sql` |

## Purpose

Long work must not hold an API request open (NFR-06), and job state must survive a restart or a lost worker (NFR-02, acceptance criterion). CORE-07 adds a durable job queue in PostgreSQL. PostgreSQL is the source of truth: the API stores a job in the same transaction as the run, and workers claim jobs from the table.

## Queue model (migration 0005)

`background_jobs` columns:

| Column | Rule |
|---|---|
| `id` | uuid primary key |
| `workspace_id` | workspace owner; `ON DELETE CASCADE` |
| `queue` | `core`, `genesis` or `aegis` |
| `job_type` | text, 1–80; CORE-07 registers `agent.run` |
| `payload` | JSONB object; for `agent.run`: `{ "runId": "<uuid>" }` |
| `status` | `pending`, `running`, `succeeded`, `failed`, `cancelled`, `dead_letter` |
| `attempts` / `max_attempts` | attempts so far; cap 1–10 (default 3) |
| `run_at` | next eligible time (backoff delays set this) |
| `lease_owner` / `lease_expires_at` | current worker and lease end |
| `last_error_code` | stable code of the last failure |
| `idempotency_key` | unique per queue when set; run jobs use `run:<runId>` |
| `correlation_id` | request → run → job trace id |
| timestamps | `created_at`, `updated_at`, `finished_at` |

Indexes: `(queue, status, run_at, id)` for claiming, `(status, lease_expires_at)` for stale leases, unique `(queue, idempotency_key)` where set.

## Worker behaviour

1. **Reap stale leases.** A `running` job whose lease has expired goes back to `pending` if attempts remain; otherwise it becomes `dead_letter` with `lease_expired`. For an `agent.run` job this closes the run as `FAILED` (or `TIMED_OUT` for timeout codes).
2. **Claim one job.** `FOR UPDATE SKIP LOCKED` picks the oldest eligible job on a configured queue and sets `running`, `attempts + 1`, lease owner and lease end. Two workers cannot claim the same job at the same time.
3. **Run the handler.** A missing handler dead-letters the job (`unknown_job_type`).
4. **Success.** Job becomes `succeeded`, lease cleared, `finished_at` set.
5. **Failure.** Error codes are sanitized (`^[a-z][a-z0-9_]{1,60}$`, else `job_failed`). A non-retryable error or exhausted attempts dead-letters the job. Otherwise the job goes back to `pending` with exponential backoff (`JOB_RETRY_BASE_MS`, default 1000 ms, doubled per attempt, capped at 60 s).
6. **Dead-letter handler.** For `agent.run`, an open run is closed as `FAILED` (or `TIMED_OUT`) with the last error code and a fixed safe message.

Backoff is deterministic (no jitter). The delay is persisted in `run_at`, so a process restart keeps the schedule.

## Queues and worker pools

- Jobs are routed by agent division: a `genesis` agent job goes to the `genesis` queue; an `aegis` agent job goes to the `aegis` queue. `core` exists for future control-plane jobs.
- Start separate pools with `WORKER_QUEUES=genesis` and `WORKER_QUEUES=aegis` (PDF 04 §9 separate GENESIS and AEGIS worker identities). The default `WORKER_QUEUES=genesis,aegis` serves both queues from one process for local development.
- Queue selection is not an authorization boundary by itself; the run record keeps workspace and division ownership.

## Configuration (optional env keys, defaults in `.env.example`)

| Key | Default | Meaning |
|---|---|---|
| `AI_RUNTIME_URL_LOCAL` | `http://127.0.0.1:${AI_RUNTIME_PORT}` | Host runtime URL for the worker |
| `AI_RUNTIME_INTERNAL_TOKEN` | required secret | Internal runtime header token (fail closed if empty) |
| `WORKER_QUEUES` | `genesis,aegis` | Comma-separated queues this worker serves |
| `JOB_MAX_ATTEMPTS` | `3` | Attempt cap for new `agent.run` jobs (1–10) |
| `JOB_LEASE_SECONDS` | `180` | Lease length for a claimed job; keep it above `EXECUTION_TIMEOUT_SECONDS` |
| `JOB_RETRY_BASE_MS` | `1000` | First retry delay; doubles per attempt |
| `JOB_POLL_INTERVAL_MS` | `1000` | Idle poll interval |
| `EXECUTION_TIMEOUT_SECONDS` | `120` | Run timeout; worker HTTP timeout is this plus 5 s |

## Running

```bash
# Terminal 1: DB migrations (once after changes)
npm run db:migrate

# Terminal 2: Python AI runtime on 127.0.0.1:8000
cd services/ai-runtime && python -m app.server

# Terminal 3: API on 127.0.0.1:4000
npm run api:start

# Terminal 4: worker (serves both queues by default)
npm run worker:start
```

Workers log only fixed lines (`[worker] started queues=... loadedKeys=N`, `[worker] stopped`). Tokens and URLs are not logged.

## Agent run handler

`apps/api/src/jobs/agent-run-handler.js`:

- Reads `payload.runId`; an invalid id is non-retryable (`invalid_job_payload`).
- Skips a missing run or a terminal/cancelled run (the job completes without work).
- Marks the run `ACTIVE` with `started_at` on the first attempt.
- Calls the Python runtime client with the stored validated task.
- Maps runtime client errors: `runtime_timeout` / `runtime_unavailable` / `runtime_error` retry; `runtime_unauthorized`, `invalid_agent_task`, `invalid_agent_result`, `task_too_large`, `runtime_invalid_response` do not retry.
- Validates the returned result with `@syntra/contracts` and checks `taskId`, `workspaceId`, `agentId` against the run. Invalid or mismatched output is non-retryable: the job is dead-lettered and the run is marked `FAILED` with `invalid_agent_result` or `result_mismatch`.
- Reloads the run before saving; if it was cancelled while the runtime worked, the result is discarded.
- Saves the valid result and terminal status, then writes `agent.run.complete` audit metadata `{ status, errorCode }` (no payload).

## Rules for new job types

1. Add the handler to `apps/api/src/jobs/worker-cli.js` and use a stable safe error code class (`JobError`).
2. Keep the payload small and carry IDs, not secrets or large data.
3. Make the handler idempotent or check state before side effects; a lease can expire after work is done.
4. Choose `retryable: false` for deterministic input or contract failures.
5. Add unit tests for the handler and one integration path.

## Limits and follow-ups

- No Redis queue library is used in CORE-07. PDF 04 §15 lists the queue library as a decision to validate; PostgreSQL leases cover the durability, lease and dead-letter requirements now with no extra dependency. Redis stays for cache and future realtime coordination. Re-evaluate before high queue volume.
- Polling only; a notification channel or Redis queue can replace polling later.
- No lease heartbeat: a job that runs longer than `JOB_LEASE_SECONDS` can be re-claimed by another worker. The default lease (180 s) is above the default runtime timeout (120 s) plus the HTTP margin. If you raise `EXECUTION_TIMEOUT_SECONDS`, raise `JOB_LEASE_SECONDS` above it too. A heartbeat is a follow-up; this is a tracked risk in the CORE-07 DUCK review.
- No cancellation of an in-flight runtime HTTP request; the worker discards the result after cancellation.
- No automatic cleanup of old terminal jobs or runs.
- Queue depth and stale leases are exposed by the observability overview (CORE-10); see `docs/architecture/observability.md`. Terminal `workflow.tick` outcomes and quota events create in-app notifications (see `docs/architecture/notifications.md`).

## Checks

```bash
npm test                        # jobs and handler unit tests
npm run test:integration:runtime
npm run verify:runtime
```

Details: ADR 0007, `docs/architecture/agent-runtime.md`.
