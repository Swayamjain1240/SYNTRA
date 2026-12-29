# SYNTRA — AEGIS Role Agents: Security Director, Evidence Verification and Security Reporting (AEG-09)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-09 |
| Source of truth | `SYNTRA_01` FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 4–6; `SYNTRA_04` §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027, ADR 0028, ADR 0029 |
| Code | `services/ai-runtime/app/agents/security_director.py`, `evidence_verification_agent.py`, `security_reporting_agent.py`, `roles.py`, `inputs.py`, `executor.py`; `apps/api/src/aegis/roster.js`, `operations-roster.js`; contracts in `packages/contracts/schemas/v1/` |

## Scope confirmed from the plan and PDFs

The project plan has AEG-09 as the final AEGIS role-agent step. The PDFs define the roles:

- PDF 02 §4: the Security Director "Coordinates investigation strategy and escalation." The Evidence Verification Agent "Checks provenance, consistency and support." The Security Reporting Agent "Produces findings and remediation reports." The full AEGIS roster has 15 roles and is delivered over AEG-03 to AEG-09.
- PDF 03 §5 steps 4–6: upload evidence and preserve provenance, hash and metadata; approve controlled analysis; review findings with sources, facts and hypotheses; then report risk and remediation.
- PDF 01 §8 and §14: require defined authorization and scope before analysis; preserve provenance and integrity metadata; distinguish observed facts, hypotheses and recommendations; include confidence and limitations; require explicit human authorization for active testing, containment, remediation or consequential actions.
- PDF 04 §8–§9: AEGIS file and malware triage use dedicated isolated analysis environments; uploads are untrusted; preserve originals and analyze copies where appropriate; do not permit silent active scanning, containment or remediation; isolate AEGIS workers and tools and restrict network access; do not send real AEGIS evidence to the experimental model provider.

AEG-09 delivers the final three AEGIS role agents, their three output contracts, deterministic baselines, schema-checked LLM paths through the gateway, division-aware routing and the complete fifteen-role AEGIS roster install. It does not assign tasks, route escalations, orchestrate an investigation, parse or verify evidence content, recompute hashes, publish or distribute reports, perform active actions or call an external provider. Those remain later AEGIS subparts.

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `security_director` | `Security Director` | `security-director` | `security.director` | `security-director-brief` | `security_director_brief` |
| `evidence_verification_agent` | `Evidence Verification Agent` | `evidence-verification-agent` | `evidence.verification` | `evidence-verification-report` | `evidence_verification_report` |
| `security_reporting_agent` | `Security Reporting Agent` | `security-reporting-agent` | `security.reporting` | `security-report` | `security_report` |

- The runtime reads the role from `task.metadata.agentRole` only when `task.division` is `aegis`. GENESIS role titles do not run on AEGIS tasks, and AEGIS role titles do not run on GENESIS tasks; such tasks keep the CORE executor (or the generic LLM executor when the gateway is enabled).
- Titles normalize case, spaces and hyphens: `Security Director` and `security-director` map to `security_director`; `Evidence Verification Agent` and `evidence-verification-agent` map to `evidence_verification_agent`; `Security Reporting Agent` and `security-reporting-agent` map to `security_reporting_agent`. Aliases `director`, `evidence_verification`, `verification`, `security_reporting` and `reporting` also map to these roles.
- `buildAgentTask` copies `agentRole` and `agentSlug` from the dispatched agent record into task metadata, for both divisions.
- The roster now has all 15 AEGIS roles from PDF 02 §4. Investigation orchestration and aggregate reporting remain AEG-10 work.

## Roster install

`POST /api/workspaces/:workspaceId/aegis/roster/install` registers the fifteen AEGIS role agents.

