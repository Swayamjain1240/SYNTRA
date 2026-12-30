# SYNTRA — AEGIS Foundation and Investigation Management (AEG-01)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-01, extended in AEG-02, AEG-03, AEG-04, AEG-05, AEG-06, AEG-07, AEG-08, AEG-09 and AEG-10 |
| Source of truth | `SYNTRA_01` FR-05, FR-17, NFR-01, NFR-08, §5, §8, §14; `SYNTRA_02` §4 (AEGIS roles arrive in AEG-03 to AEG-09); `SYNTRA_03` §5 steps 1–5; `SYNTRA_04` §6; ADR 0005, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028, ADR 0029 |
| Code | `apps/api/src/aegis/`, migration `0012_aegis_investigations.sql` |

## Scope confirmed from the plan and PDFs

The project plan names AEG-01 "AEGIS Foundation and Investigation Management". The PDFs divide the AEGIS work:

- FR-05: create investigations, define authorized scope, upload evidence and initiate defensive analysis.
- PDF 03 §5 steps 1–2: create the case; name the investigation and select incident type; create the investigation with owner and status.
- PDF 01 §8 and §14: require defined authorization and investigation scope before analysis; accept permitted evidence with provenance; block scoped analysis until authorization and data checks pass.

AEG-01 delivers the investigation record, incident type, owner, status lifecycle and the workflow link. AEG-02 delivers authorization, scope, evidence ingestion and the investigation-linked workflow gate. See `docs/architecture/aegis-scope-evidence.md` and ADR 0022 for AEG-02 details. AEG-01 alone does not store authorization, scope, exclusions, assets, time range or evidence.

## What is implemented

| Requirement (FR-05 / PDF 03 §5) | Status | Note |
|---|---|---|
| Create investigation (step 1) | Done baseline | `POST /aegis/investigations` stores name, objective, workspace, creator as owner, correlation id |
| Name investigation and select incident type (step 2) | Done baseline | `PATCH /:investigationId` edits name and objective; `PUT /:investigationId/configuration` sets `incidentType` and moves to `CONFIGURED` |
| Investigation with owner and status | Done baseline | `createdByUserId` is the owner; status follows `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED` |
| Active investigation boundary for AEGIS workflows | Done baseline | `POST /api/workspaces/:workspaceId/workflows` accepts `investigationId` for `division: "aegis"` and only when the investigation is `ACTIVE` |
| Archive and history | Done baseline | `POST /:investigationId/archive` sets `ARCHIVED` and frees the name; archived rows stay readable and read-only |
| Authorization, scope, exclusions, assets and time range | Done baseline (AEG-02) | `PUT /:investigationId/scope`, `POST`/`DELETE /:investigationId/authorization`; scope locked after `ACTIVE`, scope change clears authorization; see `docs/architecture/aegis-scope-evidence.md` |
| Evidence ingestion, hashing and provenance | Done baseline (AEG-02) | `POST/GET /:investigationId/evidence`; bounded immutable `bytea` evidence with SHA-256, source/time scope checks and metadata-only reads; no download, parsing or sandbox |
| Authorization and data gate before analysis | Done baseline (AEG-02 workflow gate) | Investigation-linked AEGIS workflows need `ACTIVE`, scope, authorization and evidence at plan, start and approved plan decision; task dispatch gate remains later work |
| AEGIS role agents: Threat Intelligence and OSINT | Done baseline (AEG-03) | Two roles, contracts, deterministic/LLM paths and roster install; see `docs/architecture/aegis-agents.md` |
| AEGIS role agents: Network Monitoring and Log Analysis | Done baseline (AEG-04) | Two more roles, contracts, deterministic/LLM paths; roster expanded to four roles; see `docs/architecture/aegis-monitoring-log-agents.md` |
| AEGIS role agents: Anomaly Detection and Vulnerability Analysis | Done baseline (AEG-05) | Two more roles, contracts, deterministic/LLM paths; roster expanded to six roles; see `docs/architecture/aegis-detection-vulnerability-agents.md` |
| AEGIS role agents: Incident Investigation and Digital Forensics | Done baseline (AEG-06) | Two more roles, contracts, deterministic/LLM paths; roster expanded to eight roles; see `docs/architecture/aegis-incident-forensics-agents.md` |
| AEGIS role agents: Identity Security and Malware Analysis | Done baseline (AEG-07) | Two more roles, contracts, deterministic/LLM paths; roster expanded to ten roles; see `docs/architecture/aegis-identity-malware-agents.md` |
| AEGIS role agents: Risk Assessment and Compliance | Done baseline (AEG-08) | Two more roles, contracts, deterministic/LLM paths; roster expanded to twelve roles; see `docs/architecture/aegis-risk-compliance-agents.md` |
| AEGIS role agents: Security Director, Evidence Verification and Security Reporting | Done baseline (AEG-09) | Final three roles, contracts, deterministic/LLM paths; roster expanded to fifteen roles; see `docs/architecture/aegis-director-verification-reporting-agents.md` |
| Investigation orchestration and aggregate reporting | Done baseline (AEG-10) | `POST /:investigationId/orchestration` plans the fixed fifteen-role plan; `GET /:investigationId/report` returns a bounded aggregate of role outputs and evidence metadata only; dispatch-time gate, bounded task metadata and Command Center handoff investigation link added; see `docs/architecture/aegis-orchestration-integration.md` |
| AEGIS UI | Done baseline (P10) | `apps/web` route `#/w/:workspaceId/aegis`: create, configure, scope, authorization grant/revoke, bounded evidence upload, orchestration plan and aggregate report |
| AEGIS evidence download | Not yet | Metadata only; download needs the artifact service and permissions review |

