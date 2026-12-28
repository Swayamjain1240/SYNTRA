# SYNTRA — GENESIS Planning Gate, Coordination, Project and Release Roles (GEN-10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-10 |
| Source of truth | `SYNTRA_01` FR-04, FR-08, FR-10, FR-11, FR-17, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 3–9; ADR 0006, ADR 0009, ADR 0012, ADR 0013, ADR 0014, ADR 0019, ADR 0020 |
| Code | `packages/contracts/schemas/v1/{coordination-brief,project-plan,release-plan}.schema.json`, `services/ai-runtime/app/agents/{ceo_coordinator,project_manager,release_manager}.py`, `services/ai-runtime/app/agents/{roles,executor,inputs}.py`, `apps/api/src/genesis/roster.js`, `apps/api/src/workflows/{genesis-gate,task-builder,store,service,engine-store}.js` |

## What is implemented

| Requirement (PDF 02 §4, PDF 03 §4) | Status | Note |
|---|---|---|
| CEO / Organizational Coordinator role | Done baseline | `ceo-coordinator` role agent with capability `coordination.escalation` and contract `coordination-brief`: focus, priorities, escalations, decisions, assumptions, unresolved questions. The brief is advice for a person; deterministic orchestration stays in the workflow engine |
| Project Manager role | Done baseline | `project-manager` role agent with capability `project.planning` and contract `project-plan`: plan scope, milestones, dependencies, risks, assumptions, unresolved questions |
| Release Manager role | Done baseline | `release-manager` role agent with capability `release.management` and contract `release-plan`: release scope, version, readiness checks, steps, blockers, assumptions, unresolved questions |
| Full GENESIS roster | Done baseline | `POST /api/workspaces/:workspaceId/genesis/roster/install` installs eighteen role agents by default and accepts role subsets |
| Approved requirements and design gate | Done baseline | Project-linked GENESIS workflows can plan, start and pass an approved plan decision only when the project is `ACTIVE`, the project has an `APPROVED` requirements version, and the project has `APPROVED` `architecture` and `database` designs. Denials return `409 requirement_not_approved`, `409 design_not_approved`, `409 project_not_active` or `404 project_not_found` and write a denied audit row |
| Approved context in role task inputs | Done baseline | At dispatch, the workflow engine loads the project's approved requirement and both approved designs and adds bounded named inputs (`project.*`, `requirements.*`, `design.*`) to every task of the project workflow |
| Gate traceability | Done baseline | A successful `workflow.plan` audit row records `genesisGate: { requirementVersion, architectureVersion, databaseVersion }`; the approved requirement and design rows already hold reviewer and review time |
| Non-project GENESIS workflows | Unchanged | A GENESIS workflow without `projectId` keeps the CORE-09 planning and start behavior |
| Real routing, scheduling, tag or release execution | Not yet | CEO, Project Manager and Release Manager outputs are reviewed blueprints; no workflow is changed, no code is deployed and no release is tagged |
| GENESIS web UI | Not yet | `apps/web` is planned for roadmap P10 |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `ceo_coordinator` | `CEO / Organizational Coordinator` | `ceo-coordinator` | `coordination.escalation` | `coordination-brief` | `coordination_brief` |
| `project_manager` | `Project Manager` | `project-manager` | `project.planning` | `project-plan` | `project_plan` |
| `release_manager` | `Release Manager` | `release-manager` | `release.management` | `release-plan` | `release_plan` |

- Role routing uses the GEN-02 path: `metadata.agentRole` for GENESIS tasks only. `CEO / Organizational Coordinator` normalizes to `ceo_coordinator`; `Project Manager` and `Release Manager` normalize to their role keys.
- Agents start in `draft`. Tool permissions stay least-privilege: `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`.

## Planning gate

Applies to a `genesis` workflow that has a `projectId` at these actions:

| Action | Check | Failure |
|---|---|---|
| `POST /workflows/:id/plan` | Project is `ACTIVE`, one `APPROVED` requirement, `APPROVED` `architecture` and `database` designs | `409 requirement_not_approved`, `409 design_not_approved`, `409 project_not_active`, `404 project_not_found` |
| `POST /workflows/:id/start` | Same gate before the workflow moves from `PLANNED` to `RUNNING` | Same codes |
| `POST /workflows/:id/approvals/:approvalId/decision` with `approved` | Same gate before the approved plan starts | Same codes |
| `POST /workflows/:id` (create) | Existing GEN-01 project check: project exists and is `ACTIVE` | Unchanged (`400 invalid_project`, `404 project_not_found`, `409 project_not_active`) |

- The gate reads `genesis_projects`, `genesis_requirements` and `genesis_designs` by workspace and project id. It never trusts request-supplied text.
- A denied gate writes an audit row with `outcome: "denied"` and a safe `reason`; no project text is written to audit metadata.
- The gate does not need a new migration.

## Approved context inputs

At dispatch, `engine-store.js` loads the approved records inside the workflow transaction and passes them to `buildAgentTask`. Inputs are added only when present, clipped to 1000 characters and bounded by the 50-input task limit:

| Input | Content |
|---|---|
| `project.objective` | Project objective |
| `project.stack`, `project.constraints` | Project stack and constraints, one item per line |
| `requirements.summary` | Approved requirement summary |
| `requirements.functional` | Approved functional requirements as `must|should|could: FR-xx title - description` lines |
| `requirements.non_functional` | Approved non-functional requirements as `category: statement` lines |
| `requirements.constraints`, `requirements.assumptions`, `requirements.open_questions` | Approved requirement lists |
| `design.architecture` | Approved architecture summary plus components and decisions |
| `design.database` | Approved database summary plus entities and relationships |
| `design.entities` | Approved database entities as `Name: field:type, ...` lines |
| `design.relationships` | Approved relationships as `from -> to (cardinality): description` lines |
| `design.queries` | Approved query patterns as `name: description` lines |

The runtime baselines already read these names (`project.*`, `requirements.*`, `design.*`), so Frontend, Backend, AI, Data, DevOps, Cloud, Security, QA, Performance, Code Review, Documentation, Project Manager, Release Manager and CEO roles get the approved data without new parsers.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

All three baselines are extractive, mark `mode: "deterministic"`, `modelCalled: false` and `toolCalled: false`, and do not call a model.

| Role | Named inputs | Baseline rules |
|---|---|---|
| CEO / Organizational Coordinator | `coordination.focus`, `coordination.scope`, `coordination.priorities`, `coordination.goals`, `coordination.escalations`, `coordination.issues`, `coordination.decisions` | Priorities parse `Name: priority: rationale`; unknown or missing priorities use `must`, `should`, `could` order. Escalations parse `Title: severity: recommendation`; unknown severity becomes `unrated`. Focus defaults to `High-level prioritization and escalation`. Missing focus, priorities, escalations or decisions become unresolved questions. Assumption states the brief does not execute orchestration or change workflow state |
| Project Manager | `project_manager.scope`, `project_manager.plan_scope`, `project_manager.milestones`, `project.milestones`, `project_manager.dependencies`, `project.dependencies`, `project_manager.risks`, `project.risks` | Milestones parse `Name: purpose`; dependencies parse `From -> To: description`; risks parse `Title: severity: recommendation`. Plan scope defaults to `Project planning and coordination`. Missing scope, milestones, dependencies or risks become unresolved questions. Assumption states the plan does not change workflows, schedules or assignments |
| Release Manager | `release.scope`, `release.release_scope`, `release.version`, `release.release_version`, `release.checks`, `release.readiness_checks`, `release.steps`, `release.rollout_steps`, `release.blockers`, `release.findings` | Version defaults to `Not decided`. Without explicit checks it lists four fixed candidate checks (approved requirements and designs match the scope; QA, security, performance and code review results accepted; CI checks pass on the release commit; version, tag and rollback steps approved by a person). Missing version, scope, steps or blockers become unresolved questions. Assumption states no release, tag or deployment is performed |

### LLM path (only when the gateway is enabled)

- Each role prompt states the role, the JSON keys and contract limits, and separates untrusted project data from instructions.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself and validates the full object against `coordination-brief`, `project-plan` or `release-plan`.
- Non-JSON or schema-invalid answers return `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

## Contracts

| Schema | Key fields |
|---|---|
| `coordination-brief` | `role: "ceo_coordinator"`, `mode`, `summary`, `focus` (1–160), `priorities[{ name, priority (must|should|could), rationale }]` (0–20), `escalations[{ title, severity (high|medium|low|unrated), recommendation }]` (0–20), `decisions` (0–20), `assumptions`, `unresolvedQuestions` |
| `project-plan` | `role: "project_manager"`, `mode`, `summary`, `planScope` (1–160), `milestones[{ name, purpose }]` (0–20), `dependencies[{ from, to, description }]` (0–30), `risks[{ title, severity, recommendation }]` (0–20), `assumptions`, `unresolvedQuestions` |
| `release-plan` | `role: "release_manager"`, `mode`, `summary`, `releaseScope` (1–160), `version` (1–80), `readinessChecks` (0–20), `steps[{ name, purpose }]` (0–20), `blockers[{ title, severity, recommendation }]` (0–20), `assumptions`, `unresolvedQuestions` |

All objects reject unknown fields. The contracts are validated in JS (`validateCoordinationBrief`, `validateProjectPlan`, `validateReleasePlan`) and Python (`validate_coordination_brief`, `validate_project_plan`, `validate_release_plan`). These three contracts have no file path fields.

## Safety and limits

- No new migration. The gate reads existing project, requirement, design and workflow rows; dispatch context uses existing approved records inside the workflow transaction.
- Inputs are bounded and validated. Approved data is read only by workspace and project id.
- The gate does not re-read or trust plan text. Project text is never written to audit metadata or logs.
- The CEO role does not replace or bypass deterministic orchestration. The Project Manager does not reschedule workflows. The Release Manager does not tag, release or deploy.
- Every milestone, dependency, risk, priority, escalation, decision, readiness check, step and blocker is a candidate that needs review by a person.
- Persisted release records, real delivery execution, artifact storage, review persistence and the web UI remain open. AEGIS remains the next division.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:genesis-planning-release
npm run test:integration:genesis-agents
npm run test:integration:workflows
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-requirements.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/genesis-quality-docs.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/overview.md`, ADR 0019, ADR 0020.
