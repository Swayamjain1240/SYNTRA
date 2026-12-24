# SYNTRA — Agent Registry (CORE-06)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-06; agent runs added in CORE-07 |
| Source of truth | `SYNTRA_01` FR-06, NFR-01, NFR-08; `SYNTRA_02` §5, §6, P4; ADR 0006 |
| Code | `apps/api/src/agents/`, migration `0004_agent_registry.sql` |

## What is implemented

| FR-06 item | Status | Note |
|---|---|---|
| Register agents | Done | Workspace owner or admin registers an agent with its first version |
| Inspect capabilities and permission profiles | Done | Stored per version and validated against `@syntra/contracts` |
| Inspect versions | Done | Semver versions are immutable history; detail returns all versions, list returns the current one |
| Inspect status | Done | Lifecycle states: `draft`, `active`, `disabled`, `retired` |
| Built-in initial roster | Not yet | Agents are registered through the API; roster seeding is a follow-up |
| Agent execution / tasks | Done in CORE-07 | `POST/GET /agents/:agentId/runs`; see `docs/architecture/agent-runtime.md` |

## Roles and permissions

- `agents.read`: all workspace roles (owner, admin, developer, security_analyst, viewer).
- `agents.manage`: owner and admin.
- `agents.run`: owner, admin, developer and security_analyst (create and cancel runs, CORE-07).
- Every request needs a Bearer access token and a workspace membership.
- Non-member: `404 workspace_not_found`. Member without `agents.manage`: `403 forbidden`. Agent outside the workspace: `404 agent_not_found` (same answer as missing).

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/agents`.

| Method | Path | Permission | Success | Errors |
|---|---|---|---|---|
| GET | `/` | member (`agents.read`) | `200` `{ agents }` summaries with `currentVersion` | `400 invalid_division`, `invalid_lifecycle_state`; `404 workspace_not_found` |
| POST | `/` | owner, admin | `201` `{ agent }` detail with version `1` | `400 invalid_name`, `invalid_slug`, `invalid_division`, `invalid_role`, `invalid_description`, `invalid_version`, `unsupported_contract_version`, `invalid_permission_profile`, `invalid_changelog`; `403 forbidden`; `404 workspace_not_found`; `409 slug_taken` |
| GET | `/:agentId` | member (`agents.read`) | `200` `{ agent }` with all versions | `404 workspace_not_found`, `agent_not_found` |
| POST | `/:agentId/versions` | owner, admin | `201` `{ agent }` with updated versions | `400 invalid_version`, `invalid_permission_profile`, `invalid_changelog`, `unsupported_contract_version`; `403 forbidden`; `404 workspace_not_found`, `agent_not_found`; `409 version_taken` |
| PATCH | `/:agentId/status` | owner, admin | `200` `{ agent }` | `400 invalid_lifecycle_state`; `403 forbidden`; `404 workspace_not_found`, `agent_not_found` |

Common errors: `401 unauthorized`, `400 invalid_json`, `413 payload_too_large`, `500 internal_error` (no details in the body).

Query filters on list: `division=genesis|aegis`, `lifecycleState=draft|active|disabled|retired`.

Agent detail: `{ id, name, slug, division, role, description, lifecycleState, currentVersion, versions, createdAt, updatedAt }`. A version: `{ id, version, contractVersion, capabilities, modelPolicy, toolPermissions, changelog, createdAt }`. List agents omit `versions`.

## Register request example

```json
{
  "name": "Genesis Project Manager",
  "slug": "genesis-project-manager",
  "division": "genesis",
  "role": "Project Manager",
  "description": "Plans work and dependencies.",
  "version": "1.0.0",
  "contractVersion": "1.0",
  "capabilities": ["project.planning", "task.decomposition"],
  "modelPolicy": { "taskClass": "planning", "allowedProviders": [], "maxTokens": 4000 },
  "toolPermissions": { "allow": ["artifacts.read"], "deny": ["shell.exec"] },
  "changelog": "Initial version"
}
```

## Data model (migration 0004)

- `agents`: `workspace_id` (cascade), `slug` (`^[a-z0-9][a-z0-9-]{1,62}$`, unique per workspace), `name` 1–120, `division` `genesis`/`aegis`, `role` 1–120, `description` max 1000, `lifecycle_state` default `draft`, timestamps with `updated_at` trigger. Indexes: `(workspace_id, division, lifecycle_state)` and `(workspace_id, created_at, id)`.
- `agent_versions`: `workspace_id`, `agent_id`, semver `version`, `contract_version` default `1.0`, JSONB `capabilities` (array), `model_policy` (object), `tool_permissions` (object), `changelog` max 1000, `created_by_user_id` (set null on user delete), `created_at`. Composite FK `(workspace_id, agent_id)` to `agents (workspace_id, id)`; unique `(agent_id, version)`; trigger `agent_versions_no_update` rejects updates.

## Audit events

Division `core`; no email, password, token or hash in `metadata`.

| Action | Outcomes | Metadata |
|---|---|---|
| `agent.register` | ok; denied | `{ division, version }`; reason |
| `agent.version_add` | ok; denied | `{ version, contractVersion }`; reason |
| `agent.status_change` | ok; denied | `{ from, to }`; reason |
| `agent.access` | denied | reason (`not_member`, `insufficient_role`, `agent_not_found`) |

## Security notes and limits

- Permission profiles are validated before storage; JSONB columns also enforce array/object types. `toolPermissions.allow` and `deny` cannot overlap.
- Agent versions are immutable and workspace-consistent at database level. There is no agent delete route.
- Agent run records, contract enforcement and background jobs are implemented in CORE-07 (`docs/architecture/agent-runtime.md`, `docs/architecture/background-jobs.md`, ADR 0007).
- No model provider key, tool execution or sandbox exists yet. Roster seeding and worker pool separation remain follow-ups.
- Local-only security posture (no per-IP rate limit, no CORS/CSRF, `COOKIE_SECURE=false`) is unchanged.

## Checks

```bash
npm test                         # includes @syntra/contracts, permissions and agent route tests
npm run db:migrate               # applies 0004 to the local syntra database
npm run test:integration:agents  # live test on scratch DB syntra_agents_test (created and dropped)
```

Details: `docs/architecture/agent-contracts.md`, ADR 0006.
