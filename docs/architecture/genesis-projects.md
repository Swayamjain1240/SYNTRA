# SYNTRA — GENESIS Foundation and Project Management (GEN-01)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-01, extended in GEN-04, GEN-07, GEN-08, GEN-09 and GEN-10 |
| Source of truth | `SYNTRA_01` FR-04, FR-17, NFR-01, NFR-08, §5, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 1–2; `SYNTRA_04` §6; ADR 0005, ADR 0011 |
| Code | `apps/api/src/genesis/`, migration `0009_genesis_projects.sql` |

## What is implemented

| Requirement (FR-04 / PDF 03 §4) | Status | Note |
|---|---|---|
| Create project and ownership scope (step 1) | Done baseline | `POST /genesis/projects` stores name, objective, workspace, creator, correlation id |
| Submit stack preferences and constraints (step 2) | Done baseline | `PUT /:projectId/configuration` stores validated `stack` and `constraints` lists and sets `CONFIGURED` |
| Validate input and identify missing decisions | Done baseline | Strict field limits; configure needs at least one stack item; activate needs `CONFIGURED` |
| Approved project execution (activate) | Done baseline | `POST /:projectId/activate` moves `CONFIGURED` to `ACTIVE`; only `ACTIVE` projects accept workflows |
| Product Manager and Business Analyst analysis (steps 3–4) | Done baseline | GEN-02 role agents and `POST /genesis/roster/install`; see `docs/architecture/genesis-agents.md` |
| Requirements analysis, review and approval (step 4) | Done baseline | GEN-03 versioned requirements; see `docs/architecture/genesis-requirements.md` |
| Architecture and database design proposals (step 5) | Done baseline | GEN-04 versioned design proposals tied to the approved requirements; see `docs/architecture/genesis-designs.md` |
| Frontend implementation plan (steps 6–7) | Done baseline (GEN-05) | Frontend Engineer role returns a contract-checked file blueprint; see `docs/architecture/genesis-frontend.md` |
| Backend implementation plan (steps 6–7) | Done baseline (GEN-06) | Backend Engineer role returns a contract-checked endpoint and module blueprint; see `docs/architecture/genesis-backend.md` |
| AI integration and data pipeline plans (steps 6–7) | Done baseline (GEN-07) | AI Engineer and Data Engineer roles return contract-checked blueprints with guardrails, sources and destinations; see `docs/architecture/genesis-ai-data.md` |
| DevOps, cloud deployment and security review plans (steps 6–7) | Done baseline (GEN-08) | DevOps Engineer, Cloud Engineer and Security Engineer roles return contract-checked blueprints with pipelines, components and controls; see `docs/architecture/genesis-devops-cloud-security.md` |
| QA, performance, code review and documentation plans (steps 8–9) | Done baseline (GEN-09) | QA Engineer, Performance Engineer, Code Reviewer and Documentation Engineer roles return contract-checked blueprints with test cases, targets, checklist items and documents; see `docs/architecture/genesis-quality-docs.md` |
| CEO / Organizational Coordinator, Project Manager and Release Manager plans | Done baseline (GEN-10) | Role agents return contract-checked coordination, project and release blueprints; the roster now installs eighteen roles; see `docs/architecture/genesis-planning-release.md` |
| Planning gate and approved context (GEN-10) | Done baseline | Project-linked GENESIS workflows plan, start and pass an approved plan only with an `ACTIVE` project, an `APPROVED` requirement and `APPROVED` architecture and database designs; approved data loads into task inputs; non-project workflows keep CORE-09 behavior |
| Archive / history | Done baseline | `POST /:projectId/archive` sets `ARCHIVED` and frees the project name; archived rows stay readable |
| Project files, terminal, Git workspace | Not yet | Needs the tool broker and sandbox |
| Project UI | Done baseline (P10) | `apps/web` route `#/w/:workspaceId/genesis`: project list, create, configure, activate/archive and linked requirements/designs views; full role-output and artifact history remain later work |