## States

```text
DRAFT --configure--> CONFIGURED --activate--> ACTIVE --archive--> ARCHIVED
  \______________________|_______________________|___________________^
                                   archive (from any state except ARCHIVED)
```

- `PATCH /:investigationId` (name, objective) is allowed only in `DRAFT` and `CONFIGURED` (`409 investigation_not_editable`).
- `PUT /:investigationId/configuration` is allowed only in `DRAFT` and `CONFIGURED` (`409 investigation_not_configurable`). Reconfigure keeps `configured_at`.
- `POST /:investigationId/activate` requires `CONFIGURED` (`409 investigation_not_activatable`).
- `POST /:investigationId/archive` works from `DRAFT`, `CONFIGURED` or `ACTIVE`; a second archive returns `409 investigation_already_archived`.
- Archived investigations are read-only and cannot take new workflows.

## Field rules

- `name`: trimmed text, 1–120 characters, no control characters. Unique per workspace on `lower(name)` while the investigation is not archived (`409 investigation_name_taken`).
- `objective`: trimmed text, 1–4000 characters.
- `incidentType`: required on configuration, one of `incident`, `forensic`, `threat_intel`, `vulnerability`, `identity`, `malware`, `compliance`, `other` (`400 invalid_incident_type`). It is `null` in `DRAFT`.
- `idempotencyKey`: optional `[A-Za-z0-9._:-]{1,120}`; a repeat returns the existing investigation with `200`.

## Roles and division

AEGIS investigations belong to the `aegis` division. `investigations.read` is granted to all roles and `investigations.manage` to non-viewer roles, then the division policy applies:

- `owner`, `admin`, `security_analyst`: read and manage AEGIS investigations.
- `viewer`: read only (`403 forbidden` on create, update, configure, activate, archive).
- `developer`: GENESIS-only; `403 forbidden` (`division_forbidden` in the audit row) on AEGIS investigation routes, and cannot pass `investigationId` to a workflow.
- Non-members and unknown workspaces: `404 workspace_not_found`.

## Investigation boundary on workflows

Migration 0012 adds `workflows.investigation_id` with a composite foreign key to `aegis_investigations (workspace_id, id)` and the check `investigation_id IS NULL OR division = 'aegis'`.

