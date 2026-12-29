# SYNTRA — AEGIS Role Agents: Risk Assessment and Compliance (AEG-08)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-08 |
| Source of truth | `SYNTRA_01` FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 4–6; `SYNTRA_04` §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028 |
| Code | `services/ai-runtime/app/agents/risk_assessment_agent.py`, `compliance_agent.py`, `roles.py`, `inputs.py`, `executor.py`; `apps/api/src/aegis/roster.js`, `operations-roster.js`; contracts in `packages/contracts/schemas/v1/` |

## Scope confirmed from the plan and PDFs

The project plan has AEG-08 after AEG-07 as the next AEGIS role step. The PDFs define the roles:

- PDF 02 §4: the Risk Assessment Agent "Assesses likelihood, impact and priority." The Compliance Agent "Maps evidence to selected control requirements." The full AEGIS roster has 15 roles and is delivered over AEG-03 to AEG-09.
- PDF 03 §5 steps 4–6: upload evidence and preserve provenance, hash and metadata; approve controlled analysis; review findings with sources, facts and hypotheses; then report risk and remediation.
- PDF 01 §8 and §14: require defined authorization and scope before analysis; preserve provenance and integrity metadata; distinguish observed facts, hypotheses and recommendations; include confidence and limitations; require explicit human authorization for active testing, containment, remediation or consequential actions.
- PDF 04 §8–§9: AEGIS file and malware triage use dedicated isolated analysis environments; uploads are untrusted; preserve originals and analyze copies where appropriate; do not permit silent active scanning, containment or remediation; isolate AEGIS workers and tools and restrict network access; do not send real AEGIS evidence to the experimental model provider.

AEG-08 delivers the next two AEGIS role agents, their two output contracts, deterministic baselines, schema-checked LLM paths through the gateway, division-aware routing and the expanded AEGIS roster install. It does not run a quantitative risk model, map or parse evidence content, run a compliance audit, call a control framework service, perform active actions or orchestrate an investigation. Those remain later AEGIS subparts.

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `risk_assessment_agent` | `Risk Assessment Agent` | `risk-assessment-agent` | `risk.assessment` | `risk-assessment-report` | `risk_assessment_report` |
| `compliance_agent` | `Compliance Agent` | `compliance-agent` | `compliance.mapping` | `compliance-report` | `compliance_report` |

- The runtime reads the role from `task.metadata.agentRole` only when `task.division` is `aegis`. GENESIS role titles do not run on AEGIS tasks, and AEGIS role titles do not run on GENESIS tasks; such tasks keep the CORE executor (or the generic LLM executor when the gateway is enabled).
- Titles normalize case, spaces and hyphens: `Risk Assessment Agent` and `risk-assessment-agent` map to `risk_assessment_agent`; `Compliance Agent` and `compliance-agent` map to `compliance_agent`. Aliases `risk_assessment`, `risk`, `compliance_mapping` and `compliance` also map to these roles.
- `buildAgentTask` copies `agentRole` and `agentSlug` from the dispatched agent record into task metadata, for both divisions.
- At AEG-08 the roster has twelve of the 15 AEGIS roles. AEG-09 adds Security Director, Evidence Verification Agent and Security Reporting Agent (fifteen roles total); see `docs/architecture/aegis-director-verification-reporting-agents.md`. Orchestration and aggregate reporting remain AEG-10.

## Roster install

`POST /api/workspaces/:workspaceId/aegis/roster/install` registers the twelve AEGIS role agents.

- Permission: Bearer token, `agents.manage` and `investigations.manage`, and AEGIS division management. In practice this is owner or admin, matching the GENESIS roster install. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all twelve roles) or `{ "roles": ["risk_assessment_agent"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created in division `aegis` with version `1.0.0`, contract `1.0`, its capability, model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`, and `draft` lifecycle state.
- Install is idempotent by slug. A first install returns `201`; a repeat or subset install returns `200` with `created: []` and the existing slugs. Existing agents are not changed. Workspaces that already installed earlier AEGIS roles get the two new roles created on the next empty-body install.
- Activate agents through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Response: `{ "roster": { "roles": [...], "created": [...], "existing": [...], "agents": [{ id, workspaceId, slug, name, division, role, lifecycleState, version, capabilities, createdAt }] } }`.
- Audit: action `aegis.roster_install`, division `aegis`, `resource_type = "roster"`, `resource_id = workspaceId`; metadata holds `roles`, `created` slugs and `existing` slugs only. Denials write a denied row with a reason.
- No migration: the roster uses the existing `agents` and `agent_versions` tables and `audit_events`.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only allowlisted task inputs. It never calls a model or network service, and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

`aegis_task_context` reads only these named inputs (first non-empty value wins) for the AEG-08 roles:

