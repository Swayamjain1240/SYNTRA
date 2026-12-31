# SYNTRA — Workspace Artifact Service (CORE-12)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-12 (FR-14) |
| Source of truth | `SYNTRA_01` FR-14, FR-17, NFR-01, NFR-05; `SYNTRA_02` §6; `SYNTRA_04` §6, §8, §14; ADR 0005, ADR 0006, ADR 0027, ADR 0033 |
| Code | `apps/api/src/artifacts/`, migration `0015_artifacts.sql` |
| Related | `docs/architecture/tools.md`, `docs/architecture/aegis-scope-evidence.md` |

## Purpose

FR-14 requires users to inspect and download generated code, reports, documents and evidence references subject to permissions. Before CORE-12, role outputs, AEGIS evidence references and generated deliverables existed only in API responses or role metadata. CORE-12 adds one workspace-scoped artifact store with provenance, a SHA-256 hash, bounded content, permission checks and audit rows.

## What is implemented

| Item | Status | Note |
|---|---|---|
| Artifact record | Done | Workspace, division, kind, title, filename, media type, description, size, SHA-256, content, optional workflow/task/agent/run link, creator and correlation id |
| Create | Done | `POST /artifacts` with base64 content; permission and division checks; optional expected SHA-256 |
| List and inspect | Done | Metadata only; filters `division`, `kind`, `limit`; read visibility follows the caller's division role |
| Download | Done | `GET /artifacts/:artifactId/download` returns the stored bytes as an attachment with the stored media type |
| Immutability | Done | Database trigger `artifacts_no_update` rejects update; rows leave only through workspace cascade |
| Audit | Done | `artifact.create`, `artifact.access` and `artifact.download`; metadata excludes content |
| Workflow result capture | Done | Completed workflow task results and workflow reports are stored as artifacts by the workflow tick (CORE-13, see `docs/architecture/artifact-capture.md`) |
| Object storage | Not yet | Content is stored in PostgreSQL `bytea` for this baseline; MinIO/S3 upload is a later step |
| UI and retention | Not yet | No web page or retention job exists yet |

## Data model (migration 0015)

`artifacts` columns:

- `id`, `workspace_id` (`ON DELETE CASCADE`), `division` (`genesis` or `aegis`), `kind` (`code`, `report`, `document`, `evidence_ref`, `other`).
- `title` (1–200), `filename` (1–200), `media_type` (type/subtype, default `text/plain`), `description` (0–1000).
- `size_bytes` (1–12,288), `sha256` (64 lower-case hex), `content` (`bytea`, checked against `size_bytes`).
- Optional links: `workflow_id`, `task_id`, `agent_id`, `run_id`. These are plain UUIDs with service checks against the same workspace and division.
- `created_by_user_id` (`ON DELETE SET NULL`), `correlation_id`, `created_at`.

Indexes cover workspace/division/created, workspace/kind/created and workspace/workflow.

## Permissions and divisions

| Permission | Roles | Use |
|---|---|---|
| `artifacts.read` | all roles | List, inspect and download artifacts in readable divisions |
| `artifacts.manage` | `owner`, `admin`, `developer`, `security_analyst` | Create artifacts in a managed division |

Read visibility uses `readDivisionsForRole`: owner, admin and viewer read both divisions; developer reads `genesis` only; security_analyst reads `aegis` only. Create uses `canManageDivision`: owner and admin manage both; developer manages `genesis`; security_analyst manages `aegis`; viewer is read-only. A non-member gets `404 workspace_not_found`; a role or division denial gets `403 forbidden`.

## HTTP endpoints

Base path: `/api/workspaces/:workspaceId/artifacts`. Every route needs `Authorization: Bearer <accessToken>`.

| Method | Path | Permission | Success |
|---|---|---|---|
| GET | `/` | `artifacts.read` | `200 { artifacts }` (metadata only) |
| POST | `/` | `artifacts.manage` + managed division | `201 { artifact }` |
| GET | `/:artifactId` | `artifacts.read` + readable division | `200 { artifact }` |
| GET | `/:artifactId/download` | `artifacts.read` + readable division | `200` raw bytes with `content-type` and `content-disposition: attachment` |

List filters: `?division=genesis|aegis`, `?kind=code|report|document|evidence_ref|other`, `?limit=1..100` (default 50). Newest first.

Create body:

```json
{
  "division": "genesis",
  "kind": "report",
  "title": "Build report",
  "filename": "build-report.txt",
  "mediaType": "text/plain",
  "description": "Generated project report.",
  "contentBase64": "U1lOVFJBIGFydGlmYWN0IGJvZHk=",
  "sha256": "optional expected 64-hex digest",
  "workflowId": "optional uuid",
  "taskId": "optional uuid",
  "agentId": "optional uuid",
  "runId": "optional uuid",
  "correlationId": "optional 1-120 char id"
}
```

Base64 must be canonical and decode to 1–12,288 bytes. The JSON body limit of `32kb` in `app.js` fits the maximum base64 content.

## Validation order and error codes

1. Validate the request fields. `400 invalid_division`, `invalid_kind`, `invalid_title`, `invalid_filename`, `invalid_media_type`, `invalid_description`, `invalid_content`, `invalid_sha256`, `invalid_workflow`, `invalid_task`, `invalid_agent`, `invalid_run`, `invalid_correlation_id`; `413 content_too_large`; `400 artifact_hash_mismatch` when an expected SHA-256 does not match the content.
2. Check membership (`404 workspace_not_found`), `artifacts.manage` (`403 forbidden`) and managed division (`403 forbidden`).
3. Check context links against the same workspace and division: `400 invalid_workflow`, `invalid_task`, `invalid_agent` or `invalid_run`.
4. Insert the artifact and write the audit row.

Read and download paths return `400 invalid_limit`, `400 invalid_kind`, `403 forbidden`, `404 workspace_not_found` and `404 artifact_not_found`. Unexpected errors return `500 internal_error` with no detail.

Filename rules reject empty names, control characters, `/`, `\`, `..` and leading dots. Media type is lower-cased and must match `type/subtype`.

## Audit events

| Action | Outcomes | Metadata |
|---|---|---|
| `artifact.create` | ok; denied | `{ kind, sizeBytes, sha256 }`; denied `{ reason }` |
| `artifact.access` | denied | `{ reason }` |
| `artifact.download` | ok | `{ kind, sizeBytes, sha256 }` |

Audit rows include the artifact division when it is known. Metadata never holds artifact content. The tests assert that content text does not appear in audit rows.

## Limits and deferred work

- Content is stored in PostgreSQL `bytea` up to 12,288 bytes per artifact. This matches the evidence baseline and avoids adding an S3 client dependency. Moving artifact bytes to the local MinIO/Silo object storage is a later reviewed step.
- Artifact content cannot be changed or deleted by the API. Deleting a workspace cascades its artifacts. Retention and delete policy need a separate review because evidence and audit rules apply.
- Role agents still return plans in `metadata.structuredOutput`; automatic capture of role output as artifacts is not built.
- The tool broker has no artifact-writing handler yet. Generated-code and report persistence from the sandbox and agent runtime come later.
- No artifact UI, report export, virus scan, encryption-at-rest layer or separate per-object storage quota exists yet.

## Checks

```bash
npm test                              # unit tests: artifact service, routes, permissions
npm run verify:artifacts              # static policy checks
npm run test:integration:artifacts    # live test on scratch DB syntra_artifacts_test (created and dropped)
```

To use the routes locally, run `npm run db:migrate` to apply migration 0015, start the API, and use test accounts and synthetic content only.
