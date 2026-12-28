# SYNTRA — GENESIS Role Agents: Product Manager, Business Analyst, Design Architects, Engineering, AI, Data, DevOps, Cloud, Security, QA, Performance, Code Review, Documentation, CEO / Organizational Coordinator, Project Manager and Release Manager Roles (GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08, GEN-09, GEN-10)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-02, extended in GEN-04, GEN-05, GEN-06, GEN-07, GEN-08, GEN-09 and GEN-10 |
| Source of truth | `SYNTRA_01` FR-04, §5, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 3–4, 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019, ADR 0020 |
| Code | `services/ai-runtime/app/agents/`, `apps/api/src/genesis/roster.js`, `apps/api/src/genesis/operations-roster.js`, `apps/api/src/genesis/designs-*.js`, `apps/api/src/workflows/genesis-gate.js`, eighteen contract schemas |

## What is implemented

| Requirement (PDF 03 §4) | Status | Note |
|---|---|---|
| Step 3: Product Manager analyzes the idea | Done baseline | Deterministic extractive product brief, or LLM brief through the gateway when enabled |
| Step 4: Business Analyst writes requirements | Done baseline | Deterministic extractive requirements baseline, or LLM baseline through the gateway when enabled |
| Product goals, user value, feature priority | Done baseline | `product-brief` contract: goals, target users, features (`must`/`should`/`could`), success metrics, assumptions, open questions |
| Functional and non-functional requirements, constraints, acceptance criteria | Done baseline | `requirements-baseline` contract: FR-xx with 1–5 acceptance criteria, NFR-xx with category, constraints, assumptions, unresolved questions |
| Role agents in the workspace registry | Done baseline | `POST /genesis/roster/install` registers the role agents in `draft` state; an owner or admin activates them with the CORE agent API |
| Role dispatch from the orchestrator | Done baseline | The task metadata carries `agentRole` and `agentSlug` from the agent record |
| Requirements review and approval | Done baseline | GEN-03 versioned requirements accept role outputs in `POST .../requirements/analyze`; see `docs/architecture/genesis-requirements.md` |
| Step 5: System Architect and Database Architect design | Done baseline | GEN-04 adds `system_architect` and `database_architect` role agents and versioned per-project design proposals; see `docs/architecture/genesis-designs.md` |
| Step 6–7: Frontend Engineer implementation plan | Done baseline | GEN-05 adds the `frontend_engineer` role agent and `frontend-implementation` contract; see `docs/architecture/genesis-frontend.md` |
| Step 6–7: Backend Engineer implementation plan | Done baseline | GEN-06 adds the `backend_engineer` role agent and `backend-implementation` contract; see `docs/architecture/genesis-backend.md` |
| Step 6–7: AI Engineer integration plan | Done baseline | GEN-07 adds the `ai_engineer` role agent and `ai-integration` contract; see `docs/architecture/genesis-ai-data.md` |
| Step 6–7: Data Engineer pipeline plan | Done baseline | GEN-07 adds the `data_engineer` role agent and `data-pipeline` contract; see `docs/architecture/genesis-ai-data.md` |
| Step 6–7: DevOps Engineer automation plan | Done baseline | GEN-08 adds the `devops_engineer` role agent and `devops-automation` contract; see `docs/architecture/genesis-devops-cloud-security.md` |
| Step 6–7: Cloud Engineer deployment plan | Done baseline | GEN-08 adds the `cloud_engineer` role agent and `cloud-deployment` contract; see `docs/architecture/genesis-devops-cloud-security.md` |
| Step 6–7: Security Engineer review plan | Done baseline | GEN-08 adds the `security_engineer` role agent and `security-review` contract; see `docs/architecture/genesis-devops-cloud-security.md` |
| Step 8: QA Engineer test plan | Done baseline | GEN-09 adds the `qa_engineer` role agent and `qa-test-plan` contract; see `docs/architecture/genesis-quality-docs.md` |
| Step 8–9: Performance Engineer plan | Done baseline | GEN-09 adds the `performance_engineer` role agent and `performance-plan` contract; see `docs/architecture/genesis-quality-docs.md` |
| Step 8: Code Reviewer review plan | Done baseline | GEN-09 adds the `code_reviewer` role agent and `code-review` contract; see `docs/architecture/genesis-quality-docs.md` |
| Step 9: Documentation Engineer plan | Done baseline | GEN-09 adds the `documentation_engineer` role agent and `documentation-plan` contract; see `docs/architecture/genesis-quality-docs.md` |
| CEO / Organizational Coordinator prioritization and escalation | Done baseline | GEN-10 adds the `ceo_coordinator` role agent and `coordination-brief` contract; the brief is advice and does not replace deterministic orchestration; see `docs/architecture/genesis-planning-release.md` |
| Project Manager plans, dependencies and progress | Done baseline | GEN-10 adds the `project_manager` role agent and `project-plan` contract; see `docs/architecture/genesis-planning-release.md` |
| Release Manager readiness and versioning | Done baseline | GEN-10 adds the `release_manager` role agent and `release-plan` contract; no release is tagged or deployed; see `docs/architecture/genesis-planning-release.md` |
| Planning gate and approved context | Done baseline | GEN-10 requires approved requirements and approved architecture and database designs for project-linked GENESIS workflow plan, start and approval decision, and loads approved data into task inputs; see `docs/architecture/genesis-planning-release.md` |
| Project files and artifacts from the briefs | Not yet | Needs the artifact store and tool broker; the frontend output is a file blueprint only |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract |
|---|---|---|---|---|
| `product_manager` | `Product Manager` | `product-manager` | `product.analysis` | `product-brief` |
| `business_analyst` | `Business Analyst` | `business-analyst` | `requirements.analysis` | `requirements-baseline` |
| `system_architect` | `System Architect` | `system-architect` | `architecture.design` | `architecture-proposal` |
| `database_architect` | `Database Architect` | `database-architect` | `database.design` | `database-proposal` |
| `frontend_engineer` | `Frontend Engineer` | `frontend-engineer` | `frontend.implementation` | `frontend-implementation` |
| `backend_engineer` | `Backend Engineer` | `backend-engineer` | `backend.implementation` | `backend-implementation` |
| `ai_engineer` | `AI Engineer` | `ai-engineer` | `ai.integration` | `ai-integration` |
| `data_engineer` | `Data Engineer` | `data-engineer` | `data.pipeline` | `data-pipeline` |
| `devops_engineer` | `DevOps Engineer` | `devops-engineer` | `devops.automation` | `devops-automation` |
| `cloud_engineer` | `Cloud Engineer` | `cloud-engineer` | `cloud.deployment` | `cloud-deployment` |
| `security_engineer` | `Security Engineer` | `security-engineer` | `security.review` | `security-review` |
| `qa_engineer` | `QA Engineer` | `qa-engineer` | `qa.testing` | `qa-test-plan` |
| `performance_engineer` | `Performance Engineer` | `performance-engineer` | `performance.optimization` | `performance-plan` |
| `code_reviewer` | `Code Reviewer` | `code-reviewer` | `code.review` | `code-review` |
| `documentation_engineer` | `Documentation Engineer` | `documentation-engineer` | `documentation.authoring` | `documentation-plan` |
| `ceo_coordinator` | `CEO / Organizational Coordinator` | `ceo-coordinator` | `coordination.escalation` | `coordination-brief` |
| `project_manager` | `Project Manager` | `project-manager` | `project.planning` | `project-plan` |
| `release_manager` | `Release Manager` | `release-manager` | `release.management` | `release-plan` |

