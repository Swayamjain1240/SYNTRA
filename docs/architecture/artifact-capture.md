# SYNTRA — Workflow Artifact Capture (CORE-13)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-13 (FR-08, FR-14, FR-17) |
| Source of truth | `SYNTRA_01` FR-08, FR-14, FR-17, NFR-05; `SYNTRA_02` §6, P6, P7; ADR 0033, ADR 0034 |
| Code | `apps/api/src/workflows/artifact-capture.js`, `apps/api/src/workflows/engine-store.js` |
| Related | `docs/architecture/artifacts.md`, `docs/architecture/orchestrator.md` |

## Purpose

Before CORE-13, role outputs stayed in `agent_runs.result`, task summaries and workflow state. FR-08 says agent results include artifact references, and FR-14 says users can inspect and download outputs. CORE-13 saves completed workflow task results and a workflow completion report as workspace artifacts in the same database transaction that completes the task or workflow.

## Behavior

- **Task artifact:** when a RUNNING task's agent run is `SUCCEEDED`, the engine tick creates one artifact for that task and run.
  - Division: workflow division.
  - Kind: `document` for `genesis`, `report` for `aegis`.
  - Title: `<task title> result` (max 200 characters).
  - Filename: `task-<taskKey>.json` with unsafe characters replaced.
  - Media type: `application/json`.
  - Content: JSON with `type: "task-result"`, workflow, task, run and agent ids, task key and title, division, status, summary (up to 4000 characters) and `structuredOutput` when it fits.
  - Links: `workflowId`, `taskId`, `agentId`, `runId`; creator is the workflow creator; correlation id is the workflow correlation id.
- **Workflow report:** when every task has succeeded and the workflow moves to `COMPLETED`, the engine creates one report artifact.
  - Kind: `report`.
  - Title: `<workflow title> report`.
  - Filename: `workflow-<workflowId>.json`.
  - Content: JSON with `type: "workflow-report"`, workflow metadata, task count and a bounded list of task key, title, status and summary.
  - Links: `workflowId` only.
- **Size limit:** content is JSON capped at the artifact service limit of 12,288 bytes. If `structuredOutput` makes a task artifact too large, it is omitted and a `note` explains this. If the summary is still too long, it is shortened. A workflow report shortens task summaries and then limits the task list to 20 with a `note`.
- **Idempotency:** the workflow row lock serialises ticks. Before insert, the engine checks for an existing artifact with the same workflow, filename and task id. A repeated or retried tick does not create duplicates.
- **Failure behavior:** the artifact insert runs inside the workflow tick transaction. A failed insert rolls back the task or workflow status update, so the tick job can retry safely.
- **Audit:** the artifact rows are readable and downloadable through the CORE-12 artifact API, which writes `artifact.download` audit rows. The workflow tick audit events are unchanged.

## Limits and deferred work

- Capture happens only for workflow tasks that go through the orchestrator tick. Standalone agent runs through `/agents/:agentId/runs` do not create artifacts yet.
- Captured artifacts are limited to 12,288 bytes of JSON. Large generated files, binary output and full source trees need object storage and a larger reviewed limit.
- No sandbox exists. Captured content is data from the runtime, not executed code.
- AEGIS evidence bytes are still separate in `aegis_evidence`; captured AEGIS reports reference the workflow and task only.
- No web artifacts view is part of CORE-13; API list and download work.

## Checks

```bash
npm test                               # unit tests for bounded payload builders and capture metadata
npm run test:integration:capture       # live engine tick test on scratch DB syntra_capture_test (created and dropped)
npm run verify:artifacts               # static checks for artifact service and capture wiring
```