## States

```text
DRAFT --configure--> CONFIGURED --activate--> ACTIVE --archive--> ARCHIVED
  \______________________|_______________________|___________________^
                                   archive (from any state except ARCHIVED)
```

- `PATCH /:projectId` (name, objective) is allowed only in `DRAFT` and `CONFIGURED` (`409 project_not_editable`).
- `PUT /:projectId/configuration` is allowed only in `DRAFT` and `CONFIGURED` (`409 project_not_configurable`). Reconfigure keeps `configured_at`.
- `POST /:projectId/activate` requires `CONFIGURED` (`409 project_not_activatable`). `VIEWER`/`security_analyst` get `403 forbidden`.
- `POST /:projectId/archive` works from `DRAFT`, `CONFIGURED` or `ACTIVE`; a second archive returns `409 project_already_archived`.
- Archived projects are read-only and cannot take new workflows.

## Field rules

- `name`: trimmed text, 1–120 characters, no control characters. Unique per workspace on `lower(name)` while the project is not archived (`409 project_name_taken`).
- `objective`: trimmed text, 1–4000 characters.
- `stack`: array of 1–20 items, each 1–80 characters, no control characters; trimmed and deduplicated case-insensitively (first spelling kept). Missing or empty array gives `400 invalid_stack`.
- `constraints`: optional array of 0–20 items, each 1–200 characters, no control characters; deduplicated the same way (`400 invalid_constraints`).
- `idempotencyKey`: optional `[A-Za-z0-9._:-]{1,120}`; a repeat returns the existing project with `200`.

## Roles and division

GENESIS projects belong to the `genesis` division. `projects.read` is granted to all roles and `projects.manage` to non-viewer roles, then the division policy applies:

- `owner`, `admin`, `developer`: read and manage GENESIS projects.
- `viewer`: read only (`403 forbidden` on create, update, configure, activate, archive).
- `security_analyst`: AEGIS-only; `403 forbidden` (`division_forbidden` in the audit row) on GENESIS project routes.
- Non-members and unknown workspaces: `404 workspace_not_found`.

## Project boundary on workflows

Migration 0009 adds `workflows.project_id` with a composite foreign key to `genesis_projects (workspace_id, id)` and the check `project_id IS NULL OR division = 'genesis'`.

- `POST /api/workspaces/:workspaceId/workflows` accepts an optional `projectId` for `division: "genesis"`.
- The project must exist in the same workspace (`404 project_not_found`) and be `ACTIVE` (`409 project_not_active`). A non-GENESIS workflow with `projectId` returns `400 invalid_project`.
- The workflow response shows `projectId` (or `null`).
- `GET /genesis/projects/:projectId` lists up to 50 linked workflows (newest first): `{ id, title, status, correlationId, createdAt, startedAt, finishedAt }`.
- Deleting a project only clears the link (`ON DELETE SET NULL`); there is no project delete route.

## Role agents (GEN-02)

`POST /api/workspaces/:workspaceId/genesis/roster/install` registers the Product Manager (`product-manager`, capability `product.analysis`), Business Analyst (`business-analyst`, capability `requirements.analysis`), System Architect (`system-architect`, capability `architecture.design`) and Database Architect (`database-architect`, capability `database.design`) agents in `draft` state. It is idempotent by slug and needs owner or admin (see `docs/architecture/genesis-agents.md` and `docs/architecture/genesis-designs.md` for the full rules, contracts, permissions and audit events).

## Requirements (GEN-03)

Project requirements are versioned under `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements`: analyze, edit a draft, submit, review (approve or reject), revise and read the approved version. Requirement rows use the project composite foreign key and cascade with a project delete; archived projects take no requirement writes. Full rules: `docs/architecture/genesis-requirements.md`, ADR 0013.

## Designs (GEN-04)