- The runtime reads the role from `task.metadata.agentRole` for `division: "genesis"` tasks only. Case, spaces and hyphens are normalized (`Product Manager` and `product-manager` both map to `project_manager`); `CEO / Organizational Coordinator`, `ceo-organizational-coordinator` and `ceo` map to `ceo_coordinator`.
- A GENESIS task with another role title, a missing role, or an AEGIS task keeps the CORE executor (base executor, or LLM gateway executor when enabled).
- The orchestrator sets `metadata.agentRole` from `agents.role` and `metadata.agentSlug` from `agents.slug` when it builds the task. Other tasks keep the CORE task metadata.

## Roster install

`POST /api/workspaces/:workspaceId/genesis/roster/install` registers the eighteen GENESIS role agents (product manager, business analyst, system architect, database architect, frontend engineer, backend engineer, AI engineer, data engineer, DevOps engineer, cloud engineer, security engineer, QA engineer, performance engineer, code reviewer, documentation engineer, CEO / Organizational Coordinator, Project Manager, Release Manager). The GEN-04 architect roles are covered in `docs/architecture/genesis-designs.md`; the GEN-05 frontend role in `docs/architecture/genesis-frontend.md`; the GEN-06 backend role in `docs/architecture/genesis-backend.md`; the GEN-07 AI and data roles in `docs/architecture/genesis-ai-data.md`; the GEN-08 DevOps, cloud and security roles in `docs/architecture/genesis-devops-cloud-security.md`; the GEN-09 QA, performance, code review and documentation roles in `docs/architecture/genesis-quality-docs.md`; the GEN-10 CEO / Organizational Coordinator, Project Manager and Release Manager roles in `docs/architecture/genesis-planning-release.md`.

