# SYNTRA — GENESIS Design: System Architect and Database Architect (GEN-04)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-04 |
| Source of truth | `SYNTRA_01` FR-04, FR-10, FR-17, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 step 5; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0013, ADR 0014, ADR 0020 |
| Code | `packages/contracts/schemas/v1/{architecture-proposal,database-proposal}.schema.json`, `services/ai-runtime/app/agents/{system_architect,database_architect}.py`, `apps/api/src/genesis/designs-*.js`, `apps/api/src/genesis/operations-design*.js`, `apps/api/src/genesis/store-design*.js`, `apps/api/src/genesis/designs-routes.js`, migration `0011_genesis_designs.sql` |

## What is implemented

| Requirement (PDF 03 §4 step 5, SRS §8) | Status | Note |
|---|---|---|
| System Architect agent produces architecture proposals | Done baseline | `system-architect` role agent with capability `architecture.design`, contract `architecture-proposal`: components, decisions, dependencies, assumptions, unresolved questions |
| Database Architect agent produces data model proposals | Done baseline | `database-architect` role agent with capability `database.design`, contract `database-proposal`: entities, relationships, integrity rules, query patterns, assumptions, unresolved questions |
| Dependencies in design proposals | Done baseline | Architecture `dependencies` links components; database `relationships` links entities with cardinality |
| Review architecture and data model | Done baseline | `POST .../designs` creates a `DRAFT` version per project and kind; `submit` moves it to `IN_REVIEW`; `review` records `approved` or `rejected` with actor and timestamp; one `APPROVED` version per kind |
| Design proposals use approved requirements | Done baseline | Creation needs the project's current `APPROVED` requirements version (`409 requirement_not_approved`) and stores its id and version |
| Design UI | Done baseline (P10) | `apps/web` GENESIS route: create architecture/database drafts, submit and review approve/reject; proposal detail editing and role-output upload remain API work |
| Using approved designs in task planning and execution | Done baseline (GEN-10) | Project-linked GENESIS workflows plan, start and pass an approved plan only with approved architecture and database designs; the workflow engine loads approved design context into `design.*` task inputs. Non-project workflows keep CORE-09 behavior. See `docs/architecture/genesis-planning-release.md` |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `system_architect` | `System Architect` | `system-architect` | `architecture.design` | `architecture-proposal` | `architecture_proposal` |
| `database_architect` | `Database Architect` | `database-architect` | `database.design` | `database-proposal` | `database_proposal` |

- `POST /api/workspaces/:workspaceId/genesis/roster/install` now installs eighteen GENESIS role agents by default (product manager, business analyst, system architect, database architect, frontend engineer, backend engineer, AI engineer, data engineer, DevOps engineer, cloud engineer, security engineer, QA engineer, performance engineer, code reviewer, documentation engineer, CEO / Organizational Coordinator, Project Manager, Release Manager). A subset via `{ "roles": ["system_architect"] }` still works. Install stays idempotent by slug and existing rows are not changed.
- Role selection uses the same metadata path as GEN-02: the workflow engine copies `agents.role` and `agents.slug` into `metadata.agentRole` and `metadata.agentSlug`; the Python runtime reads `metadata.agentRole` for GENESIS tasks only and normalizes case, spaces and hyphens.
- Role agents start in `draft`. Activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

Inputs are read from named task inputs; the role prompt separates untrusted project data from instructions. Both roles return `mode: "deterministic"`, `executor: "role-baseline"`, `modelCalled: false`, `toolCalled: false`, and the full object in `metadata.structuredOutput = { schema, data }`.

System Architect baseline:

- `Application` component: responsibility is the first functional requirement (priority prefix removed) or the requirements summary, idea or objective; technology is the joined stack preference or `Not decided`.
- One extra component per stack item (up to nine, unique, clipped), with a fixed review responsibility and the item as technology.
- Dependencies: `Application` -> each stack component (`Application uses <name>.`).
- Decisions: `Technology stack` (choice is the stack list or `Not decided`) and `Component boundaries` (`N` candidate components). Both say review is needed.
- Assumptions: project assumptions plus the stack line or `No technology stack preference was provided.`
- Unresolved questions: requirements open questions, missing stack, missing non-functional requirements, `Which interfaces and data flows connect the components?`, `Confirm the component boundaries and interfaces.`

Database Architect baseline:

- Entities: parsed from `design.entities` / `requirements.entities` lines like `Product: id:uuid, name:text, price` (name plus fields; no type defaults to `Not decided`). No entities input gives an empty entity list.
- Relationships: parsed from `design.relationships` / `requirements.relationships` lines like `Order -> Product [many_to_many]: includes items` (default cardinality `one_to_many`).
- Query patterns: parsed from `design.queries` / `requirements.queries` lines like `List products: Read products for the catalogue`.
- Integrity rules: two fixed candidate rules (`Every entity has a stable primary key.`, `Relationships are enforced with foreign keys.`).
- Assumptions: project assumptions plus the database engine detected in the stack preference (for example PostgreSQL) or `No database engine was named in the stack preference.`
- Unresolved questions: requirements open questions, plus questions for missing engine, entities, empty fields, relationships, query patterns and non-functional requirements.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON keys and contract limits. Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against `architecture-proposal` or `database-proposal`. Non-JSON or schema-invalid answers give `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

## API design proposals

All routes are under `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs` and need a Bearer token and workspace membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| GET | `/` | `projects.read` + GENESIS | `200` `{ designs }` newest first, optional `?kind=&status=` | `400 invalid_kind/invalid_status`; `403 forbidden`; `404 project_not_found` |
| POST | `/` | `projects.manage` + GENESIS | `201` `{ design }` in `DRAFT` | `400 invalid_design_proposal`; `403 forbidden`; `404 project_not_found`; `409 project_archived`, `requirement_not_approved`, `design_version_conflict` |
| GET | `/approved` | `projects.read` + GENESIS | `200` `{ designs }` (at most one per kind), optional `?kind=` | `400 invalid_kind`; `403 forbidden`; `404 project_not_found` |
| GET | `/:designId` | `projects.read` + GENESIS | `200` `{ design }` | `403 forbidden`; `404 project_not_found`, `design_not_found` |
| POST | `/:designId/submit` | `projects.manage` + GENESIS | `200` `{ design }` in `IN_REVIEW` | `400 invalid_design_proposal`; `403 forbidden`; `404 project_not_found`, `design_not_found`; `409 project_archived`, `design_not_submittable` |
| POST | `/:designId/review` | `projects.manage` + GENESIS | `200` `{ design }` in `APPROVED` or `REJECTED` | `400 invalid_review_decision`; `403 forbidden`; `404 project_not_found`, `design_not_found`; `409 project_archived`, `design_not_reviewable` |

- Roles: owner, admin and developer manage GENESIS (`projects.manage`); viewer reads only; security_analyst is AEGIS-only (`403 forbidden`); non-members and unknown workspaces get `404 workspace_not_found`. Project ids and design ids must be UUIDs; otherwise `404 project_not_found` or `404 design_not_found`.
- Create body: `{ "kind": "architecture" | "database" }` builds a deterministic baseline from the project record and the current approved requirements version. Add `"architectureProposal": {...}` for `kind: "architecture"` or `"databaseProposal": {...}` for `kind: "database"` to store a GEN-04 role output; the contract is checked with `validateArchitectureProposal` / `validateDatabaseProposal`. Any other key, mismatched kind key or invalid object gives `400 invalid_design_proposal`.
- `requirement_not_approved`: the project has no `APPROVED` requirements version. Approve requirements first (GEN-03).
- Version numbers count per project and kind (architecture and database sequences are independent). Review decisions are final. Approving a version supersedes the previous `APPROVED` version of the same kind in the same transaction; the other kind is not changed.
- There is no draft edit or revise route yet; create a new version for changes. Archived projects stay readable but take no design writes (`409 project_archived`).
- Response fields: `id`, `workspaceId`, `projectId`, `requirementId`, `requirementVersion`, `kind`, `version`, `status`, `analysisMode`, `summary`, `proposal`, `correlationId`, `createdByUserId`, `createdAt`, `updatedAt`, `submittedAt`, `reviewedByUserId`, `reviewedAt`, `reviewNote`.

## Audit events

Division `genesis`; `resource_type = "designs"`; metadata holds ids, requirement version, kind, version, status, analysis mode, proposal counts, decision, superseded versions or a denial reason only. Design text, summaries, proposal content and review notes are never audited.

| Action | Outcomes | Metadata |
|---|---|---|
| `designs.create` | ok; denied | `{ projectId, requirementId, requirementVersion, kind, version, status, analysisMode }` plus `componentCount/decisionCount/dependencyCount` or `entityCount/relationshipCount/queryPatternCount`; reason |
| `designs.submit` | ok; denied | `{ projectId, kind, version, status }`; reason |
| `designs.review` | ok; denied | `{ projectId, kind, version, decision, status, supersededVersions }`; reason |
| `designs.access` | denied | reason (`not_member`, `insufficient_role`, `division_forbidden`, `project_not_found`, `design_not_found`) |

## Data model (migration 0011)

- `genesis_requirements` gets `UNIQUE (workspace_id, project_id, id)` as the target of the design-to-requirement link.
- `genesis_designs`: uuid PK; `workspace_id` (cascade); `project_id` with composite FK to `genesis_projects (workspace_id, id)` cascade; `requirement_id` with composite FK `(workspace_id, project_id, requirement_id)` to `genesis_requirements` cascade; `requirement_version`; `kind` (`architecture`, `database`); `version` unique per `(workspace_id, project_id, kind)`; `status` (`DRAFT`, `IN_REVIEW`, `APPROVED`, `REJECTED`, `SUPERSEDED`); `analysis_mode` (`deterministic`, `llm`); `summary` 1–4000; `proposal` JSONB object; `correlation_id`; creator; timestamps (`created_at`, `updated_at` trigger, `submitted_at`); review columns (`reviewed_by_user_id`, `reviewed_at`, `review_note` ≤ 1000).
- Table checks: `proposal->>'role'` matches `kind` (`system_architect` or `database_architect`); `proposal->>'mode'` matches `analysis_mode`; `DRAFT` has no `submitted_at`; non-`DRAFT` has `submitted_at`; `APPROVED`/`REJECTED`/`SUPERSEDED` have reviewer and time; `DRAFT`/`IN_REVIEW` have no review fields.
- Indexes: unique `(workspace_id, id)`; unique `(workspace_id, project_id, kind, version)`; unique partial `genesis_designs_one_approved` on `(workspace_id, project_id, kind) WHERE status = 'APPROVED'`; version and status lookup indexes.
- Trigger `genesis_designs_guard`: identity columns are immutable; content (`summary`, `proposal`) is immutable after `DRAFT`; only `DRAFT -> IN_REVIEW` and `IN_REVIEW -> APPROVED | REJECTED` status moves are allowed; an `APPROVED` row can only become `SUPERSEDED` with review fields unchanged; other updates raise an exception.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run db:migrate
npm run test:integration:genesis-designs
npm run verify:genesis-designs
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-requirements.md`, `docs/architecture/genesis-projects.md`, `docs/architecture/database.md`, `docs/architecture/agent-contracts.md`, ADR 0012, ADR 0013, ADR 0014.
