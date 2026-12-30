# SYNTRA — Command Center (CORE-10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-10 (API), web UI baseline added in Phase 4 / P10 |
| Source of truth | `SYNTRA_01` FR-03; `SYNTRA_02` §8; `SYNTRA_03` §6; `SYNTRA_04` §12; ADR 0010 |
| Code | `apps/api/src/commands/`, migration `0008_command_center_observability.sql` |

## What is implemented

| Requirement | Status | Note |
|---|---|---|
| Classify objectives and identify division(s) (FR-03) | Done baseline | Deterministic keyword classifier; explicit `divisions` override |
| Produce a reviewable plan (FR-03) | Done | One CORE-09 workflow per division with tasks and dependencies; nothing starts before approval |
| Combined GENESIS + AEGIS request (PDF 02 §8) | Done | `command_workflows` links the division workflows; shared `correlation_id` |
| Explicit, permission-checked handoff | Done | `aegis_handoff` approval; AEGIS objective contains only target, scope and artifact refs |
| Approval decisions recorded (FR-10) | Done | `command_approvals` with final-decision trigger and audit |
| Consolidated result | Done baseline | Succeeded task summaries from readable linked workflows |
| Return findings from AEGIS to GENESIS as rework | Not yet | Needs a reviewed rework flow |
| Command Center UI | Done baseline (P10) | `apps/web` route `#/w/:workspaceId/commands`: list, create/classify, plan, AEGIS handoff form, approval decisions, linked workflows and results; live push and settings remain later work |

## States

```text
Command: DRAFT -> AWAITING_APPROVAL -> RUNNING -> COMPLETED | FAILED | CANCELLED
                       \-> CANCELLED (any gate rejected)
Approvals: PENDING -> APPROVED | REJECTED  (final by trigger)
```

- `AWAITING_APPROVAL` gates: `command_plan` always; `aegis_handoff` when AEGIS is required.
- All gates must be approved before the command becomes `RUNNING`. A rejection cancels the command, linked workflows (`PLANNED`), tasks and remaining pending approvals with `approval_rejected`.
- A `RUNNING` command is reconciled on read: when every linked workflow is terminal, the command becomes `COMPLETED` (all completed), `FAILED` (any failed) or `CANCELLED` (any cancelled, no failure).

## Classification

`classifier.js` lowers the objective and matches signal words with word boundaries:

- GENESIS signals: build, app, application, api, backend, frontend, code, software, feature, implement, fix, refactor, test, tests, database, deploy, documentation, endpoint, migration, service, website.
- AEGIS signals: security, vulnerability, threat, incident, forensic(s), evidence, malware, phishing, cyber, siem, logs, log analysis.
- No match defaults to `genesis`. Both match gives `genesis` then `aegis`.
- Only `{ divisions, source, signals }` is stored; the objective text is not copied into classification metadata.

## Handoff boundary

A command that includes AEGIS needs a valid handoff at plan time:

```json
{ "handoff": { "target": "https://staging.example.test", "scope": "Authorized staging assessment only.", "artifactRefs": ["artifact://genesis/build-report"], "investigationId": "optional-investigation-uuid" } }
```