Architecture and database design proposals are versioned under `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs`: create a `DRAFT` version per project and kind from the approved requirements, submit, review (approve or reject) and read the approved versions. One `APPROVED` version exists per kind; design rows use the project composite foreign key and cascade with a project delete; archived projects take no design writes. Full rules: `docs/architecture/genesis-designs.md`, ADR 0014.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/genesis/projects` and need a Bearer token and workspace membership.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| POST | `/` | `projects.manage` + GENESIS | `201` `{ project }`; `200` replay | `400 invalid_name/objective/idempotency_key`; `403 forbidden`; `404 workspace_not_found`; `409 project_name_taken` |
| GET | `/` | `projects.read` + GENESIS | `200` `{ projects }` (optional `status`) | `400 invalid_status`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/:projectId` | `projects.read` + GENESIS | `200` `{ project }` with `workflows` | `403 forbidden`; `404 project_not_found` |
| PATCH | `/:projectId` | `projects.manage` + GENESIS | `200` `{ project }` | `400 invalid_update/name/objective`; `403 forbidden`; `404 project_not_found`; `409 project_not_editable`, `project_name_taken` |
| PUT | `/:projectId/configuration` | `projects.manage` + GENESIS | `200` `{ project }` in `CONFIGURED` | `400 invalid_stack/constraints`; `403 forbidden`; `404 project_not_found`; `409 project_not_configurable` |
| POST | `/:projectId/activate` | `projects.manage` + GENESIS | `200` `{ project }` in `ACTIVE` | `403 forbidden`; `404 project_not_found`; `409 project_not_activatable` |
| POST | `/:projectId/archive` | `projects.manage` + GENESIS | `200` `{ project }` in `ARCHIVED` | `403 forbidden`; `404 project_not_found`; `409 project_already_archived` |

Create body: `{ "name": "Shop API", "objective": "Build a local-first shop API.", "idempotencyKey": "optional-key" }`.

Configure body: `{ "stack": ["Node.js", "PostgreSQL"], "constraints": ["No paid APIs"] }`.

Update body: `{ "name"?: "New name", "objective"?: "New objective." }`; send at least one field.

## Audit events

Division `genesis`; `resource_type = 'project'`; metadata carries status, counts, changed field names, correlation id or a denial reason only. Project name, objective, stack and constraint text are never written to audit metadata.

| Action | Outcomes | Metadata |
|---|---|---|
| `project.create` | ok; denied | `{ status, stackCount, constraintCount, correlationId }`; reason |
| `project.update` | ok; denied | `{ status, changed }`; reason |
| `project.configure` | ok; denied | `{ status, stackCount, constraintCount }`; reason |
| `project.activate` | ok; denied | `{ status }`; reason |
| `project.archive` | ok; denied | `{ status }`; reason |
| `project.access` | denied | reason (`not_member`, `insufficient_role`, `division_forbidden`, `project_not_found`) |

## Data model (migration 0009)

- `genesis_projects`: uuid PK; `workspace_id` FK cascade; `name` 1–120; `objective` 1–4000; `stack` and `constraints` JSONB arrays; `status` check; `correlation_id`; optional unique `idempotency_key` per workspace; creator; `created_at`, `configured_at`, `archived_at`, `updated_at` with trigger; unique `(workspace_id, id)`; unique active name index on `(workspace_id, lower(name)) WHERE status <> 'ARCHIVED'`; created and status indexes.
- `workflows.project_id`: nullable uuid; composite FK `(workspace_id, project_id)` to `genesis_projects (workspace_id, id)` with `ON DELETE SET NULL (project_id)`; check `project_id IS NULL OR division = 'genesis'`; partial index `(workspace_id, project_id)`.

## Checks

```bash
npm test
npm run db:migrate
npm run test:integration:genesis
npm run verify:genesis
```

Related: `docs/architecture/workspaces.md`, `docs/architecture/orchestrator.md`, `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-requirements.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/database.md`, ADR 0011, ADR 0012, ADR 0013, ADR 0014.