- `POST /api/workspaces/:workspaceId/workflows` accepts an optional `investigationId` for `division: "aegis"`. Other divisions get `400 invalid_investigation`.
- The store requires an investigation in the same workspace (`404 investigation_not_found`) that is `ACTIVE` (`409 investigation_not_active`).
- The workflow response and create audit metadata include `investigationId`.
- The investigation detail response lists linked workflows (IDs, title, status, correlation id, timestamps).
- Deleting an investigation clears `workflows.investigation_id`; no workflow row is deleted.
- Command Center AEGIS workflows can attach an investigation through the optional `handoff.investigationId`. The plan transaction checks the readiness gate and stores `workflows.investigation_id`; handoff without an investigation keeps its previous behavior.
- GENESIS workflows keep the separate `projectId` boundary and the GEN-10 planning gate.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/aegis/investigations` and need a Bearer token and membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| POST | `/` | `investigations.manage` + AEGIS | `201 { investigation }`; `200` replay | `400 invalid_name/invalid_objective/invalid_idempotency_key`; `403 forbidden`; `404 workspace_not_found`; `409 investigation_name_taken` |
| GET | `/` | `investigations.read` + AEGIS | `200 { investigations }` (optional `status`) | `400 invalid_status`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/:investigationId` | `investigations.read` + AEGIS | `200 { investigation }` with linked `workflows` | `403 forbidden`; `404 investigation_not_found` |
| PATCH | `/:investigationId` | `investigations.manage` + AEGIS | `200 { investigation }` | `400 invalid_update/invalid_name/invalid_objective`; `403 forbidden`; `404 investigation_not_found`; `409 investigation_not_editable/investigation_name_taken` |
| PUT | `/:investigationId/configuration` | `investigations.manage` + AEGIS | `200 { investigation }` in `CONFIGURED` | `400 invalid_incident_type`; `403 forbidden`; `404 investigation_not_found`; `409 investigation_not_configurable` |
| POST | `/:investigationId/activate` | `investigations.manage` + AEGIS | `200 { investigation }` in `ACTIVE` | `403 forbidden`; `404 investigation_not_found`; `409 investigation_not_activatable` |
| POST | `/:investigationId/archive` | `investigations.manage` + AEGIS | `200 { investigation }` in `ARCHIVED` | `403 forbidden`; `404 investigation_not_found`; `409 investigation_already_archived` |
| POST | `/:investigationId/orchestration` | `investigations.manage` + AEGIS | `201 { workflow }` planned or awaiting approval with 15 tasks | `400 invalid_orchestration/invalid_idempotency_key`; `403 forbidden`; `404 investigation_not_found`; `409 scope_not_defined/authorization_required/evidence_required/no_eligible_agent/agent_not_eligible` |
| GET | `/:investigationId/report` | `investigations.read` + AEGIS | `200 { report }` aggregate role output and evidence metadata | `403 forbidden`; `404 investigation_not_found` |

Create body: `{ "name": "Suspicious login", "objective": "Investigate repeated failed logins.", "idempotencyKey": "optional-key" }`.

Configure body: `{ "incidentType": "incident" }`.

## Audit events

Division `aegis`; resource type `investigation`. Metadata holds status, correlation id, changed field names or a denial reason only. Investigation name, objective and incident type text are never written to audit metadata.

| Action | Outcomes | Metadata |
|---|---|---|
| `investigation.create` | ok; denied | `{ status, correlationId }` |
| `investigation.access` | denied | reason |
| `investigation.update` | ok; denied | `{ status, changed }` |
| `investigation.configure` | ok; denied | `{ status }` |
| `investigation.activate` | ok; denied | `{ status }` |
| `investigation.archive` | ok; denied | `{ status }` |
| workflow create audit | ok; denied | `investigationId` (plus existing workflow metadata) |
| `investigation.orchestrate` | ok; denied | `{ workflowId, taskCount, requireApproval, status }` or reason |

## Data model (migration 0012)

- `aegis_investigations`: workspace FK cascade, name 1–120, objective 1–4000, `incident_type` check or null, status check, `correlation_id`, optional unique idempotency key per workspace, creator (owner), timestamps with `updated_at` trigger, `configured_at`, `archived_at`; unique active name index on `(workspace_id, lower(name)) WHERE status <> 'ARCHIVED'`; created and status indexes.
- `workflows.investigation_id`: nullable uuid; composite FK `(workspace_id, investigation_id)` to `aegis_investigations (workspace_id, id)` with `ON DELETE SET NULL (investigation_id)`; check `investigation_id IS NULL OR division = 'aegis'`; partial index `(workspace_id, investigation_id)`.

## Checks

```bash
npm test
npm run test:integration:aegis
npm run verify:aegis
```

Related: `docs/architecture/database.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0021.
