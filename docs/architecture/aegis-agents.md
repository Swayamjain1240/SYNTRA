# SYNTRA — AEGIS Role Agents: Threat Intelligence and OSINT (AEG-03)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-03 |
| Source of truth | `SYNTRA_01` FR-05, FR-08, FR-09 (policy part), FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 step 5; `SYNTRA_04` §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023 |
| Code | `services/ai-runtime/app/agents/threat_intelligence_agent.py`, `osint_agent.py`, `roles.py`, `inputs.py`, `executor.py`; `apps/api/src/aegis/roster.js`, `operations-roster.js`; contracts in `packages/contracts/schemas/v1/` |

## Scope confirmed from the plan and PDFs

The project plan has AEG-03 as the first AEGIS role-agent subpart, starting with the Threat Intelligence Agent and OSINT Agent. The PDFs define them:

- PDF 02 §4: the Threat Intelligence Agent "Enriches findings with threat intelligence." The OSINT Agent "Collects and assesses permitted public-source information." The full AEGIS roster has 15 roles and is delivered over AEG-03 to AEG-09.
- PDF 03 §5 step 5: after approval, AEGIS parses, correlates and enriches evidence in controlled environments.
- PDF 01 §8 and §14: correlate findings with configured threat-intelligence sources where available; distinguish observed facts, hypotheses and recommendations; include confidence and limitations; require defined authorization and scope before analysis.
- PDF 04 §7–§9: optional reputation and vulnerability providers need separate review; uploaded evidence is untrusted; do not send real AEGIS evidence to the experimental model provider; isolate AEGIS workers and tools.

AEG-03 delivers the first two AEGIS role agents, their two output contracts, deterministic baselines, schema-checked LLM paths through the gateway, division-aware runtime routing and an idempotent AEGIS roster install. It does not collect data from the internet, query a threat-intelligence provider, parse evidence, execute tools, run a sandbox or orchestrate an investigation. Those remain later AEGIS subparts.

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `threat_intelligence_agent` | `Threat Intelligence Agent` | `threat-intelligence-agent` | `threat.intelligence` | `threat-intel-brief` | `threat_intel_brief` |
| `osint_agent` | `OSINT Agent` | `osint-agent` | `osint.assessment` | `osint-assessment` | `osint_assessment` |

- The runtime reads the role from `task.metadata.agentRole` only when `task.division` is `aegis`. GENESIS role titles do not run on AEGIS tasks, and AEGIS role titles do not run on GENESIS tasks; such tasks keep the CORE executor (or the generic LLM executor when the gateway is enabled).
- Titles normalize case, spaces and hyphens: `Threat Intelligence Agent`, `threat-intelligence-agent` and `threat-intelligence` map to `threat_intelligence_agent`; `OSINT Agent`, `osint-agent` and `osint` map to `osint_agent`.
- `buildAgentTask` already copies `agentRole` and `agentSlug` from the dispatched agent record into task metadata, for both divisions.
- AEG-04 adds the Network Monitoring Agent and Log Analysis Agent to the roster; see `docs/architecture/aegis-monitoring-log-agents.md`.
- AEG-05 adds the Anomaly Detection Agent and Vulnerability Analysis Agent to the roster; see `docs/architecture/aegis-detection-vulnerability-agents.md`.
- AEG-06 adds the Incident Investigator and Digital Forensics Agent to the roster; see `docs/architecture/aegis-incident-forensics-agents.md`.
- AEG-07 adds the Identity Security Agent and Malware Analysis Agent to the roster; see `docs/architecture/aegis-identity-malware-agents.md`.
- AEG-08 adds the Risk Assessment Agent and Compliance Agent to the roster; see `docs/architecture/aegis-risk-compliance-agents.md`.
- AEG-09 adds the Security Director, Evidence Verification Agent and Security Reporting Agent to the roster (fifteen roles total); see `docs/architecture/aegis-director-verification-reporting-agents.md`. AEG-10 adds investigation orchestration, dispatch-time validation, bounded task metadata, Command Center linking and aggregate reporting; see `docs/architecture/aegis-orchestration-integration.md`.

## Roster install

`POST /api/workspaces/:workspaceId/aegis/roster/install` registers the AEGIS role agents. At AEG-03 it registered two roles; AEG-04 extends the same route to four roles (see `docs/architecture/aegis-monitoring-log-agents.md`).

- Permission: Bearer token, `agents.manage` and `investigations.manage`, and AEGIS division management. In practice this is owner or admin, matching the GENESIS roster install. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all four roles at AEG-04) or `{ "roles": ["threat_intelligence_agent"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created in division `aegis` with version `1.0.0`, contract `1.0`, its capability, model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`, and `draft` lifecycle state.
- Install is idempotent by slug. A first install returns `201`; a repeat or subset install returns `200` with `created: []` and the existing slugs. Existing agents are not changed.
- Activate agents through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Response: `{ "roster": { "roles": [...], "created": [...], "existing": [...], "agents": [{ id, workspaceId, slug, name, division, role, lifecycleState, version, capabilities, createdAt }] } }`.
- Audit: action `aegis.roster_install`, division `aegis`, `resource_type = "roster"`, `resource_id = workspaceId`; metadata holds `roles`, `created` slugs and `existing` slugs only. Denials write a denied row with a reason.
- No migration: the roster uses the existing `agents` and `agent_versions` tables and `audit_events`.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only allowlisted task inputs. It never calls a model or network service, and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

