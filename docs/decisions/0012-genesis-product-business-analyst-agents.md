# ADR 0012 — GENESIS Product Manager and Business Analyst Agents (GEN-02)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-02 |
| Date | 2026-12-26 |
| Source | `SYNTRA_01` FR-04, §5, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 3–4; `SYNTRA_04` §6; ADR 0006, ADR 0008, ADR 0009, ADR 0011 |

## Context

GEN-01 added GENESIS projects and the workflow project boundary. PDF 03 §4 starts the GENESIS flow with step 1 (create project) and step 2 (stack and constraints). Step 3 asks the Product Manager to analyze the idea into product goals, user value and feature priority. Step 4 asks the Business Analyst to turn that into functional and non-functional requirements, constraints and acceptance criteria. The original plan gives these two work items to GEN-02. Requirements review and approval is GEN-03. The platform stays local-first with `LLM_ENABLED=false` by default, so both roles need a useful result without a paid API, and a clear, schema-checked path when the LLM Gateway is enabled.

## Decision

1. **Two role output contracts.** Add `product-brief` and `requirements-baseline` schemas in `packages/contracts/schemas/v1/`, with JS and Python exports and validators. Each pins its `role` constant (`product_manager`, `business_analyst`), accepts `mode` `deterministic` or `llm`, caps list sizes, and rejects unknown fields. `listContracts()` now returns five schemas.
2. **Role comes from the agent record through task metadata.** The workflow engine selects `a.slug, a.role` with the active agent and passes the agent to `buildAgentTask`. When present, the task metadata gets `agentRole` and `agentSlug`; CORE tasks keep their old metadata. The runtime reads `metadata.agentRole` only for `division: "genesis"` tasks and normalizes case, spaces and hyphens.
3. **Deterministic baseline by default.** With no gateway, role tasks return an extractive baseline built only from named inputs (`requirements.idea`, `project.stack`, `project.constraints`, `requirements.features`, and so on) and the task objective. It copies sentences into goals, features, requirements and open questions; priority prefixes (`must:`, `should:`, `could:`) are honored, else the first items are `must`, then `should`, then `could`. Missing decisions become open or unresolved questions. The result is marked `mode: deterministic`, `modelCalled: false`, `executor: role-baseline`. Feature value text and acceptance criteria are generic and say that review is needed; the baseline never claims measured quality.
4. **LLM path only through the gateway.** With a gateway, the role prompt states the role, schema and limits, and separates untrusted project data from the instructions. Task class, allowed providers and max tokens follow the task model policy. The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the object with the role schema. Non-JSON text or a schema mismatch gives a `FAILED` result with `invalid_role_output`; model text is never echoed. Gateway errors keep their safe code and carry the `llm` usage block.
5. **Structured output stays inside the CORE result contract.** A role result has one JSON-named output (`product_brief` or `requirements_baseline`) with a short summary, and puts the full object in `metadata.structuredOutput = { schema, data }`. The result schema is not changed, and `metadata.llm` is present only when the gateway was called.
6. **GENESIS roster install endpoint.** `POST /api/workspaces/:workspaceId/genesis/roster/install` registers the two agents from fixed definitions (`product-manager`, `business-analyst`; version `1.0.0`; capability `product.analysis` or `requirements.analysis`; model policy `planning`, no allowed providers, 4000 tokens; tool permissions allow `artifacts.read` and deny `shell.exec`, `filesystem.write`, `network.request`). Body `{}` or a role subset; other input gives `400 invalid_roles`. Install is idempotent by slug: `201` when it creates at least one agent, `200` when all exist, and existing rows are never changed. Created agents stay `draft` and are activated through the CORE agent API.
7. **Roster permissions and audit.** Roster install needs `agents.manage` and `projects.manage` plus GENESIS division management, so owner and admin only. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`. An audit row uses action `genesis.roster_install`, division `genesis`, `resource_type = "roster"`, and metadata with `roles`, `created` and `existing` slugs only.
8. **No new migration.** The roster reuses `agents`, `agent_versions` and `audit_events`; GEN-02 adds no database objects.

## Consequences

- GENESIS steps 3 and 4 run end to end: a workspace installs and activates the two role agents, plans a GENESIS workflow with `product.analysis` and `requirements.analysis` tasks, and the runtime returns a schema-valid product brief and requirements baseline with no paid API.
- Deterministic output is extractive and shallow: it reshapes given text and lists missing decisions, but it does not assess feasibility, value, risk or quality. Review and approval of these outputs is GEN-03.
- A role title typed into a custom agent is enough to select a role executor (within GENESIS). The roster endpoint is the supported path; custom agents with these titles receive the same deterministic or LLM behavior and their own model policy.
- The runtime reuses the gateway limits, redaction, retries and usage accounting for role calls; usage is logged by the existing worker path when `metadata.llm` is present.
- Role outputs are not yet stored as project artifacts or attached to a project record. When the artifact store lands, `structuredOutput` can be persisted without changing the contracts.