- Permission: Bearer token, `agents.manage` and `projects.manage`, and GENESIS division management. In practice this is owner or admin. Developer and viewer get `403 forbidden`; security_analyst gets `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all eighteen roles) or `{ "roles": ["product_manager"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created with version `1.0.0`, contract `1.0`, its role capability (`product.analysis`, `requirements.analysis`, `architecture.design`, `database.design`, `frontend.implementation`, `backend.implementation`, `ai.integration`, `data.pipeline`, `devops.automation`, `cloud.deployment`, `security.review`, `qa.testing`, `performance.optimization`, `code.review`, `documentation.authoring`, `coordination.escalation`, `project.planning` or `release.management`), model policy `{ taskClass: "planning", allowedProviders: [], maxTokens: 4000 }`, and tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`.
- Install is idempotent by slug. A first install returns `201`; a repeat or subset install returns `200` with `created: []` and the existing slugs. Existing agents are not changed.
- Agents start in `draft`. Activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Response: `{ "roster": { "roles": [...], "created": [...], "existing": [...], "agents": [{ id, workspaceId, slug, name, division, role, lifecycleState, version, capabilities, createdAt }] } }`.
- Audit: action `genesis.roster_install`, division `genesis`, `resource_type = "roster"`, `resource_id = workspaceId`; metadata holds `roles`, `created` slugs and `existing` slugs only. Denials write a denied row with the reason.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only the task objective and named task inputs. It never calls a model and marks `metadata.mode = "deterministic"` and `modelCalled = false`.

Inputs read by name (first non-empty value wins):

| Input | Used for |
|---|---|
| `requirements.idea`, `project.objective`, `workflow_objective` | Idea text; falls back to the task objective |
| `project.stack`, `requirements.stack` | Stack preference (lines, JSON array or `;` list) |
| `project.constraints`, `requirements.constraints` | Constraints; task `constraints` are added after them |
| `requirements.features`, `project.features` | Product brief features; optional `must:`/`should:`/`could:` prefix |
| `requirements.functional`, `requirements.functional_requirements` | Baseline functional requirements; optional priority prefix |
| `requirements.non_functional`, `requirements.nonfunctional` | Baseline NFRs; optional `category:` prefix or keyword classification |
| `requirements.target_users`, `requirements.success_metrics` | Product brief lists |
| `requirements.assumptions`, `requirements.open_questions` | Shared lists |
| `design.architecture`, `design.database` | Approved design summaries for the role prompt (GEN-05) |
| `frontend.*` inputs | GEN-05 frontend plan inputs; see `docs/architecture/genesis-frontend.md` |
| `backend.*` inputs | GEN-06 backend plan inputs; see `docs/architecture/genesis-backend.md` |
| `ai.*` inputs | GEN-07 AI plan inputs; see `docs/architecture/genesis-ai-data.md` |
| `data.*` inputs | GEN-07 data plan inputs; see `docs/architecture/genesis-ai-data.md` |
| `devops.*` inputs | GEN-08 DevOps plan inputs; see `docs/architecture/genesis-devops-cloud-security.md` |
| `cloud.*` inputs | GEN-08 cloud deployment inputs; see `docs/architecture/genesis-devops-cloud-security.md` |
| `security.*` inputs | GEN-08 security review inputs; see `docs/architecture/genesis-devops-cloud-security.md` |
| `qa.*` inputs | GEN-09 QA test plan inputs; see `docs/architecture/genesis-quality-docs.md` |
| `performance.*` inputs | GEN-09 performance plan inputs; see `docs/architecture/genesis-quality-docs.md` |
| `code_review.*` inputs | GEN-09 code review inputs; see `docs/architecture/genesis-quality-docs.md` |
| `documentation.*` inputs | GEN-09 documentation plan inputs; see `docs/architecture/genesis-quality-docs.md` |
| `coordination.*` inputs | GEN-10 coordination brief inputs; see `docs/architecture/genesis-planning-release.md` |
| `project_manager.*` inputs | GEN-10 project plan inputs; see `docs/architecture/genesis-planning-release.md` |
| `release.*` inputs | GEN-10 release plan inputs; see `docs/architecture/genesis-planning-release.md` |
| Approved `project.*`, `requirements.*`, `design.*` inputs | GEN-10 workflow dispatch loads the approved requirement and approved architecture and database designs into every task of a project-linked GENESIS workflow; see `docs/architecture/genesis-planning-release.md` |

Product Manager baseline:

- Goals: up to five idea sentences.
- Features: explicit features when given, else the idea sentences. Priority comes from a prefix, else the first item is `must`, the second `should`, the rest `could`.
- Missing target users, success metrics, stack, constraints or explicit features add open questions. The value text says the feature is a candidate that needs review.

Business Analyst baseline:

- Functional requirements: explicit functional items, else features, else idea sentences. IDs are `FR-01`, `FR-02`, ...; priority uses the same prefix/default rule; each item gets two generic acceptance criteria (the behavior is demonstrated; invalid input gets a clear error).
- Non-functional requirements: explicit items classified as `security`, `performance`, `reliability`, `maintainability`, `usability`, `portability`, `compliance` or `other`; IDs are `NFR-01`, ...; an empty list is allowed.
- Missing constraints, stack, NFRs or functional input add unresolved questions.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON shape and the contract limits, and separates untrusted project data from the instructions.
- Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The model answer must be a JSON object (markdown fences are tolerated). The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against the role schema.
- Non-JSON text or a schema mismatch returns a `FAILED` result with `error.code = "invalid_role_output"`. The model text is never copied into the result or error. Gateway errors keep their safe code (for example `provider_timeout`) and include the `llm` usage block.

### Result shape

- `outputs`: one item, `{ name: "product_brief" | "requirements_baseline", kind: "json", summary }`; the summary is at most 2000 characters. Top-level summary is at most 4000 characters.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.
- The structured brief or baseline is in `metadata.structuredOutput`; the result contract stays unchanged.

## Contracts

Eighteen role schemas are added in `packages/contracts/schemas/v1/` and exposed in JS (`SCHEMAS`, `validateProductBrief`, `validateRequirementsBaseline`, `validateArchitectureProposal`, `validateDatabaseProposal`, `validateFrontendImplementation`, `validateBackendImplementation`, `validateAiIntegration`, `validateDataPipeline`, `validateDevopsAutomation`, `validateCloudDeployment`, `validateSecurityReview`, `validateQaTestPlan`, `validatePerformancePlan`, `validateCodeReview`, `validateDocumentationPlan`, `validateCoordinationBrief`, `validateProjectPlan`, `validateReleasePlan`) and Python (`SCHEMA_FILES`, `validate_product_brief`, `validate_requirements_baseline`, `validate_architecture_proposal`, `validate_database_proposal`, `validate_frontend_implementation`, `validate_backend_implementation`, `validate_ai_integration`, `validate_data_pipeline`, `validate_devops_automation`, `validate_cloud_deployment`, `validate_security_review`, `validate_qa_test_plan`, `validate_performance_plan`, `validate_code_review`, `validate_documentation_plan`, `validate_coordination_brief`, `validate_project_plan`, `validate_release_plan`).

| Schema | Key fields |
|---|---|
| `product-brief` | `role: "product_manager"`, `mode`, `summary`, `goals`, `targetUsers`, `features[{ name, priority, value }]`, `successMetrics`, `assumptions`, `openQuestions` |
| `requirements-baseline` | `role: "business_analyst"`, `mode`, `summary`, `functionalRequirements[{ id: FR-xx, title, description, priority, acceptanceCriteria(1–5) }]`, `nonFunctionalRequirements[{ id: NFR-xx, category, statement }]`, `constraints`, `assumptions`, `unresolvedQuestions` |
| `architecture-proposal` | `role: "system_architect"`, `mode`, `summary`, `components[{ name, responsibility, technology }]`, `decisions[{ title, choice, rationale }]`, `dependencies[{ from, to, description }]`, `assumptions`, `unresolvedQuestions` (GEN-04) |
| `database-proposal` | `role: "database_architect"`, `mode`, `summary`, `entities[{ name, description, fields[{ name, type, nullable }] }]`, `relationships[{ from, to, cardinality, description }]`, `integrityRules`, `queryPatterns[{ name, description }]`, `assumptions`, `unresolvedQuestions` (GEN-04) |
| `frontend-implementation` | `role: "frontend_engineer"`, `mode`, `summary`, `framework`, `routes[{ path, name, purpose }]` (1–20), `components[{ name, responsibility, file }]` (1–20), `files[{ path, purpose }]` (0–40), `apiCalls[{ method, path, purpose }]` (0–30), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-05) |
| `backend-implementation` | `role: "backend_engineer"`, `mode`, `summary`, `runtime`, `endpoints[{ method, path, purpose }]` (0–30), `modules[{ name, responsibility, path }]` (1–20), `files[{ path, purpose }]` (0–40), `integrations` (0–20), `tests`, `assumptions`, `unresolvedQuestions`; relative module and file paths reject `..` segments (GEN-06) |
| `ai-integration` | `role: "ai_engineer"`, `mode`, `summary`, `modelAccess`, `features[{ name, purpose }]` (0–20), `workflows[{ name, purpose }]` (0–20), `guardrails` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-07) |
| `data-pipeline` | `role: "data_engineer"`, `mode`, `summary`, `schedule`, `sources[{ name, type, purpose }]` (0–20), `transformations[{ name, purpose }]` (0–30), `destinations[{ name, type, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-07) |
| `devops-automation` | `role: "devops_engineer"`, `mode`, `summary`, `ciSystem`, `pipelines[{ name, trigger, purpose }]` (0–20), `environments[{ name, purpose }]` (0–20), `checks` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-08) |
| `cloud-deployment` | `role: "cloud_engineer"`, `mode`, `summary`, `provider`, `components[{ name, type, purpose }]` (0–20), `environments[{ name, purpose }]` (0–20), `deploymentSteps[{ name, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-08) |
| `security-review` | `role: "security_engineer"`, `mode`, `summary`, `reviewScope`, `findings[{ title, severity (high|medium|low|unrated), recommendation }]` (0–20), `controls` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-08) |
| `qa-test-plan` | `role: "qa_engineer"`, `mode`, `summary`, `testScope`, `testCases[{ name, type, purpose }]` (0–20), `checks` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `performance-plan` | `role: "performance_engineer"`, `mode`, `summary`, `workload`, `targets[{ name, metric, target }]` (0–20), `scenarios[{ name, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `code-review` | `role: "code_reviewer"`, `mode`, `summary`, `reviewScope`, `checklist` (0–20), `findings[{ title, severity (high|medium|low|unrated), recommendation }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `documentation-plan` | `role: "documentation_engineer"`, `mode`, `summary`, `docScope`, `documents[{ name, audience, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `coordination-brief` | `role: "ceo_coordinator"`, `mode`, `summary`, `focus`, `priorities[{ name, priority, rationale }]` (0–20), `escalations[{ title, severity, recommendation }]` (0–20), `decisions`, `assumptions`, `unresolvedQuestions` (GEN-10) |
| `project-plan` | `role: "project_manager"`, `mode`, `summary`, `planScope`, `milestones[{ name, purpose }]` (0–20), `dependencies[{ from, to, description }]` (0–30), `risks[{ title, severity, recommendation }]` (0–20), `assumptions`, `unresolvedQuestions` (GEN-10) |
| `release-plan` | `role: "release_manager"`, `mode`, `summary`, `releaseScope`, `version`, `readinessChecks` (0–20), `steps[{ name, purpose }]` (0–20), `blockers[{ title, severity, recommendation }]` (0–20), `assumptions`, `unresolvedQuestions` (GEN-10) |

All objects reject unknown fields.

## Safety and limits

- No new migration: the roster uses the existing `agents` and `agent_versions` tables and writes `audit_events`.
- Roster install writes only fixed agent definitions; request data cannot inject instructions or endpoints.
- Project text is never written to audit metadata or logs.
- Deterministic output copies input text into the role output; the caller must treat it as untrusted content that needs review (GEN-03).
- The baseline is extractive only. It does not judge quality, test coverage or feasibility, and it does not replace review by a person.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:genesis-agents
npm run verify:genesis-frontend
npm run verify:genesis-backend
npm run verify:genesis-ai-data
npm run verify:genesis-devops-cloud-security
npm run verify:genesis-quality-docs
npm run verify:genesis-planning-release
npm run test:integration:genesis-agents
```

Related: `docs/architecture/genesis-projects.md`, `docs/architecture/genesis-requirements.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/genesis-frontend.md`, `docs/architecture/genesis-backend.md`, `docs/architecture/genesis-ai-data.md`, `docs/architecture/genesis-devops-cloud-security.md`, `docs/architecture/genesis-quality-docs.md`, `docs/architecture/genesis-planning-release.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/orchestrator.md`, `docs/architecture/agent-runtime.md`, ADR 0012, ADR 0013, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019, ADR 0020.
