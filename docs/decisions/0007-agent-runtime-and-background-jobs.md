# ADR 0007 — Agent Runtime and Background Job Foundation

| Field | Value |
|---|---|
| Date | 2026-12-24 |
| Status | Accepted for Phase 1 / CORE-07 |
| Related | FR-08, FR-12, FR-09, NFR-01, NFR-02, NFR-06, NFR-08; `SYNTRA_01` §6–§10; `SYNTRA_02` §5, §6, P3, P4; `SYNTRA_03` §7–§9; `SYNTRA_04` §8–§12; ADR 0003, ADR 0006; `docs/architecture/agent-runtime.md`; `docs/architecture/background-jobs.md` |

## Context

- FR-08 requires schema-validated inputs and structured outputs for agent execution. CORE-06 created the contracts but nothing enforced them at run time.
- FR-12 and NFR-02 require persisted state, bounded retries, timeouts, idempotency and recoverable jobs. NFR-06 says long AI work must run asynchronously.
- PDF 03 §8 defines agent run states `CREATED → ACTIVE → SUCCEEDED / FAILED / TIMED_OUT / CANCELLED`.
- PDF 04 §11 requires durable queue semantics, task leases, bounded retries, dead-letter handling, idempotency keys and reconciliation of stale work after worker loss.
- PDF 04 §15 leaves the queue library open until Node/Python worker ownership is defined; PDF 02 P3 names a background-job foundation.
- The local baseline is zero-budget and local-first. PostgreSQL is already the source of truth; Redis is present in Compose.

## Decision

1. **Durable queue in PostgreSQL, not Redis, for CORE-07.** Add a `background_jobs` table (migration 0005). Claims use `FOR UPDATE SKIP LOCKED` plus a lease; retries use persisted `run_at` backoff; final failures go to `dead_letter`. This needs no new dependency and gives the same durability guarantees as a Redis queue. Redis stays for cache and future realtime coordination. The queue library decision is recorded here and can be revisited if polling or volume becomes a limit.
2. **Worker ownership: Node worker process.** The control plane owns persistence, permissions, audit and contracts. `apps/api/src/jobs/worker-cli.js` (script `npm run worker:start`) runs background jobs. It routes by queue (`genesis`, `aegis`, `core`); `WORKER_QUEUES` selects one or both division queues so GENESIS and AEGIS pools can scale and run separately.
3. **Python AI runtime executes one task per call.** `services/ai-runtime` is a FastAPI app with pinned `requirements.txt`, typed config (`app/config.py`), contract validation (`app/contracts.py`) and a base executor (`app/runtime.py`). The Node worker calls `POST /internal/agent-runs/execute` with `x-internal-token`; the runtime binds to `127.0.0.1`.
4. **Run records in migration 0005.** `agent_runs` stores workspace, agent, agent version, task id, workflow id, division, contract version, state, idempotency key, correlation id, validated task JSON, validated result JSON, error code/message and timestamps. Composite FK `(workspace_id, agent_id, agent_version_id)` ties a run to the exact immutable version. Migration 0005 adds the needed unique constraint on `agent_versions`; 0004 is not edited.
5. **Contract enforcement on both sides.** The API validates `agent-task` before storing a run; the runtime validates the task again and validates its result before returning it; the worker validates `agent-result` again and checks `taskId`/`workspaceId`/`agentId` against the run. Invalid results are rejected and dead-lettered (`invalid_agent_result`, `result_mismatch`), never saved. Python reads the same JSON Schema files and repeats the subset validator; parity tests in both languages cover the same cases. If the schemas change, update both validators and tests.
6. **No model call, tool call, shell or code execution in CORE-07.** The base executor returns a deterministic, valid `SUCCEEDED` result marked `modelCalled: false`, `toolCalled: false`. Timeout returns a valid `TIMED_OUT` result; executor exceptions return a valid `FAILED` result. Real model access belongs to the LLM Gateway (CORE-08); tool policy and isolated sandboxes belong to the tool broker/sandbox phase. Execution limit settings exist in config only and are not yet enforced as an OS sandbox.
7. **Run permissions and API.** Add `agents.run` to the workspace permission matrix for owner, admin, developer and security_analyst; viewer is read-only. Routes under `/api/workspaces/:workspaceId/agents/:agentId/runs`: create, list, read, cancel. Only `active` agents run (`409 agent_not_active`). Idempotency keys are unique per workspace; a replay returns `200` with the existing run.
8. **Cancellation and reconciliation.** Cancel sets the run `CANCELLED` and cancels pending/running jobs for it. The worker skips cancelled runs, discards late results, reaps expired leases and closes open runs when a job is dead-lettered.
9. **Security boundaries.** Internal token is required and compared in constant time; it is never logged, returned, stored in audit rows or included in errors. Error responses and audit metadata carry stable codes and IDs only, not task payloads or runtime internals. Audit actions: `agent.run.create`, `agent.run.access`, `agent.run.cancel`, `agent.run.complete`.
10. **Deferred:** LLM Gateway providers and usage (CORE-08); tool registry/broker and isolated sandbox; workflow/task orchestration and memory (CORE-09); roster seeding; Redis-backed queue or notification; lease heartbeat; automatic retention cleanup of runs/jobs; push notification of new jobs.

## Consequences

- Runs and jobs survive API and worker restarts; a stale `running` job is reconciled after its lease expires.
- One extra long-running local process (worker) is needed for execution; without it, runs stay `CREATED` and jobs stay `pending`. This is by design and documented in the runbook.
- The worker polls the database. At high volume this adds query load; indexes on `(queue, status, run_at, id)` bound the claim cost.
- Lease expiry can re-claim a job that runs longer than `JOB_LEASE_SECONDS` and has no heartbeat. Defaults are a 180 s lease, a 120 s runtime timeout and a 125 s worker HTTP timeout, so the defaults do not overlap. Operators who raise the timeout must raise the lease above it. A heartbeat is a follow-up; tracked as a risk in DUCK review section 14.
- Duplicating the subset validator in Python creates drift risk. Both read the same schema files and run matching test vectors; a full JSON Schema engine remains a future option.
- Python thread-pool timeout bounds the response but cannot kill a stuck thread. Hard resource and network isolation requires the sandbox phase.
