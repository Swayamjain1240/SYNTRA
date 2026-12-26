# ADR 0011 — GENESIS Foundation and Project Management (GEN-01)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-01 |
| Date | 2026-12-26 |
| Source | `SYNTRA_01` FR-04, FR-17, NFR-01, NFR-08, §5, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 1–2; `SYNTRA_04` §6; ADR 0003, ADR 0005, ADR 0009 |

## Context

CORE-01 through CORE-10 built the shared control plane: accounts, workspaces and roles, agent registry, runtime and jobs, LLM usage, workflows and memory, Command Center, observability and notifications. Phase 2 starts the GENESIS division. FR-04 requires GENESIS users to create projects and submit requirements and stack preferences. PDF 03 §4 starts the GENESIS flow with step 1 (create project and ownership scope) and step 2 (choose stack and constraints, validate input and identify missing decisions). PDF 04 §6 places projects between the workspace and its workflows, and NFR-08 requires the project boundary in every data path. Requirements analysis, review and approval are later subparts (GEN-02, GEN-03). The project stays local-first with PostgreSQL only.

## Decision

1. **Projects are a first-class workspace resource.** Migration `0009_genesis_projects.sql` adds `genesis_projects` with `workspace_id` (cascade), `name`, `objective`, JSONB `stack` and `constraints` arrays, status, `correlation_id`, optional `idempotency_key`, creator and timestamps (`configured_at`, `archived_at`, `updated_at` trigger).
2. **The lifecycle is explicit and forward-only for work.** States are `DRAFT`, `CONFIGURED`, `ACTIVE` and `ARCHIVED`. Create starts in `DRAFT`; configure moves to `CONFIGURED`; activate moves `CONFIGURED` to `ACTIVE`; archive works from any non-archived state and sets `archived_at`. Name and objective edits and configuration are allowed only in `DRAFT` and `CONFIGURED`; reconfiguration keeps `configured_at`.
3. **Input is validated on the server.** Name 1–120 characters with no control characters, objective 1–4000. `stack` needs 1–20 items of 1–80 characters; `constraints` allows 0–20 items of 1–200 characters; both lists reject control characters and deduplicate case-insensitively, keeping the first spelling. A missing stack returns `400 invalid_stack`.
4. **Active project names are unique per workspace.** A partial unique index on `(workspace_id, lower(name)) WHERE status <> 'ARCHIVED'` returns `409 project_name_taken`. Archiving frees the name for a new project; archived rows remain readable.
5. **GENESIS division permissions apply.** `projects.read` is added for all roles and `projects.manage` for owner, admin, developer and security_analyst, then the existing division helpers apply: owner/admin/developer manage GENESIS; viewer reads only; security_analyst is AEGIS-only and gets `403 forbidden`. Non-members get `404 workspace_not_found`.
6. **Workflows can attach to one ACTIVE project.** Migration 0009 adds `workflows.project_id` with a composite foreign key to `genesis_projects (workspace_id, id)` (`ON DELETE SET NULL (project_id)`) and a check that only GENESIS workflows can carry a project. `POST /workflows` accepts an optional `projectId`: the project must exist in the workspace (`404 project_not_found`) and be `ACTIVE` (`409 project_not_active`); a non-GENESIS workflow with a project returns `400 invalid_project`. The workflow response and `GET /genesis/projects/:projectId` expose the link.
7. **Project detail shows linked work.** `GET /genesis/projects/:projectId` returns the project plus up to 50 linked workflows (id, title, status, correlation id, timestamps), newest first.
8. **Creating a project is idempotent.** An optional `idempotencyKey` (`[A-Za-z0-9._:-]{1,120}`) makes a repeat creation return the existing project with `200`, in one transaction with the workspace row locked.
9. **Audit is content-free.** Every project action and denial writes a `genesis` audit row with `resource_type = 'project'`. Metadata holds status, counts, changed field names, correlation id or a denial reason only. Name, objective, stack and constraint text are never audited.
10. **Requirements, approvals and files are deferred.** GEN-01 stores the project record and its configuration only. Requirements analysis and approval (FR-04 review/approve) come in GEN-02 and GEN-03, approval gates later, and project file, terminal and Git access needs the tool broker and sandbox.

## Consequences

- A GENESIS project moves from `DRAFT` to `ACTIVE` with a recorded stack and constraints, and only then accepts workflows in the workspace. AEGIS workflows can never attach to a GENESIS project; the database enforces this too.
- Archived projects are immutable and free their name. There is no project delete route; a direct delete clears workflow links only.
- Project lists, details and linked workflows are readable by owner/admin/developer/viewer and hidden from security_analyst.
- The project boundary is now on `workflows`; memory and artifacts are not yet project-scoped. Project-scoped memory and artifact storage can reuse `project_id` in later subparts.
- Stack and constraint lists are stored as JSONB arrays; a project scope field (for example target platform details) needs a new migration when GEN-02 requirements arrive.