| Input group | Inputs | Used for |
|---|---|---|
| Investigation metadata | `investigation.name`, `investigation.objective`, `investigation.incident_type`, `investigation.scope`, `investigation.constraints`, `investigation.assumptions`, `investigation.open_questions`, `workflow_objective` | Case context and scope text |
| Risk Assessment | `risk.risks`, `risk.entries`, `investigation.risks`; `risk.findings`, `risk.notes`, `investigation.risk_findings`; `risk.sources`, `investigation.risk_sources`; `risk.source`, `investigation.risk_source`; `risk.scope`, `risk.assessment_scope` | Risk entries, notes, sources and scope |
| Compliance | `compliance.controls`, `compliance.requirements`, `investigation.compliance_controls`; `compliance.findings`, `compliance.notes`, `investigation.compliance_findings`; `compliance.sources`, `investigation.compliance_sources`; `compliance.source`, `investigation.compliance_source`; `compliance.scope`, `compliance.mapping_scope` | Control entries, notes, sources and scope |
| Shared | `investigation.assumptions`, `investigation.constraints`, `investigation.open_questions`, `workflow_objective` | Bounded assumptions, constraints and questions |

- `evidence.*` inputs and unknown inputs are ignored. No role accepts an evidence content input. The workflow task builder still adds no evidence content.
- Risk entries use an explicit input priority prefix (`critical:`, `high:`, `medium:`, `low:`, `unrated:`) or `unrated`. Likelihood and impact are always `unknown` because the baseline does not estimate them. Confidence is always `unconfirmed`.
- Compliance controls use an explicit input status prefix (`met:`, `partial:`, `not_met:`, `unknown:`) or `unknown`. Confidence is always `unconfirmed`.
- Notes use an explicit basis prefix (`observed:`, `inferred:`, `hypothesis:`) or `hypothesis`. Findings and confidence are always `unconfirmed`.
- Each role states in `limitations` that no quantitative risk scoring, likelihood/impact estimation or risk ranking (Risk Assessment) or no control framework assessment, evidence mapping, evidence content parsing or compliance audit (Compliance) was performed, and that entries and sources were not verified.
- Missing inputs add `unresolvedQuestions`; existing open questions are kept up to 20 items.

Example task inputs:

```json
[
  { "name": "risk.scope", "description": "Suspicious login risk review" },
  { "name": "risk.risks", "description": "high: Account takeover may continue\nplain risk note" },
  { "name": "risk.source", "description": "RISK-2026-12-01" },
  { "name": "compliance.controls", "description": "met: Access review is documented\nplain control note" },
  { "name": "compliance.source", "description": "CTRL-2026-12-01" }
]
```

### LLM path (gateway enabled)

- The role prompt keeps the same role instructions and lists only the allowlisted context under an "untrusted content" warning. It never contains `evidence.*` inputs.
- The runtime sets `contractVersion`, `role` and `mode` and validates the full JSON against the role schema. Invalid output returns `invalid_role_output` without echoing model text. Gateway errors keep safe codes.
- Roster agents use `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, so the gateway denies every provider until an owner or admin changes the policy. No risk scoring model, control framework service or external provider is added.

### Output contracts

- `risk-assessment-report`: `contractVersion`, `role` (`risk_assessment_agent`), `mode` (`deterministic` or `llm`), `summary`, `assessmentScope` (1–160), `risks` (max 20; `risk` 1–300, `likelihood` high/medium/low/unknown, `impact` high/medium/low/unknown, `priority` critical/high/medium/low/unrated, `confidence` high/medium/low/unconfirmed, `source` 1–200), `findings` (max 20; `observation` 1–600, `classification` observed/inferred/hypothesis, `confidence`, `recommendation`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. Unknown fields are rejected at every object level.
- `compliance-report`: `contractVersion`, `role` (`compliance_agent`), `mode`, `summary`, `mappingScope` (1–160), `controls` (max 20; `control` 1–300, `status` met/partial/not_met/unknown, `confidence` high/medium/low/unconfirmed, `source` 1–200), `findings`, `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. Unknown fields are rejected at every object level.

## Gap to PDF requirements

- No risk likelihood/impact scoring, ranking model or quantitative assessment exists. Risk output is a review list from supplied notes.
- No evidence content is opened, parsed, mapped, hashed or linked to controls. Compliance output maps supplied control notes only.
- No control framework catalog, compliance audit, attestation or report generation exists.
- Active actions still need explicit human authorization and are not performed.
- AEG-08 adds no migration. The main local database remains at migration 0012 with migration 0013 pending.

## Files

- `packages/contracts/schemas/v1/risk-assessment-report.schema.json`, `compliance-report.schema.json`; JS in `packages/contracts/src/index.js`; Python in `services/ai-runtime/app/contracts.py`.
- `services/ai-runtime/app/agents/risk_assessment_agent.py`, `compliance_agent.py`; wiring in `roles.py`, `inputs.py`, `executor.py`.
- `apps/api/src/aegis/roster.js`, `operations-roster.js`.
- Tests: `packages/contracts/test/contracts.test.js`, `planning-release.test.js`, `apps/api/test/aegis-roster.test.js`, `aegis-roster-routes.test.js`, `services/ai-runtime/tests/test_contracts.py`, `test_aegis_roles.py`, `tests/integration/aegis-agents.integration.test.js`.
- Verify: `infrastructure/scripts/verify-aegis-agents.sh` (AEG-03 to AEG-08).
- ADR: `docs/decisions/0028-aegis-risk-assessment-compliance-agents.md`.
