# ADR 0034 — Workflow Artifact Capture (CORE-13)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-31 |
| Scope | Phase 1 / CORE-13 (automatic task result and workflow report artifacts) |
| Related | ADR 0009, ADR 0033 |

## Context

CORE-12 added a workspace artifact service. GENESIS and AEGIS workflow tasks already store run results in `agent_runs.result` and a clipped summary in `workflow_tasks.result_summary`, but nothing copied those results into the artifact store. FR-08 expects result artifact references and FR-14 expects inspect and download of generated outputs. Without a capture step the MVP flow ends with data locked in run records.

## Decision

1. **Capture inside the workflow tick transaction.** `engine-store.js` creates task artifacts when a task run becomes `SUCCEEDED`, and one workflow report artifact when the workflow becomes `COMPLETED`. Status update and artifact insert commit or roll back together.
2. **Build bounded JSON payloads in one module.** `apps/api/src/workflows/artifact-capture.js` builds the task payload with summary and optional `structuredOutput`, and the workflow report with task summaries. Both enforce the 12,288-byte artifact limit by omitting structured output or shortening text and adding a `note`.
3. **Use existing artifact rules.** Division from the workflow; task kind `document` for GENESIS and `report` for AEGIS; workflow report kind `report`; media type `application/json`; SHA-256 and size computed in Node; links to workflow, task, agent and run; SHA-safe filenames.
4. **Keep capture idempotent.** The workflow row lock serialises ticks, and a pre-insert check on workspace, workflow, filename and task id prevents duplicate rows on a repeated tick.
5. **Change no API, permission or schema.** Artifacts appear through the existing CORE-12 routes. No migration, contract, provider, sandbox or web change is added in CORE-13.

## Consequences

- Completed workflow tasks and workflows now have persisted, downloadable artifacts. Users can list them and download JSON bodies subject to CORE-12 permissions and division rules.
- Failures in capture fail the workflow tick transaction; the job retry re-runs the tick from persisted state.
- Capture is limited to orchestrator workflow tasks. Standalone runs, binary outputs, large files, object storage and the web UI remain later work.
- Tests: unit tests for payload bounds, hashing and metadata, plus a live scratch-database integration test that drives `workflowEngine.tick` and checks artifacts, links, API list/download, large-output handling and idempotency.
