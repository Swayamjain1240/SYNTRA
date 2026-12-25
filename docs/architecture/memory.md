# SYNTRA — Scoped Shared Memory (CORE-09)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-09 |
| Source of truth | `SYNTRA_01` FR-15; PDF 04 memory rules; ADR 0009 |
| Code | `apps/api/src/memory/`, migration `0007_workflows_memory.sql` |

## What is implemented

| Requirement | Status | Note |
|---|---|---|
| Retrieve only authorized context (FR-15) | Done baseline | Every read is scoped by workspace + division; role determines readable divisions |
| Workspace, division, project/workflow scope | Done baseline | Division-shared rows (`workflowId` null) and workflow-scoped rows |
| Memory write and read API | Done | `GET/POST /api/workspaces/:workspaceId/memory` |
| Expiry | Done | Optional future `expiresAt`; expired rows are hidden from API and engine input |
| Keyword search and kind filter | Done | `q` substring match on key/content, `kind`, `limit` 1–100 |
| Semantic/vector retrieval (Qdrant) | Not yet | No embeddings or Qdrant writes in CORE-09; PostgreSQL is the baseline |
| Memory update/delete and retention | Not yet | Records are immutable in the API; purge policy awaits the SRS retention decision |

## Scope and permissions

| Scope | Meaning | Read filter |
|---|---|---|
| Division shared | `workflow_id IS NULL`, division `genesis` or `aegis` | Returned for a division read and for any workflow read in that division |
| Workflow scoped | `workflow_id` set, workflow must exist in the same division | Returned only when `workflowId` matches |

- `memory.read` is allowed for all workspace roles. `memory.write` is allowed for owner, admin, developer and security_analyst; viewer cannot write.
- Read divisions: owner/admin/viewer both; developer GENESIS only; security_analyst AEGIS only.
- Write divisions: owner/admin both; developer GENESIS only; security_analyst AEGIS only.
- A non-member gets `404 workspace_not_found`. A wrong division returns `403 forbidden`. An unknown workflow or one from another division returns `404 workflow_not_found`.
- Same key in the same `(workspace, division, workflow)` scope returns `409 memory_key_taken`. Keys match `^[a-z0-9][a-z0-9._-]{0,79}$`.
- Kinds: `fact`, `note`, `summary`, `reference`. Content is 1–8000 characters. Metadata is a JSON object up to 4000 characters in serialized form.

## HTTP endpoints

All routes need a Bearer token and workspace membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| GET | `/api/workspaces/:workspaceId/memory?division=genesis` | `memory.read` + division | `200` `{ memory: [...] }` | `400 invalid_division`, `invalid_workflow_id`, `invalid_kind`, `invalid_query`, `invalid_limit`; `403 forbidden`; `404 workspace_not_found`, `workflow_not_found` |
| POST | `/api/workspaces/:workspaceId/memory` | `memory.write` + division | `201` `{ memory }` | `400 invalid_division/key/kind/content/metadata/workflow_id/expires_at`; `403 forbidden`; `404 workspace_not_found`, `workflow_not_found`; `409 memory_key_taken` |

- GET query: `division` is required; optional `workflowId`, `kind`, `q` (1–120 characters), `limit` (1–100, default 50).
- GET with `workflowId` returns both workflow-scoped and division-shared rows; without `workflowId` it returns division-shared rows only.
- POST body: `{ "division": "genesis", "workflowId": "optional-uuid", "key": "architecture", "kind": "fact", "content": "...", "metadata": {}, "expiresAt": "optional-future-iso-time" }`.
- Memory object: `{ id, workspaceId, division, workflowId, scope, key, kind, content, metadata, createdByUserId, expiresAt, createdAt }`; `scope` is `workflow` or `division`.
- Ordered newest first; expired rows (`expires_at <= now()`) are always hidden.

## Engine use

`workflowEngine.tick` loads up to five active records with `listActive(workspaceId, division, workflowId, limit 5)`, keeping workflow-scoped and division-shared entries that are not expired. `buildAgentTask` adds them as `memory.<key>` inputs clipped to 1000 characters. If the memory load fails, the tick logs `[workflows] memory load failed` and continues with no memory entries; orchestration does not stop.

## Data model (migration 0007)

`memory_records`: workspace FK cascade, division check, `workflow_id` with composite FK to the workflow (`ON DELETE CASCADE`, same workspace), key regex, kind check, content 1–8000, JSONB metadata object, creator, optional `expires_at`, `created_at`. Unique nulls-not-distinct `(workspace_id, division, workflow_id, key)`; indexes on scope/created, workflow/created and expiry.

## Audit events

Division `core`; metadata stores scope, division, kind and count only. Content and metadata values are never copied.

| Action | Outcomes | Metadata |
|---|---|---|
| `memory.create` | ok; denied | `{ division, workflowScoped, kind }`; denied reason |
| `memory.read` | ok; denied | `{ division, workflowScoped, count }`; denied reason |
| `memory.access` / `memory.create` | denied | reason (`not_member`, `insufficient_role`, `division_forbidden`, `workflow_not_found`) |

## Security notes and limits

- Memory is not encrypted at rest beyond local disk; keep secrets out of memory content and metadata.
- Viewer can read memory for both divisions; this matches the read-only workspace visibility model. Revisit if memory needs stricter read roles.
- Keyword search is substring matching, not semantic retrieval; Qdrant vector memory is deferred and must enforce the same workspace/division/workflow filters when added.
- No update/delete route exists. Memory rows cascade with workspace or workflow deletion; retention cleanup is an open item.

## Checks

```bash
npm test
npm run test:integration:workflows
npm run verify:workflows
```

Details: `docs/architecture/orchestrator.md`, ADR 0009.
