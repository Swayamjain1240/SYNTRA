# SYNTRA — AEGIS Authorization, Scope and Evidence Ingestion (AEG-02)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-02 |
| Source of truth | `SYNTRA_01` FR-05, FR-09 (policy part), FR-11, FR-14 (reference part), FR-17, NFR-01, NFR-08, §8, §10, §14; `SYNTRA_02` §4, §9; `SYNTRA_03` §5 steps 2–4; `SYNTRA_04` §6, §7, §8; ADR 0005, ADR 0021, ADR 0022 |
| Code | `apps/api/src/aegis/scope-validation.js`, `readiness.js`, `operations-scope.js`, `operations-evidence.js`, `store-scope.js`, `store-evidence.js`; `apps/api/src/workflows/aegis-gate.js`; migration `0013_aegis_scope_evidence.sql` |

## Scope confirmed from the plan and PDFs

The project plan names AEG-02 "Authorization, Scope and Evidence Ingestion". The PDFs define it:

- FR-05: create investigations, define authorized scope, upload evidence and initiate defensive analysis.
- FR-09 / FR-11 / FR-14: check scope and policy before using data; verify evidence references; expose evidence references only under permissions.
- PDF 03 §5 steps 2–4: define scope with assets, time range, authorization and exclusions; validate scope and block analysis when authorization is missing; upload logs, telemetry or permitted files; store them securely and record provenance, hash and metadata where applicable.
- PDF 01 §8 and §14: require defined authorization and investigation scope before analysis; accept permitted logs, telemetry, files and contextual evidence; preserve provenance, timestamps and integrity metadata; require explicit human authorization for active testing, containment, remediation or consequential actions; an investigation cannot begin scoped analysis until authorization and data checks pass.
- PDF 04 §7–§8: uploaded evidence is untrusted; keep evidence in workspace-scoped storage; never send real AEGIS evidence to the experimental model provider; isolate AEGIS workers and tools.

AEG-02 delivers scope, authorization, bounded evidence ingestion with provenance and hash, and the workflow gate for investigation-linked AEGIS workflows. It does not deliver analysis agents, evidence parsing, malware execution, sandbox isolation, artifact downloads, or report generation. Those are AEG-03 to AEG-10 and later subparts.

## What is implemented

| Requirement | Status | Note |
|---|---|---|
| Define scope (assets, time range, exclusions) | Done baseline | `PUT /:investigationId/scope` stores 1–20 assets, a required `from < to` time range and 0–20 exclusions; allowed in `DRAFT` and `CONFIGURED`; locked after `ACTIVE` (`409 scope_locked`) |
| Explicit human authorization | Done baseline | `POST /:investigationId/authorization` requires `confirmed: true`, `authority` (1–200) and optional `reference` (1–200); needs a defined scope; records actor and time; repeat grant returns `409 authorization_already_granted` |
| Revoke authorization | Done baseline | `DELETE /:investigationId/authorization` clears authorization fields and writes a content-free audit row; missing grant returns `409 authorization_not_granted` |
| Scope change clears authorization | Done baseline | Changing scope clears prior authorization in the same transaction, so a grant for one scope cannot silently cover a wider scope |
| Evidence ingestion | Done baseline | `POST /:investigationId/evidence` accepts a bounded base64 payload (1–12,288 bytes), filename, kind, source, collection time and optional expected SHA-256; needs an `ACTIVE` investigation, defined scope and current authorization |
| Evidence integrity and provenance | Done baseline | Server computes SHA-256; optional client hash must match (`400 evidence_hash_mismatch`); stores filename, kind, source, collected/ingested timestamps, size, hash, uploader and correlation id; duplicate hash in one investigation returns `409 evidence_duplicate`; max 100 items per investigation |
| Scope checks on evidence | Done baseline | Source must match a scope asset (case-insensitive, trimmed) and `collectedAt` must fall inside the scope time range; errors `400 evidence_source_outside_scope` and `400 evidence_time_outside_scope` |
| Evidence reads | Done baseline | `GET /:investigationId/evidence` and `GET /:investigationId/evidence/:evidenceId` return metadata only; stored bytes are never returned by these routes; viewer may read, developer gets `403` |
| Investigation readiness | Done baseline | Detail includes `readiness: { ready, checks, blockers }` covering active, scope, authorization and evidence |
| AEGIS workflow gate | Done baseline | Investigation-linked AEGIS workflows must pass `plan`, `start` and an `approved` plan decision only with an `ACTIVE` investigation, defined scope, current authorization and at least one evidence item; failures are `409 scope_not_defined`, `409 authorization_required`, `409 evidence_required` (plus existing investigation errors) |
| AEGIS role agents | Full baseline (AEG-09) | All fifteen PDF 02 §4 roles added: Threat Intelligence, OSINT, Network Monitoring, Log Analysis, Anomaly Detection, Vulnerability Analysis, Incident Investigator, Digital Forensics Agent, Identity Security Agent, Malware Analysis Agent, Risk Assessment Agent, Compliance Agent, Security Director, Evidence Verification Agent and Security Reporting Agent; see `docs/architecture/aegis-agents.md`, `aegis-monitoring-log-agents.md`, `aegis-detection-vulnerability-agents.md`, `aegis-incident-forensics-agents.md`, `aegis-identity-malware-agents.md`, `aegis-risk-compliance-agents.md` and `aegis-director-verification-reporting-agents.md` |
| Evidence parsing and sandbox baseline | Done baseline (AEG-11) | `POST /:investigationId/evidence/:evidenceId/parse` and `GET .../analyses`; bounded deterministic UTF-8 text parser in an in-process analysis boundary with hard limits and hash re-check; see `docs/architecture/aegis-evidence-analysis.md` |
| Evidence download and artifact storage | Not yet | Stored in PostgreSQL `bytea` for this baseline; object storage integration belongs to the artifact service |
| Evidence scan or malware detonation | Not yet | Never execute untrusted evidence. The AEG-11 parser reads copies only; no OS or container sandbox, binary parser or detonation exists |

