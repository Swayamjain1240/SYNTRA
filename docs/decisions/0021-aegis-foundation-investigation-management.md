# ADR 0021 — AEGIS Foundation and Investigation Management (AEG-01)

| Field | Value |
|---|---|
| Status | Accepted — Phase 3 / AEG-01 |
| Date | 2026-12-28 |
| Source | `SYNTRA_01` FR-05 (foundation part), FR-17, NFR-01, NFR-08, §5, §8; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 1–2; `SYNTRA_04` §6; ADR 0005, ADR 0011 |

## Context

GENESIS closed its baseline at GEN-10. The project plan and PDF 02 §4 place AEGIS as the security intelligence division with fifteen roles. The user asked to start AEGIS.

The plan names AEG-01 "AEGIS Foundation and Investigation Management". FR-05 covers investigation creation, authorized scope, evidence upload and defensive analysis. PDF 03 §5 steps 1–2 cover case creation, investigation name, incident type, owner and status. PDF 01 §8 and §14 require explicit authorization and scope before scoped analysis, and provenance for evidence.

AEG-01 must not claim authorization, scope checks, evidence ingestion or analysis. Those belong to AEG-02 and later subparts. AEGIS role agents arrive in AEG-03 to AEG-09 and orchestration in AEG-10.

## Decision

1. **New table `aegis_investigations` in migration 0012.** Rows belong to one workspace and hold name (1–120), objective (1–4000), optional `incident_type`, lifecycle status, correlation id, optional unique idempotency key per workspace, creator as owner, and timestamps.
2. **Lifecycle `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED`.** Create makes `DRAFT`; configuration sets `incidentType` from a fixed list and moves to `CONFIGURED`; activation needs `CONFIGURED`; archive works from any non-archived state and is final. Only non-archived names are unique per workspace on `lower(name)`.
3. **Incident type set.** `incident`, `forensic`, `threat_intel`, `vulnerability`, `identity`, `malware`, `compliance`, `other`. The list follows the defensive work areas in PDF 02 §2.5 and §4. No free-text type is stored in AEG-01.
4. **New permissions `investigations.read` and `investigations.manage`.** All roles get read; non-viewers get manage; the existing division policy then applies. Owner, admin and `security_analyst` manage AEGIS investigations; viewer reads; developer is GENESIS-only and gets `403 forbidden`.
5. **New API routes under `/api/workspaces/:workspaceId/aegis/investigations`.** Create, list, read with linked workflows, update name/objective, configure incident type, activate and archive. Errors use stable codes and safe messages.
6. **Workflow boundary `workflows.investigation_id`.** Migration 0012 adds a nullable column with a composite workspace foreign key to `aegis_investigations`, a check that only AEGIS workflows carry it, and `ON DELETE SET NULL (investigation_id)`. AEGIS workflow creation accepts `investigationId` and needs an `ACTIVE` investigation in the same workspace. GENESIS workflows cannot pass it. Existing workflows and Command Center handoff workflows keep their behavior.
7. **Audit without content.** Investigation audit rows use division `aegis`, resource type `investigation`, and hold status, correlation id, changed field names or denial reason only. Name, objective and incident type are not written to audit metadata. Workflow create audit metadata stores the `investigationId`.
8. **No scope, authorization or evidence in AEG-01.** The schema has no authorization flag, scope field, asset, time range, exclusion or evidence table. AEG-02 adds them with explicit gates. AEG-01 does not claim FR-05 is complete.
9. **No AEGIS agents in AEG-01.** The AEGIS roster and role agents are delivered by AEG-03 to AEG-09, consistent with the GENESIS subpart sequence. AEG-01 does not change the Python runtime or contracts.

## Consequences

- AEGIS investigations exist as durable, workspace-scoped records with an owner, incident type, lifecycle and linked workflows.
- AEGIS workflows can be linked to an active investigation. Command Center handoff workflows still start without an investigation; linking them belongs to AEG-10.
- Scope authorization, evidence ingestion, analysis gates, role agents, artifacts and UI remain missing and are recorded in the DUCK review.
- Local-first behavior is unchanged: no model, tool, network or sandbox call is made by AEG-01 code.