`aegis_task_context` reads only these named inputs (first non-empty value wins):

| Input group | Inputs | Used for |
|---|---|---|
| Investigation metadata | `investigation.name`, `investigation.objective`, `investigation.incident_type`, `investigation.scope`, `investigation.constraints`, `investigation.assumptions`, `investigation.open_questions`, `workflow_objective` | Case context and scope text |
| Threat intelligence | `threat_intel.indicators` (or `intel.indicators`), `threat_intel.findings`, `threat_intel.sources`, `threat_intel.source`, `threat_intel.techniques`, `threat_intel.scope` / `enrichment_scope` | Indicators, findings to enrich, candidate sources and technique candidates |
| OSINT | `osint.sources`, `osint.claims` (or `osint.findings`), `osint.source`, `osint.scope` / `collection_scope` | Candidate public sources, claims to assess and source references |

**Evidence content rule:** inputs named `evidence.*` and unknown input names are ignored. Raw evidence bytes never enter an AEGIS role baseline or prompt through this path. Callers must also avoid placing real evidence text in other task inputs.

Threat Intelligence baseline:

- Indicators are parsed from input lines, with an optional `type: value` prefix (`ip`, `domain`, `url`, `hash`, `email`, `technique`, `other`); a plain value gets a simple type hint, else `other`.
- Every indicator and enrichment uses confidence `unconfirmed`. Source text comes from `threat_intel.source`, else `Task input (not verified)`.
- Each finding becomes an enrichment with a fixed assessment that says it comes from supplied context only, and a recommendation to validate it against an approved source.
- Limitations always state that no external provider was queried and that reputation, attribution and confidence are not verified. Missing indicators, findings or sources add questions.

OSINT baseline:

- Each candidate source becomes a source item with a type hint from keywords (`social_media`, `news`, `code_repository`, `certificate`, `dns`, `registry`, else `public_web`) and reliability `unknown`; the purpose says to check permission, terms and access first.
- Each claim accepts an optional `observed:`, `inferred:` or `hypothesis:` prefix; a plain claim is a `hypothesis`. Confidence is `unconfirmed`, source comes from `osint.source`, else `Task input (not verified)`.
- Limitations always state that no public-source collection was performed and that permission, terms and reliability were not verified. Missing sources or claims add questions.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON shape and the contract limits, and separates untrusted investigation data from the instructions. It uses only `aegis_context_lines` (allowlisted metadata, no `evidence.*` inputs).
- Task class comes from the task model policy when present, else `analysis`; the roster default `allowedProviders: []` denies every provider until an owner or admin changes the agent version policy. The gateway handles provider allowlist, redaction, ceilings and retries.
- The model answer must be a JSON object (markdown fences are tolerated). The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against the role schema.
- Non-JSON text or a schema mismatch returns a `FAILED` result with `error.code = "invalid_role_output"`. The model text is never copied into the result or error. Gateway errors keep their safe code (for example `provider_timeout`) and include the `llm` usage block.
- Do not enable a real provider with real AEGIS investigation data. This baseline defines no external threat-intelligence or OSINT provider integration.

### Result shape

- `outputs`: one item, `{ name: "threat_intel_brief" | "osint_assessment", kind: "json", summary }`; the summary is at most 2000 characters. Top-level summary is at most 4000 characters.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.

## Contracts

Two role schemas are added in `packages/contracts/schemas/v1/` and exposed in JS (`SCHEMAS`, `validateThreatIntelBrief`, `validateOsintAssessment`) and Python (`SCHEMA_FILES`, `validate_threat_intel_brief`, `validate_osint_assessment`). All objects reject unknown fields.

| Schema | Key fields |
|---|---|
| `threat-intel-brief` | `role: "threat_intelligence_agent"`, `mode`, `summary`, `enrichmentScope` (1–160), `indicators[{ value, type (ip/domain/url/hash/email/technique/other), confidence (high/medium/low/unconfirmed), source }]` max 20, `enrichments[{ finding, assessment, confidence, recommendation }]` max 20, `sources`, `limitations`, `assumptions`, `unresolvedQuestions` (each max 20 strings 1–300) |
| `osint-assessment` | `role: "osint_agent"`, `mode`, `summary`, `collectionScope` (1–160), `sources[{ name, type (public_web/registry/social_media/news/code_repository/certificate/dns/other), reliability (high/medium/low/unknown), purpose }]` max 20, `findings[{ claim, basis (observed/inferred/hypothesis), confidence (high/medium/low/unconfirmed), source, recommendation }]` max 20, `limitations`, `assumptions`, `unresolvedQuestions` (each max 20 strings 1–300) |

## Safety and limits

- No external threat-intelligence provider, OSINT collector, website, DNS lookup or reputation service is called. Network tool permission is denied and no network library is imported.
- Evidence content is never loaded, parsed or included in prompts or baselines; only allowlisted case context and supplied analysis inputs are read.
- All role output is advisory and needs human review. The baselines do not judge whether a finding is true, do not verify sources and do not assign confirmed confidence.
- Tool execution, sandbox isolation, task dispatch gating and investigation orchestration are still missing. The AEG-02 workflow gate still applies to investigation-linked AEGIS workflows before plan, start and approved plan decisions.
- No migration in AEG-03.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run test:integration:aegis-agents
npm run verify:aegis-agents
```

Related: `docs/architecture/aegis-investigations.md`, `docs/architecture/aegis-scope-evidence.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/agent-runtime.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0021, ADR 0022, ADR 0023.