## Scope and authorization states

```text
DRAFT / CONFIGURED --PUT scope--> scope defined (authorization cleared by a new scope)
                                --POST authorization (confirmed)--> authorized
                                --DELETE authorization--> authorization cleared
ACTIVE: scope locked; authorization may still be revoked or re-granted
ARCHIVED: scope, authorization and evidence writes return 409 investigation_archived
```

- Scope is allowed only in `DRAFT` and `CONFIGURED`. Once `ACTIVE`, `PUT scope` returns `409 scope_locked`.
- Authorization needs a defined scope (`409 scope_not_defined`) and works in `DRAFT`, `CONFIGURED` or `ACTIVE`.
- A scope change always clears existing authorization; the scope audit row records `authorizationCleared`.
- Evidence needs `ACTIVE`, scope, authorization and a matching scope source/time.

## Field rules

- `assets`: required array 1–20 strings, each 1–300 characters, no control characters; trimmed and deduplicated case-insensitively.
- `timeRange`: object with only `from` and `to`, each an ISO 8601 timestamp with `Z` or an offset; `from < to` (`400 invalid_time_range`).
- `exclusions`: optional array 0–20 strings, each 1–200 characters, same cleaning and dedupe (`400 invalid_exclusions`).
- Authorization: `confirmed` must be boolean `true` (`400 invalid_authorization_confirmation`); `authority` required 1–200 characters (`400 invalid_authority`); `reference` optional 1–200 characters (`400 invalid_reference`).
- Evidence:
  - `filename` 1–200, no control characters, no `/`, `\`, `..` or leading dot (`400 invalid_filename`).
  - `kind`: `log`, `telemetry`, `file`, `context`, `other` (`400 invalid_evidence_kind`).
  - `source` 1–300 characters (`400 invalid_evidence_source`).
  - `collectedAt`: ISO 8601 timestamp with zone (`400 invalid_collected_at`), inside the scope time range.
  - `contentBase64`: strict base64, decoded size 1–12,288 bytes (`400 invalid_evidence_content`).
  - `sha256`: optional 64 hex characters; if present it must match the server-computed hash (`400 invalid_sha256`, `400 evidence_hash_mismatch`).

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/aegis/investigations` and need a Bearer token and workspace membership. Read routes use `investigations.read` + AEGIS; write routes use `investigations.manage` + AEGIS. `security_analyst`, owner and admin manage; viewer reads; developer gets `403 forbidden`.

| Method | Path | Success | Main errors |
|---|---|---|---|
| PUT | `/:investigationId/scope` | `200 { investigation }` | `400 invalid_assets/invalid_time_range/invalid_exclusions`; `403 forbidden`; `404 investigation_not_found`; `409 scope_locked/investigation_archived` |
| POST | `/:investigationId/authorization` | `200 { investigation }` | `400 invalid_authorization_confirmation/invalid_authority/invalid_reference`; `403 forbidden`; `404 investigation_not_found`; `409 scope_not_defined/authorization_already_granted/investigation_archived` |
| DELETE | `/:investigationId/authorization` | `200 { investigation }` | `403 forbidden`; `404 investigation_not_found`; `409 authorization_not_granted/investigation_archived` |
| GET | `/:investigationId/evidence` | `200 { evidence }` metadata list | `403 forbidden`; `404 investigation_not_found` |
| POST | `/:investigationId/evidence` | `201 { evidence }` metadata | `400 invalid_* / evidence_hash_mismatch / evidence_source_outside_scope / evidence_time_outside_scope`; `403 forbidden`; `404 investigation_not_found`; `409 investigation_not_active/scope_not_defined/authorization_required/evidence_duplicate/evidence_limit_reached/investigation_archived` |
| GET | `/:investigationId/evidence/:evidenceId` | `200 { evidence }` metadata | `403 forbidden`; `404 investigation_not_found/evidence_not_found` |

