# ADR 0022 — AEGIS Authorization, Scope and Evidence Ingestion (AEG-02)

| Field | Value |
|---|---|
| Status | Accepted — Phase 3 / AEG-02 |
| Date | 2026-12-28 |
| Source | `SYNTRA_01` FR-05, FR-09, FR-11, FR-14, FR-17, NFR-01, NFR-08, §8, §10, §14; `SYNTRA_02` §4, §9; `SYNTRA_03` §5 steps 2–4; `SYNTRA_04` §6–§8; ADR 0005, ADR 0021 |

## Context

AEG-01 delivered the investigation record, owner, incident type and lifecycle, but no authorization, scope or evidence. FR-05 and PDF 03 §5 steps 2–4 require assets, time range, authorization and exclusions before evidence upload, and secure storage with provenance, hash and metadata. PDF 01 §8 and §14 require defined authorization and scope before analysis and explicit human authorization for active or consequential actions. PDF 04 §8 treats uploaded evidence as untrusted and forbids sending real evidence to the experimental model provider.

The baseline still has no artifact store integration, no sandbox, no evidence parser and no AEGIS role agents. AEG-02 must add real scope, authorization and evidence records and an analysis gate without claiming parsing, malware execution, downloads or reports.

## Decision

1. **Scope columns on `aegis_investigations`.** Migration 0013 adds `scope_assets` (1–20), `scope_time_from`, `scope_time_to` (required together, `from < to`), `scope_exclusions` (0–20), `scope_defined_at` and `scope_defined_by_user_id`. `PUT /:investigationId/scope` sets them in `DRAFT` or `CONFIGURED`. Once `ACTIVE`, scope is locked (`409 scope_locked`). Archived investigations are read-only.
2. **Scope changes clear authorization.** The same transaction that replaces scope clears `authorization_authority`, `authorization_reference`, `authorized_by_user_id` and `authorized_at`. A manager cannot widen scope under an old authorization.
3. **Explicit, revocable authorization.** `POST /:investigationId/authorization` requires `confirmed: true`, `authority` (1–200) and optional `reference` (1–200), and needs a defined scope. It records the acting manager and time. Repeat grant returns `409 authorization_already_granted`. `DELETE /:investigationId/authorization` revokes and clears the fields. Scope is a precondition: granting without scope returns `409 scope_not_defined`.
4. **Bounded evidence table `aegis_evidence`.** Evidence stores untrusted bytes in `bytea` with a 12,288-byte limit per item, a 100-item cap per investigation, server-computed SHA-256, size, filename, kind (`log`, `telemetry`, `file`, `context`, `other`), source, collection time, uploader, correlation id and timestamps. A composite FK to `aegis_investigations (workspace_id, id)` cascades on investigation delete. Duplicate SHA-256 per investigation is rejected (`409 evidence_duplicate`). A trigger rejects UPDATE; rows leave only through cascade delete. PostgreSQL `bytea` is the bounded baseline until the MinIO artifact service exists.
5. **Evidence needs scope, authorization and data checks.** Ingestion needs `ACTIVE`, defined scope and current authorization, rejects sources outside the scope asset list (`400 evidence_source_outside_scope`) and collection times outside the scope time range (`400 evidence_time_outside_scope`). Optional `sha256` must match the server hash (`400 evidence_hash_mismatch`). Filenames reject path separators, `..` and leading dots.
6. **Evidence reads never return bytes.** List and detail routes return metadata only. No download route exists in AEG-02; download and artifact permissions remain later work.
7. **Readiness and workflow gate.** `evaluateAegisReadiness` returns `{ ready, checks, blockers }` with order `investigation_not_found`, `investigation_not_active`, `scope_not_defined`, `authorization_required`, `evidence_required`. Investigation detail includes readiness. `workflows/service.js` enforces the same gate at `plan`, `start` and an `approved` plan decision for investigation-linked AEGIS workflows. Denials use stable errors and safe audit reasons; a successful plan audit stores `aegisGate: { investigationId, evidenceCount }`. Workflows without `investigationId`, including Command Center handoffs, are unchanged.
8. **Content-free audit.** Scope audit stores counts, status and `authorizationCleared`; authorization audit stores status and granted flag; evidence audit stores investigation id, kind, size and SHA-256. It never stores assets, time range, exclusions, authority/reference text, filenames, source, bytes or expected hash text.
9. **No execution or model call.** AEG-02 does not parse, execute, scan or detonate evidence; it does not call a model, tool, shell or network. It does not add AEGIS role agents; those are AEG-03 to AEG-09. A task-level dispatch gate is still later work.

## Consequences

- An AEGIS investigation can record a concrete scope, a confirmed authorization that can be revoked, and immutable evidence with provenance and integrity checks.
- Investigation-linked AEGIS workflows cannot plan, start or pass an approved plan without an active investigation, defined scope, current authorization and at least one evidence item.
- Scope changes invalidate old authorization; archived investigations are read-only for scope, authorization and evidence.
- Evidence bytes up to 12 KiB live in PostgreSQL. Large files, MinIO storage, download, retention, scanning and sandbox isolation are still missing and recorded in the DUCK review.
- Command Center handoff workflows are not covered by the investigation gate until AEG-10 links them to an investigation.
