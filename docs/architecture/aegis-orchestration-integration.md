# SYNTRA — AEGIS Investigation Orchestration, Validation and Integration (AEG-10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-10 |
| Source of truth | `SYNTRA_01` FR-05, FR-07, FR-09, FR-10, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 1–7; `SYNTRA_04` §8–§9; ADR 0006, 0008, 0021, 0022, 0029, 0030 |
| Code | `apps/api/src/aegis/operations-integration.js`, `report.js`, `store-report.js`, `routes.js`, `service.js`; `apps/api/src/workflows/planner.js`, `aegis-gate.js`, `task-builder.js`, `engine-store.js`; `apps/api/src/commands/validation.js`, `store-plan-workflow.js`, `store-plan.js`, `context.js` |

## Scope confirmed from the plan and PDFs

The project plan names AEG-10 "Investigation Orchestration, Security Validation and Integration".

- PDF 03 §5 steps 1–7: create a case; define scope; supply evidence; plan the investigation by reviewing proposed steps and agents; analyze in controlled conditions; review findings with evidence, confidence, facts versus hypotheses and limitations; report with traceable evidence and remediation guidance.
- PDF 01 FR-05, FR-07, FR-09, FR-10, FR-11, FR-17: investigation management, evidence provenance, explicit approval, facts versus hypotheses, confidence and limitations, human authorization, and no silent active actions.
- PDF 04 §8–§9: uploads are untrusted, active actions need explicit authorization, and real AEGIS evidence must not go to the experimental provider.

AEG-10 adds the deterministic orchestration entry point, the dispatch-time readiness gate, bounded investigation metadata in task inputs, Command Center handoff linking and an aggregate report. It does not parse evidence content, run active actions, publish reports, persist findings or call an external provider. Those remain later work and are listed below.

## What is implemented

### 1. Deterministic investigation orchestration

`POST /api/workspaces/:workspaceId/aegis/investigations/:investigationId/orchestration`

- Permission: `investigations.manage` plus AEGIS division management (owner, admin, security_analyst). Viewer gets `403 forbidden`; developer gets `403 forbidden` (division); non-members get `404 workspace_not_found`.
- Body: `{}` or `{ "requireApproval": true|false, "idempotencyKey": "optional-key" }`. Unknown keys give `400 invalid_orchestration`.
- The service creates an `aegis` workflow linked to the investigation (`title` = `Investigation: <name>`, `objective` = investigation objective, `maxParallelTasks` = 4), then plans the fixed fifteen-task graph `AEGIS_INVESTIGATION_PLAN` from `apps/api/src/workflows/planner.js`.
- Task graph: `threat` -> `osint`, `network`; `network` -> `logs`; `logs` -> `anomaly`, `vulnerability`, `forensics`, `identity`; `anomaly` + `vulnerability` -> `incident`; `forensics` -> `malware`; `incident` + `identity` -> `risk`; `risk` -> `compliance`, `verification`; `compliance` -> `director`; `director` + `verification` -> `reporting`.
- Agent selection uses the existing capability match over active AEGIS agents. A missing active role agent gives `409 no_eligible_agent`; an explicit agent mismatch gives `409 agent_not_eligible`. The AEGIS workflow gate (ACTIVE, scope, authorization, evidence) runs through the normal workflow plan path. If planning fails, the draft workflow is cancelled best-effort and the error code is returned.
- Body `requireApproval` defaults to `true` (status `AWAITING_APPROVAL`); `false` gives `PLANNED`. Response: `201 { workflow }` with the full workflow detail.
- Audit: `investigation.orchestrate`, division `aegis`, resource type `investigation`, resource id is the investigation id; metadata holds `workflowId`, `taskCount: 15`, `requireApproval` and `status` only. Denials hold `reason`.

### 2. Dispatch-time AEGIS gate

`apps/api/src/workflows/engine-store.js` re-checks the AEGIS gate inside the tick transaction before dispatching a task for an investigation-linked AEGIS workflow.

- The check runs only when at least one task is `READY` for dispatch.
- `loadAegisGate` checks the investigation is `ACTIVE`, scope is defined, authorization is present and evidence count is above zero.
- A failure fails the workflow with the stable blocker code (`investigation_not_found`, `investigation_not_active`, `scope_not_defined`, `authorization_required` or `evidence_required`), cancels running tasks and jobs, writes a `workflow_failed` checkpoint and audits `workflow.failed`. No task is dispatched.
- A task already running with no new dispatch is not stopped by this check; the next dispatch attempt is blocked.