The detail route `GET /:investigationId` now also returns `evidence` metadata and `readiness`.

## AEGIS workflow gate

`apps/api/src/workflows/aegis-gate.js` and `workflows/service.js` enforce the gate at `plan`, `start` and an `approved` plan decision for workflows with `division: "aegis"` and `investigation_id`. The gate reads `aegis_investigations` and counts `aegis_evidence` rows. The same readiness function is used by the investigation detail view.

Blocker order: `investigation_not_found` (404), `investigation_not_active` (409), `scope_not_defined` (409), `authorization_required` (409), `evidence_required` (409). A denied workflow gate writes a denied audit row with a safe reason. A successful `workflow.plan` audit row records `aegisGate: { investigationId, evidenceCount }`.

AEGIS workflows without `investigationId` (including Command Center handoff workflows) keep CORE-09 behavior. Task-level dispatch gating and AEGIS analysis agents remain later work.

## Audit events

Division `aegis`. Investigation rows use resource type `investigation`; evidence rows use resource type `evidence`.

| Action | Outcomes | Metadata |
|---|---|---|
| `investigation.scope` | ok; denied | `{ status, assetCount, exclusionCount, authorizationCleared }` |
| `investigation.authorize` | ok; denied | `{ status, authorizationGranted }` |
| `investigation.authorization_revoke` | ok; denied | `{ status, authorizationGranted }` |
| `evidence.ingest` | ok; denied | `{ investigationId, kind, sizeBytes, sha256 }` |
| `evidence.access` | denied | reason |
| workflow gate denials | denied | existing workflow denial reason, e.g. `scope_not_defined`, `authorization_required`, `evidence_required` |

Audit metadata never holds asset names, time ranges, exclusions, authority or reference text, filenames, evidence source, evidence bytes or expected hash text. The evidence hash and size are integrity metadata only.

## Data model (migration 0013)

- `aegis_investigations` adds `scope_assets` (JSONB array, at most 20), `scope_time_from`, `scope_time_to`, `scope_exclusions` (JSONB array, at most 20), `scope_defined_at`, `scope_defined_by_user_id`, `authorization_authority`, `authorization_reference`, `authorized_by_user_id`, `authorized_at`. Checks keep scope/authorization fields consistent and require `scope_time_from < scope_time_to` when set.
- `aegis_evidence`: UUID id, `workspace_id` cascade, `investigation_id`, filename 1–200, kind enum, source 1–300, `collected_at`, `ingested_at`, `sha256` (64 lowercase hex), `size_bytes` 1–12,288, `content bytea` with `octet_length(content) = size_bytes`, uploader, correlation id, created time; composite FK `(workspace_id, investigation_id)` to `aegis_investigations` cascade; unique `(workspace_id, investigation_id, sha256)`; ingest index; trigger `aegis_evidence_immutable` rejects UPDATE.

## Limits and missing pieces

- Evidence is stored as `bytea` in PostgreSQL up to 12,288 bytes per item and 100 items per investigation. This is a bounded baseline, not the MinIO artifact service. Moving evidence bytes to MinIO, adding download permissions and retention is later work.
- No evidence parser, malware detonation, sandbox, antivirus scan or model call exists. Uploaded evidence is treated as untrusted bytes; do not send real evidence to the experimental provider.
- AEG-03 adds the Threat Intelligence and OSINT role agents; AEG-04 adds Network Monitoring and Log Analysis only; AEG-05 adds Anomaly Detection and Vulnerability Analysis only; AEG-06 adds Incident Investigator and Digital Forensics Agent only; AEG-07 adds Identity Security Agent and Malware Analysis Agent only. No evidence parsing, live capture, log file read, statistical detection, vulnerability scan, active testing, timeline reconstruction, forensic acquisition, identity provider query, access-log parsing, malware execution, tool call or sandbox exists. The workflow gate stops planning/starting/approving investigation-linked AEGIS workflows until checks pass, but no task dispatch gate replaces it yet.
- Command Center handoff workflows do not attach an investigation, so they are not covered by this gate until AEG-10.
- Migration 0013 is not automatically applied to the main local database; run `npm run db:migrate`.

## Checks

```bash
npm test
npm run test:integration:aegis
npm run verify:aegis-scope
```

Related: `docs/architecture/aegis-investigations.md`, `docs/architecture/database.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0021, ADR 0022.
