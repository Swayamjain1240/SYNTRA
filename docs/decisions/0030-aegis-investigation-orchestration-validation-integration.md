# ADR 0030 — AEGIS Investigation Orchestration, Validation and Integration (AEG-10)

- **Status:** Accepted
- **Date:** 2026-12-30
- **Phase / milestone:** Phase 3 / AEG-10
- **Source of truth:** `SYNTRA_01` FR-05, FR-07, FR-09, FR-10, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 1–7; `SYNTRA_04` §8–§9
- **Related:** ADR 0006, ADR 0009, ADR 0010, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028, ADR 0029

## Context

All fifteen AEGIS role agents exist after AEG-09, but a user had to build the plan manually. The AEGIS workflow gate ran at plan, start and approved plan decision only. Task inputs did not include investigation metadata. Command Center handoff workflows could not link to an investigation. PDF 03 §5 steps 1–7 describe a plan, controlled analysis, review and report flow. PDF 01 §8/§14 and PDF 04 §8–§9 require traceable evidence, facts versus hypotheses, confidence, limitations, explicit authorization and no silent active actions.

## Facts

- `AEGIS_INVESTIGATION_PLAN` defines a fixed fifteen-task DAG using the existing AEGIS capabilities (`threat.intelligence` through `security.reporting`).
- `POST /aegis/investigations/:investigationId/orchestration` creates an investigation-linked AEGIS workflow and plans that DAG through the existing workflow service and gate.
- `tickWorkflow` now re-checks `loadAegisGate` before task dispatch when a task is READY, and fails the workflow with the blocker code without dispatching.
- `loadAegisInvestigationMetadata` selects name, objective, incident type, assets, time range and exclusions only; task inputs include those bounded fields and no evidence bytes.
- Command Center handoff accepts optional `investigationId`; the plan transaction checks readiness and writes `workflows.investigation_id`.
- `GET /aegis/investigations/:investigationId/report` aggregates bounded structured role outputs and evidence metadata with provenance and disclaimers.
- No migration, provider call, network call, active action, evidence content read or report persistence is added.

## Decision

1. **Orchestration stays deterministic and auditable.** The fixed fifteen-task plan is an exported constant. The endpoint validates input, checks permission, uses the existing workflow create/plan path and gate, cancels a failed draft best-effort, and audits `investigation.orchestrate` with ids, counts, flag and status only. No scheduler or automatic action exists.
2. **Readiness is checked again at dispatch time.** A workflow linked to an investigation cannot dispatch a ready task after the investigation stops being ACTIVE, loses scope, loses authorization or has no evidence. Failure cancels the workflow with the blocker code and a safe audit event.
3. **Task inputs carry bounded metadata only.** Investigation metadata is clipped per input. Evidence content, filenames, hashes and raw evidence are never loaded into the task builder.
4. **Handoff linking reuses the same gate.** A Command Center handoff may name an investigation. Planning fails closed when the investigation is missing, inactive or not ready. The link is stored on the workflow and in the handoff approval scope; handoff text stays out of audit metadata.
5. **Aggregate report is computed on read, not persisted.** It reads only bounded rows, copies known output fields with provenance, clips text, excludes raw results and evidence content, and labels the result with disclaimers and an overall status. It is not a published report and has no distribution.
6. **No active actions, no evidence parsing, no provider changes.** All role outputs remain advisory and `unconfirmed` where the deterministic baseline sets them. No evidence content is opened or parsed. No new runtime contract is added because the aggregate is an API view over existing role contracts.

## Hypotheses and limitations

- Confidence: the plan matches the PDF step order as a practical baseline. Real investigations may need a reviewed, editable plan; that is a later feature.
- The dispatch gate checks only when a new task is READY. Tasks already running are not interrupted until the next dispatch attempt or explicit cancel.
- The report depends on role outputs that are extractive baselines today. Its aggregate findings are not new facts and need human review.
- No benchmark or timing metric was measured.

## Consequences

- A user with AEGIS manage permission can start the standard fifteen-role plan for a ready investigation with one request.
- Revoked or incomplete investigations stop before new task dispatch.
- Command Center AEGIS workflows can carry an investigation and are covered by the dispatch gate.
- Users can read one provenance-labelled aggregate report for an investigation without exposing evidence bytes.
- Findings/report persistence, evidence parsing/verification, sandbox, active actions, provider guard, publishing, UI, notifications and migration on the main local database remain deferred and documented.
