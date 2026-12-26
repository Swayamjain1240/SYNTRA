# SYNTRA — GENESIS Role Agents: Product Manager, Business Analyst and Design Architects (GEN-02, GEN-04)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-02, extended in GEN-04 |
| Source of truth | `SYNTRA_01` FR-04, §5, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 3–4; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014 |
| Code | `services/ai-runtime/app/agents/`, `apps/api/src/genesis/roster.js`, `apps/api/src/genesis/operations-roster.js`, `apps/api/src/genesis/designs-*.js`, four contract schemas |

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
| Project files and artifacts from the briefs | Not yet | Needs the artifact store and tool broker |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract |
|---|---|---|---|---|
| `product_manager` | `Product Manager` | `product-manager` | `product.analysis` | `product-brief` |
| `business_analyst` | `Business Analyst` | `business-analyst` | `requirements.analysis` | `requirements-baseline` |
| `system_architect` | `System Architect` | `system-architect` | `architecture.design` | `architecture-proposal` |
| `database_architect` | `Database Architect` | `database-architect` | `database.design` | `database-proposal` |

- The runtime reads the role from `task.metadata.agentRole` for `division: "genesis"` tasks only. Case, spaces and hyphens are normalized (`Product Manager` and `product-manager` both map to `product_manager`).
- A GENESIS task with another role title, a missing role, or an AEGIS task keeps the CORE executor (base executor, or LLM gateway executor when enabled).
- The orchestrator sets `metadata.agentRole` from `agents.role` and `metadata.agentSlug` from `agents.slug` when it builds the task. Other tasks keep the CORE task metadata.

## Roster install

`POST /api/workspaces/:workspaceId/genesis/roster/install` registers the four GENESIS role agents (product manager, business analyst, system architect, database architect). The GEN-04 architect roles are covered in `docs/architecture/genesis-designs.md`.

- Permission: Bearer token, `agents.manage` and `projects.manage`, and GENESIS division management. In practice this is owner or admin. Developer and viewer get `403 forbidden`; security_analyst gets `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all four roles) or `{ "roles": ["product_manager"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created with version `1.0.0`, contract `1.0`, its role capability (`product.analysis`, `requirements.analysis`, `architecture.design` or `database.design`), model policy `{ taskClass: "planning", allowedProviders: [], maxTokens: 4000 }`, and tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`.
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

Four schemas are added in `packages/contracts/schemas/v1/` and exposed in JS (`SCHEMAS`, `validateProductBrief`, `validateRequirementsBaseline`, `validateArchitectureProposal`, `validateDatabaseProposal`) and Python (`SCHEMA_FILES`, `validate_product_brief`, `validate_requirements_baseline`, `validate_architecture_proposal`, `validate_database_proposal`).

| Schema | Key fields |
|---|---|
| `product-brief` | `role: "product_manager"`, `mode`, `summary`, `goals`, `targetUsers`, `features[{ name, priority, value }]`, `successMetrics`, `assumptions`, `openQuestions` |
| `requirements-baseline` | `role: "business_analyst"`, `mode`, `summary`, `functionalRequirements[{ id: FR-xx, title, description, priority, acceptanceCriteria(1–5) }]`, `nonFunctionalRequirements[{ id: NFR-xx, category, statement }]`, `constraints`, `assumptions`, `unresolvedQuestions` |
| `architecture-proposal` | `role: "system_architect"`, `mode`, `summary`, `components[{ name, responsibility, technology }]`, `decisions[{ title, choice, rationale }]`, `dependencies[{ from, to, description }]`, `assumptions`, `unresolvedQuestions` (GEN-04) |
| `database-proposal` | `role: "database_architect"`, `mode`, `summary`, `entities[{ name, description, fields[{ name, type, nullable }] }]`, `relationships[{ from, to, cardinality, description }]`, `integrityRules`, `queryPatterns[{ name, description }]`, `assumptions`, `unresolvedQuestions` (GEN-04) |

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
npm run test:integration:genesis-agents
```

Related: `docs/architecture/genesis-projects.md`, `docs/architecture/genesis-requirements.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/orchestrator.md`, `docs/architecture/agent-runtime.md`, ADR 0012, ADR 0013, ADR 0014.