- `target` 1–300 characters, `scope` 1–1000 characters, `artifactRefs` up to 20 strings of 1–200 characters without control characters, `investigationId` an optional UUID. Unknown keys are rejected (`invalid_handoff`).
- The AEGIS workflow objective and task inputs are built only from `target`, `scope` and `artifactRefs`. The GENESIS objective is never passed to AEGIS.
- GENESIS-only commands must not send a handoff (`400 invalid_handoff`).
- Baseline limit: the handoff is declared by the user at plan time. Automatic artifact transfer from GENESIS and the return of findings to GENESIS are deferred until an artifact service and rework rules exist.
- AEG-01 adds an optional `investigationId` on direct AEGIS workflow creation (`POST /workflows`) that needs an `ACTIVE` investigation. AEG-02 gates investigation-linked AEGIS workflows on defined scope, current authorization and at least one evidence item at plan, start and approved plan decision. AEG-10 lets a Command Center handoff name an `investigationId`; the plan transaction checks the same readiness gate and stores the link on the AEGIS workflow. A linked handoff workflow is also re-checked by the dispatch-time AEGIS gate. Missing investigation gives `404 investigation_not_found`; inactive, unscoped, unauthorized or no-evidence cases give the matching `409` code.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/commands` and need a Bearer token and membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| POST | `/` | `commands.manage` + division | `201` `{ command }`; `200` replay | `400 invalid_title/objective/divisions/idempotency_key`; `403 forbidden` (role or division); `404 workspace_not_found` |
| GET | `/` | `commands.read` | `200` `{ commands }` (only commands whose divisions are all readable; optional `status`) | `400 invalid_status`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/:commandId` | `commands.read` + all divisions | `200` `{ command }` with approvals, workflows, results | `403 forbidden`; `404 command_not_found` |
| POST | `/:commandId/plan` | `commands.manage` + all divisions | `200` `{ command }` in `AWAITING_APPROVAL` | `400 invalid_handoff`; `403 forbidden`; `404 command_not_found`, `investigation_not_found`; `409 command_not_plannable`, `no_eligible_agent`, `agent_not_eligible`, `investigation_not_active`, `scope_not_defined`, `authorization_required`, `evidence_required` |
| POST | `/:commandId/approvals/:approvalId/decision` | `commands.manage` + all divisions | `200` `{ command }` | `400 invalid_decision/decision_note`; `403 forbidden`; `404 approval_not_found`; `409 command_not_awaiting_approval`, `approval_already_decided` |

Create body: `{ "title": "Build and assess", "objective": "Build the app and perform a security assessment.", "divisions": ["genesis", "aegis"], "idempotencyKey": "optional-key" }`. Omit `divisions` to use the classifier.

Division rules: owner/admin manage and read both divisions; `developer` creates and reads GENESIS-only commands; `security_analyst` creates and reads AEGIS-only commands; `viewer` reads but cannot manage. A combined command is readable only by roles that can read both divisions.

Plan result: `status: AWAITING_APPROVAL`, `approvals` ordered `command_plan` then `aegis_handoff`, `workflows` ordered GENESIS then AEGIS (each `PLANNED`, three template tasks unless the division template changes), `results: []`.

Decision body: `{ "decision": "approved" | "rejected", "note": "optional" }`.

## Worker flow after approval

```text
all gates approved  -> command RUNNING, started_at set
                    -> each linked workflow: RUNNING, root tasks READY, 'started' checkpoint
                    -> one background_jobs(workflow.tick) per division with the command correlation id
worker              -> existing CORE-09 engine dispatches tasks, retries, checkpoints and completes workflows
GET command         -> aggregate terminal workflows -> COMPLETED | FAILED | CANCELLED once
```

Consolidated results are `{ workflowId, division, taskKey, title, summary }` for tasks in state `SUCCEEDED` with a non-empty result summary. Hidden reasoning is never returned.

## Audit events

Division `core`; metadata stores IDs, divisions, gate, decision, status, counts and error codes only. Objectives, handoff target/scope, artifact refs and approval notes are never audited.

| Action | Outcomes | Metadata |
|---|---|---|
| `command.create` | ok; denied | `{ divisions, source, status, correlationId }` |
| `command.access` | denied | reason |
| `command.plan` | ok; denied | `{ divisions, workflowCount, gates, status }` |
| `command.approval` | ok; denied | `{ approvalId, gate, decision, commandStatus }` |
| `command.start` | ok | `{ divisions, workflowCount, status }` |
| `command.complete` / `command.failed` | ok / error | `{ status, errorCode, workflowCount }` |

## Data model (migration 0008)

- `command_requests`: workspace FK cascade, title 1–160, objective 1–4000, classification JSONB object, status check, handoff JSONB object, correlation id, optional unique idempotency key per workspace, error fields, creator, timestamps with `updated_at` trigger.
- `command_workflows`: PK `(command_id, division)`, unique `(workspace_id, workflow_id)`, composite FKs to command and workflow with cascade.
- `command_approvals`: gate `command_plan`/`aegis_handoff`, JSONB scope, PENDING/APPROVED/REJECTED, requester/decider, note <= 1000, one pending approval per command and gate; trigger `command_approvals_final` makes a decision final.

## Checks

```bash
npm test
npm run test:integration:command-center
npm run verify:command-center
```

Related: `docs/architecture/observability.md`, `docs/architecture/notifications.md`, `docs/architecture/orchestrator.md`, ADR 0010.
