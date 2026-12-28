# ADR 0020 — GENESIS Planning Gate, Coordination, Project and Release Roles (GEN-10)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-10 |
| Date | 2026-12-28 |
| Source | `SYNTRA_01` FR-04, FR-08, FR-10, FR-11, FR-17, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 3–9; ADR 0006, ADR 0009, ADR 0012, ADR 0013, ADR 0014, ADR 0019 |

## Context

GEN-02 to GEN-09 delivered fifteen GENESIS role agents as reviewed blueprints. PDF 02 §4 lists eighteen GENESIS roles. The roster was missing the CEO / Organizational Coordinator ("High-level prioritization and escalation; not a substitute for deterministic orchestration"), the Project Manager ("Plans, dependencies, progress and coordination") and the Release Manager ("Release readiness and versioning"). Earlier ADRs deferred two GEN-10 items: a planning gate on the project's approved requirements and approved architecture and database designs, and automatic loading of approved requirement and design data into role task inputs. GEN-10 is the final GENESIS subpart and must close the division baseline.

No task-level approval gate was added for these roles. The platform still has no sandbox, tool broker, artifact store or release executor, and runs local-first with `LLM_ENABLED=false` by default. GEN-10 must add the roles and gate without claiming releases, schedules, routing changes or deployed code that do not exist.

## Decision

1. **New roles `ceo_coordinator`, `project_manager` and `release_manager`.** Titles `CEO / Organizational Coordinator`, `Project Manager` and `Release Manager`; slugs `ceo-coordinator`, `project-manager` and `release-manager`; capabilities `coordination.escalation`, `project.planning` and `release.management`; output contracts `coordination-brief`, `project-plan` and `release-plan`; output names `coordination_brief`, `project_plan` and `release_plan`. Role routing stays the GEN-02 path; the CEO title and its variants normalize to `ceo_coordinator`.
2. **Structured coordination brief.** `coordination-brief` holds focus, priorities (name, priority in `must`/`should`/`could`, rationale), escalations (title, severity in `high`/`medium`/`low`/`unrated`, recommendation), decisions, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected. The brief is advisory: it does not execute or replace deterministic orchestration.
3. **Structured project plan.** `project-plan` holds plan scope, milestones (name, purpose), dependencies (from, to, description), risks (title, severity, recommendation), assumptions and unresolved questions. It does not reschedule workflows or assign agents.
4. **Structured release plan.** `release-plan` holds release scope, version (or `Not decided`), readiness checks, steps (name, purpose), blockers (title, severity, recommendation), assumptions and unresolved questions. It does not tag, release or deploy.
5. **Roster expands to eighteen roles.** `POST /api/workspaces/:workspaceId/genesis/roster/install` installs eighteen role agents by default. Subsets, idempotency by slug, `draft` start state, least-privilege tool permissions and content-free audit metadata stay as in GEN-02 and GEN-04 to GEN-09.
6. **Planning gate for project-linked GENESIS workflows.** `plan`, `start` and an `approved` plan decision require the linked project to be `ACTIVE`, one `APPROVED` requirements version, and `APPROVED` `architecture` and `database` designs. Failures return `409 requirement_not_approved`, `409 design_not_approved`, `409 project_not_active` or `404 project_not_found`, and write a denied audit row with a safe reason. A GENESIS workflow without `projectId` keeps the CORE-09 behavior.
7. **Gate traceability without a migration.** The gate reads existing `genesis_projects`, `genesis_requirements` and `genesis_designs` rows. Approved records already hold reviewer and review time. A successful `workflow.plan` audit row records `genesisGate: { requirementVersion, architectureVersion, databaseVersion }`.
8. **Approved context loaded at dispatch.** `engine-store.js` loads the project's approved requirement and both approved designs inside the workflow transaction and passes them to `buildAgentTask`. The task receives bounded named inputs (`project.objective`, `project.stack`, `project.constraints`, `requirements.summary`, `requirements.functional`, `requirements.non_functional`, `requirements.constraints`, `requirements.assumptions`, `requirements.open_questions`, `design.architecture`, `design.database`, `design.entities`, `design.relationships`, `design.queries`), each clipped to 1000 characters and inside the existing 50-input limit. The existing Python baselines read these names.
9. **Blueprints, not executed work.** Deterministic baselines only copy or format supplied data. Missing values become unresolved questions or safe defaults (`Not decided`, four candidate release readiness checks). No date, result, owner, benchmark, approval or release tag is invented. LLM output goes only through the gateway and must match the schema; other answers return `FAILED` with `invalid_role_output`.
10. **GEN-10 closes the GENESIS division baseline.** All eighteen PDF 02 §4 GENESIS roles exist as schema-checked role agents, and the planning gate and approved context wiring close the deferred GEN-09 items. AEGIS is the next division. Real file execution, artifact storage, persisted versions and reviews, release execution and the web UI stay open.

## Consequences

- A project-linked GENESIS workflow cannot plan or start until its requirement, architecture design and database design are approved. Denials are audited without project content.
- Every dispatched task of a project workflow receives the approved requirement and design context as named inputs; role agents can use it without manual input copying.
- `project.planning` now selects the `project-manager` roster agent by default in workspaces that installed the full roster. Existing custom agents keep their capabilities and order-based selection.
- Non-project GENESIS workflows and AEGIS workflows keep their existing behavior.
- The new roles are shallow extractive baselines: missing inputs become empty lists, default placeholders and open questions. They do not route work, schedule milestones, run tests, tag releases or deploy.
- No database migration is needed for GEN-10.