- Permission: Bearer token, `agents.manage` and `investigations.manage`, and AEGIS division management. In practice this is owner or admin, matching the GENESIS roster install. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all fifteen roles) or `{ "roles": ["security_director"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created in division `aegis` with version `1.0.0`, contract `1.0`, its capability, model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`, and `draft` lifecycle state.
- Install is idempotent by slug. A first install returns `201`; a repeat or subset install returns `200` with `created: []` and the existing slugs. Existing agents are not changed. Workspaces that already installed earlier AEGIS roles get the three new roles created on the next empty-body install.
- Activate agents through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Response: `{ "roster": { "roles": [...], "created": [...], "existing": [...], "agents": [{ id, workspaceId, slug, name, division, role, lifecycleState, version, capabilities, createdAt }] } }`.
- Audit: action `aegis.roster_install`, division `aegis`, `resource_type = "roster"`, `resource_id = workspaceId`; metadata holds `roles`, `created` slugs and `existing` slugs only. Denials write a denied row with a reason.
- No migration: the roster uses the existing `agents` and `agent_versions` tables and `audit_events`.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only allowlisted task inputs. It never calls a model or network service, and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

`aegis_task_context` reads only these named inputs (first non-empty value wins) for the AEG-09 roles:

| Input group | Inputs | Used for |
|---|---|---|
| Investigation metadata | `investigation.name`, `investigation.objective`, `investigation.incident_type`, `investigation.scope`, `investigation.constraints`, `investigation.assumptions`, `investigation.open_questions`, `workflow_objective` | Case context and scope text |
| Security Director | `director.directives`, `director.priorities`, `security_director.directives`, `investigation.strategy`; `director.escalations`, `security_director.escalations`, `investigation.escalations`; `director.findings`, `director.notes`, `investigation.director_findings`; `director.sources`, `investigation.director_sources`; `director.source`, `investigation.director_source`; `director.scope`, `security_director.strategy_scope` | Directives, escalations, notes, sources and scope |
| Evidence Verification | `verification.items`, `verification.checks`, `evidence_verification.items`, `investigation.verification_items`; `verification.findings`, `verification.notes`, `investigation.verification_findings`; `verification.sources`, `investigation.verification_sources`; `verification.source`, `investigation.verification_source`; `verification.scope`, `verification.verification_scope` | Check items, notes, sources and scope |
| Security Reporting | `reporting.findings`, `report.findings`, `investigation.report_findings`; `reporting.remediations`, `report.remediations`, `investigation.remediations`; `reporting.sources`, `investigation.report_sources`; `reporting.source`, `investigation.report_source`; `reporting.scope`, `reporting.report_scope` | Findings, remediations, sources and scope |
| Shared | `investigation.assumptions`, `investigation.constraints`, `investigation.open_questions`, `workflow_objective` | Bounded assumptions, constraints and questions |

- `evidence.*` inputs and unknown inputs are ignored. No role accepts an evidence content input. The workflow task builder still adds no evidence content.
- Directives and escalations use an explicit input priority/severity prefix (`critical:`, `high:`, `medium:`, `low:`, `unrated:`) or `unrated`. Confidence is always `unconfirmed`.
- Verification items use an explicit input aspect prefix (`provenance:`, `consistency:`, `support:`) or `unknown`. Status is always `unknown` because the baseline does not verify. Confidence is always `unconfirmed`.
- Reporting findings and notes use an explicit basis prefix (`observed:`, `inferred:`, `hypothesis:`) or `hypothesis`. Remediations use an explicit priority prefix (`critical:`, `high:`, `medium:`, `low:`, `unrated:`) or `unrated`. Confidence is always `unconfirmed`.
- Each role states in `limitations` that no investigation strategy execution, task assignment, escalation routing or orchestration (Security Director), no provenance check, consistency check, support verification or evidence content parsing (Evidence Verification) or no findings aggregation, remediation planning, report publishing or distribution (Security Reporting) was performed, and that entries and sources were not verified.
- Missing inputs add `unresolvedQuestions`; existing open questions are kept up to 20 items.

Example task inputs:

