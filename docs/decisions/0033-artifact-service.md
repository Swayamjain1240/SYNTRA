# ADR 0033 — Workspace Artifact Service (CORE-12)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-31 |
| Scope | Phase 1 / CORE-12 (FR-14 artifact store and download baseline) |
| Related | ADR 0002, ADR 0005, ADR 0006, ADR 0032 |

## Context

`SYNTRA_01` FR-14 says users can inspect and download generated code, reports, documents and evidence references subject to permissions. FR-17 requires audit rows for sensitive actions and access decisions. `SYNTRA_02` §6 names an Artifact Service for generated code, reports and evidence files. `SYNTRA_04` §6 and §8 require resource-level checks on every artifact retrieval and provenance for stored data.

Today GENESIS role agents return blueprints in run metadata and AEGIS roles return structured reports in run metadata. Neither has a persisted home, and AEGIS evidence returns metadata only. There is no artifact table, route, permission or test.

The local stack includes S3-compatible object storage (Silo under the `minio` service name, ADR 0002), but no S3 client dependency exists and no artifact service code uses it yet.

## Decision

1. **Add a workspace-scoped artifact registry.** Migration `0015_artifacts.sql` creates `artifacts` with workspace, division, kind (`code`, `report`, `document`, `evidence_ref`, `other`), title, filename, media type, description, bounded size, SHA-256, content, optional workflow/task/agent/run links, creator and correlation id. The table has a unique `(workspace_id, id)` key.
2. **Store bounded content in PostgreSQL `bytea` for this baseline.** Content is limited to 1–12,288 bytes. This matches the AEG-02 evidence baseline, needs no new dependency and keeps a single transaction for metadata and content. Object storage upload to MinIO/Silo is deferred.
3. **Keep artifacts immutable.** A trigger `artifacts_no_update` rejects `UPDATE`. Rows leave only through workspace cascade delete. There is no update or delete route in CORE-12.
4. **Reuse roles and division rules.** Add `artifacts.read` (all roles) and `artifacts.manage` (owner, admin, developer, security_analyst). Reads follow `readDivisionsForRole`; creates use `canManageDivision`. Viewer is read-only. Non-members get `404 workspace_not_found`; role or division denial gets `403 forbidden`.
5. **Validate provenance links in the service.** Optional `workflowId`, `taskId`, `agentId` and `runId` must exist in the same workspace and artifact division and must agree with each other. Link columns are plain UUIDs, like tool execution context links, so history survives later changes.
6. **Return metadata on list and inspect, raw bytes on download.** List responses omit content. `GET /:artifactId/download` sets `content-type` from the stored media type and `content-disposition: attachment` with a sanitized filename.
7. **Audit without content.** Events are `artifact.create`, `artifact.access` and `artifact.download`. Metadata holds kind, size, SHA-256 and a safe denial reason only; it never holds the content. Tests assert that content text is absent from audit rows.
8. **Keep CORE-12 bounded.** No automatic role-output capture, tool-broker artifact writer, S3/MinIO client, encryption layer, malware scan, UI, report export, retention job, artifact versioning or evidence-byte move is added.

## Consequences

- The control plane has one permission-checked home for generated code, reports, documents and evidence references, with SHA-256 verification, provenance links, immutability and audit rows.
- Unit tests cover validation, hashing, permissions, division isolation, context links, list filters, read/download audit metadata and error mapping. Route tests cover auth, request mapping, download headers and error mapping. A live scratch-database integration test covers roles, cross-user and cross-division isolation, links, audit rows and update rejection.
- `verify-artifacts.sh` checks the migration, permissions, service checks, error codes, audit actions, wiring, persistence and unsafe code patterns; CI runs it.
- The 12,288-byte cap is small for generated code or large reports. Raise it together with a reviewed object-storage step and quota design.
- Artifact content has no delete or retention flow yet. Add a reviewed retention and deletion policy before storing sensitive or long-lived material.
- Migration 0015 is applied by `npm run db:migrate` on the main local DB only when the project owner runs it. The integration test uses its own scratch database and does not change the main database.