### 3. Bounded investigation metadata in AEGIS task inputs

`loadAegisInvestigationMetadata` loads only `name`, `objective`, `incident_type`, scope assets, scope time range and scope exclusions. `buildAgentTask` adds up to 1000 characters per input:

- `investigation.name`
- `investigation.objective`
- `investigation.incident_type`
- `investigation.assets`
- `investigation.exclusions`
- `investigation.scope` (combined assets, time range and exclusions text)

Evidence bytes, evidence filenames, hashes and content are never selected or added. GENESIS task behavior is unchanged.

### 4. Command Center handoff investigation linking

- Handoff accepts an optional `investigationId` (UUID) in addition to `target`, `scope` and `artifactRefs`. A bad value gives `400 invalid_handoff`; unknown keys stay rejected.
- When a planned AEGIS command workflow has an `investigationId`, the plan transaction checks the same readiness gate: missing gives `404 investigation_not_found`; inactive gives `409 investigation_not_active`; missing scope, authorization or evidence gives the matching `409` code. The AEGIS workflow row is inserted with `investigation_id`, so dispatch-time gating covers it too.
- The handoff object and the `aegis_handoff` approval `scope` record the investigation id (a UUID only). Handoff text is still never audited.
- GENESIS-only commands still reject a handoff, and existing handoff commands without an investigation keep their behavior.

### 5. Aggregate investigation report

`GET /api/workspaces/:workspaceId/aegis/investigations/:investigationId/report`

- Permission: `investigations.read` plus AEGIS read access (owner, admin, security_analyst, viewer). Non-members `404 workspace_not_found`; developer `403 forbidden`; missing investigation `404 investigation_not_found`.
- Read-only; deterministically aggregates the latest bounded AEGIS workflows, tasks, structured role outputs (`agent_runs.result.metadata.structuredOutput`) and evidence metadata.
- Response: `200 { report }` with `investigationId`, `workspaceId`, `generatedAt`, `status` (`EMPTY`, `IN_PROGRESS`, `INCOMPLETE`, `COMPLETE`), `investigation` summary, `counts`, bounded `workflows` (max 50), `contributions` (max 200), `findings` (max 100), `remediations` (max 50), `limitations`, `assumptions`, `unresolvedQuestions`, `sources`, `evidence` metadata (max 100, no content) and `disclaimers`.
- Each contribution and finding keeps provenance (`workflowId`, `taskKey`, role, schema). Output fields are clipped and only known fields are copied; raw task inputs, raw result JSON, prompts and hidden reasoning are excluded.
- The disclaimer states that the report is an aggregate of role outputs and metadata, is not independently verified, and that no evidence content was parsed and no active action or provider call was made.
- No report persistence, publishing, distribution or export exists. No migration is added.

## Error codes

| Code | HTTP | Where |
|---|---|---|
| `invalid_orchestration` | 400 | orchestration body keys or `requireApproval` type |
| `invalid_idempotency_key` | 400 | orchestration idempotency key |
| `invalid_handoff` | 400 | bad or unknown handoff fields including `investigationId` |
| `forbidden` | 403 | role or division policy |
| `investigation_not_found` | 404 | missing investigation on orchestration, report or command plan |
| `investigation_not_active` | 409 | not ACTIVE on command handoff plan |
| `scope_not_defined` / `authorization_required` / `evidence_required` | 409 | workflow gate, command plan or dispatch-time gate |
| `no_eligible_agent` / `agent_not_eligible` | 409 | missing or mismatched active AEGIS role agent |
| `orchestration_unavailable` | 503 | workflow service is not wired |

## Tests and checks

- Unit: `apps/api/test/aegis-integration.test.js`, `workflow-planner.test.js`, `commands-service.test.js`.
- Integration: `tests/integration/aegis-agents.integration.test.js` (orchestration, metadata inputs, dispatch gate on revoked authorization, aggregate report, no evidence bytes) and `tests/integration/command-center.integration.test.js` (handoff investigation link and readiness errors).
- Static: `npm run verify:aegis-agents` (extended for AEG-10), plus existing verify scripts.

## Missing or deferred

- Persisted findings, reports, versions, review decisions and evidence links (needs a later migration and review rules).
- Evidence content parsing, corpus correlation, hash re-check verification, isolated sandbox and artifact download.
- Active scanning, containment, remediation and escalation routing (need explicit human authorization and reviewed tools).
- Report publishing, export, distribution, UI and notifications.
- Hard AEGIS provider guard/redaction for pasted evidence in free text.
- Migration 0013 has not been applied to the main local database.