```json
[
  { "name": "director.scope", "description": "Suspicious login strategy review" },
  { "name": "director.directives", "description": "high: Focus on identity events first\nplain strategy note" },
  { "name": "director.escalations", "description": "critical: Escalate before any account deactivation" },
  { "name": "verification.items", "description": "provenance: auth.log was copied from the scoped host\nplain item" },
  { "name": "reporting.findings", "description": "observed: Repeated login failures from one client\nPlain finding" },
  { "name": "reporting.remediations", "description": "high: Review account lockout policy" }
]
```

### LLM path (gateway enabled)

- The role prompt keeps the same role instructions and lists only the allowlisted context under an "untrusted content" warning. It never contains `evidence.*` inputs.
- The runtime sets `contractVersion`, `role` and `mode` and validates the full JSON against the role schema. Invalid output returns `invalid_role_output` without echoing model text. Gateway errors keep safe codes.
- Roster agents use `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, so the gateway denies every provider until an owner or admin changes the policy. No orchestration service, report publisher or external provider is added.

### Output contracts

- `security-director-brief`: `contractVersion`, `role` (`security_director`), `mode` (`deterministic` or `llm`), `summary`, `strategyScope` (1–160), `directives` (max 20; `directive` 1–300, `priority` critical/high/medium/low/unrated, `confidence` high/medium/low/unconfirmed, `source` 1–200), `escalations` (max 20; `escalation` 1–300, `severity` critical/high/medium/low/unrated, `confidence`, `source`), `findings` (max 20; `observation` 1–600, `classification` observed/inferred/hypothesis, `confidence`, `recommendation`), `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. Unknown fields are rejected at every object level.
- `evidence-verification-report`: `contractVersion`, `role` (`evidence_verification_agent`), `mode`, `summary`, `verificationScope` (1–160), `checks` (max 20; `item` 1–300, `aspect` provenance/consistency/support/unknown, `status` supported/partial/unsupported/unknown, `confidence` high/medium/low/unconfirmed, `source` 1–200), `findings`, `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. Unknown fields are rejected at every object level.
- `security-report`: `contractVersion`, `role` (`security_reporting_agent`), `mode`, `summary`, `reportScope` (1–160), `findings`, `remediations` (max 20; `remediation` 1–300, `priority` critical/high/medium/low/unrated, `confidence` high/medium/low/unconfirmed, `source` 1–200), `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. Unknown fields are rejected at every object level.

## Gap to PDF requirements

- No investigation orchestration, task assignment, escalation routing or workflow dispatch exists. The Security Director output is an advisory list from supplied notes.
- No evidence content is opened, parsed, hashed, re-checked or linked. Evidence Verification output checks supplied notes only and marks status `unknown`.
- No aggregate role-output collection, report generation, publishing, distribution or remediation tracking exists. Security Reporting output assembles supplied notes only.
- Active actions still need explicit human authorization and are not performed.
- AEG-09 adds no migration. The main local database remains at migration 0012 with migration 0013 pending.

## Files

- `packages/contracts/schemas/v1/security-director-brief.schema.json`, `evidence-verification-report.schema.json`, `security-report.schema.json`; JS in `packages/contracts/src/index.js`; Python in `services/ai-runtime/app/contracts.py`.
- `services/ai-runtime/app/agents/security_director.py`, `evidence_verification_agent.py`, `security_reporting_agent.py`; wiring in `roles.py`, `inputs.py`, `executor.py`.
- `apps/api/src/aegis/roster.js`, `operations-roster.js`.
- Tests: `packages/contracts/test/contracts.test.js`, `planning-release.test.js`, `apps/api/test/aegis-roster.test.js`, `aegis-roster-routes.test.js`, `services/ai-runtime/tests/test_contracts.py`, `test_aegis_roles.py`, `tests/integration/aegis-agents.integration.test.js`.
- Verify: `infrastructure/scripts/verify-aegis-agents.sh` (AEG-03 to AEG-09).
- ADR: `docs/decisions/0029-aegis-security-director-evidence-verification-security-reporting.md`.
