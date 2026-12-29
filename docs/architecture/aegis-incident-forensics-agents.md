# SYNTRA — AEGIS Role Agents: Incident Investigation and Digital Forensics (AEG-06)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-06 |
| Source of truth | `SYNTRA_01` FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 4–6; `SYNTRA_04` §8–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026 |
| Code | `services/ai-runtime/app/agents/incident_investigator.py`, `digital_forensics_agent.py`, `roles.py`, `inputs.py`, `executor.py`; `apps/api/src/aegis/roster.js`, `operations-roster.js`; contracts in `packages/contracts/schemas/v1/` |

## Scope confirmed from the plan and PDFs

The project plan names AEG-06 "Incident Investigation and Digital Forensics Agents", after AEG-05. The PDFs define the roles:

- PDF 02 §4: the Incident Investigator "Coordinates incident hypotheses and findings." The Digital Forensics Agent "Analyzes evidence in controlled environments." The full AEGIS roster has 15 roles and is delivered over AEG-03 to AEG-09.
- PDF 03 §5 steps 4–6: upload evidence and preserve provenance, hash and metadata; approve controlled analysis; review findings with sources, facts and hypotheses; then report risk and remediation.
- PDF 01 §8 and §14: require defined authorization and scope before analysis; preserve provenance and integrity metadata; distinguish observed facts, hypotheses and recommendations; include confidence and limitations; require explicit human authorization for active testing, containment, remediation or consequential actions.
- PDF 04 §8–§9: AEGIS file and malware triage use dedicated isolated analysis environments; uploads are untrusted; preserve originals and analyze copies where appropriate; do not permit silent active scanning, containment or remediation; isolate AEGIS workers and tools and restrict network access; do not send real AEGIS evidence to the experimental model provider.

AEG-06 delivers the next two AEGIS role agents, their two output contracts, deterministic baselines, schema-checked LLM paths through the gateway, division-aware routing and the expanded AEGIS roster install. It does not parse evidence content, reconstruct timelines, acquire forensic images, run sandbox tools, perform active scanning/containment/remediation, or orchestrate an investigation. Those remain later AEGIS subparts.

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `incident_investigator` | `Incident Investigator` | `incident-investigator` | `incident.investigation` | `incident-investigation-report` | `incident_investigation_report` |
| `digital_forensics_agent` | `Digital Forensics Agent` | `digital-forensics-agent` | `digital.forensics` | `digital-forensics-report` | `digital_forensics_report` |

- The runtime reads the role from `task.metadata.agentRole` only when `task.division` is `aegis`. GENESIS role titles do not run on AEGIS tasks, and AEGIS role titles do not run on GENESIS tasks; such tasks keep the CORE executor (or the generic LLM executor when the gateway is enabled).
- Titles normalize case, spaces and hyphens: `Incident Investigator` and `incident-investigator` map to `incident_investigator`; `Digital Forensics Agent` and `digital-forensics-agent` map to `digital_forensics_agent`. Aliases `incident_investigation`, `digital_forensics` and `forensics` also map to these roles.
- `buildAgentTask` copies `agentRole` and `agentSlug` from the dispatched agent record into task metadata, for both divisions.
- At AEG-06 the roster has eight of the 15 AEGIS roles. AEG-07 adds Identity Security Agent and Malware Analysis Agent (ten roles total); see `docs/architecture/aegis-identity-malware-agents.md`. AEG-08 adds Risk Assessment Agent and Compliance Agent (twelve roles total); see `docs/architecture/aegis-risk-compliance-agents.md`. AEG-09 adds Security Director, Evidence Verification Agent and Security Reporting Agent (fifteen roles total); see `docs/architecture/aegis-director-verification-reporting-agents.md`. Orchestration and aggregate reporting remain AEG-10.

## Roster install

`POST /api/workspaces/:workspaceId/aegis/roster/install` registers the eight AEGIS role agents.

- Permission: Bearer token, `agents.manage` and `investigations.manage`, and AEGIS division management. In practice this is owner or admin, matching the GENESIS roster install. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all eight roles) or `{ "roles": ["incident_investigator"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created in division `aegis` with version `1.0.0`, contract `1.0`, its capability, model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`, and `draft` lifecycle state.
- Install is idempotent by slug. A first install returns `201`; a repeat or subset install returns `200` with `created: []` and the existing slugs. Existing agents are not changed. Workspaces that already installed earlier AEGIS roles get the two new roles created on the next empty-body install.
- Activate agents through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Response: `{ "roster": { "roles": [...], "created": [...], "existing": [...], "agents": [{ id, workspaceId, slug, name, division, role, lifecycleState, version, capabilities, createdAt }] } }`.
- Audit: action `aegis.roster_install`, division `aegis`, `resource_type = "roster"`, `resource_id = workspaceId`; metadata holds `roles`, `created` slugs and `existing` slugs only. Denials write a denied row with a reason.
- No migration: the roster uses the existing `agents` and `agent_versions` tables and `audit_events`.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only allowlisted task inputs. It never calls a model or network service, and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

`aegis_task_context` reads only these named inputs (first non-empty value wins) for the AEG-06 roles:

| Input group | Inputs | Used for |
|---|---|---|
| Investigation metadata | `investigation.name`, `investigation.objective`, `investigation.incident_type`, `investigation.scope`, `investigation.constraints`, `investigation.assumptions`, `investigation.open_questions`, `workflow_objective` | Case context and scope text |
| Incident Investigation | `incident.hypotheses` (or `incident.notes`, `investigation.hypotheses`), `incident.findings` (or `incident.observations`, `investigation.incident_findings`), `incident.sources`, `incident.source`, `incident.scope` / `incident.investigation_scope` | Candidate hypotheses, notes to classify, sources and scope |
| Digital Forensics | `forensics.artifacts` (or `forensics.items`, `investigation.forensics_artifacts`), `forensics.notes` (or `forensics.findings`, `investigation.forensics_findings`), `forensics.sources`, `forensics.source`, `forensics.scope` / `forensics.forensics_scope` | Artifact notes with type hints, notes to classify, sources and scope |

**Evidence content rule:** inputs named `evidence.*` and unknown input names are ignored. Raw evidence bytes never enter an AEGIS role baseline or prompt through this path. Callers must also avoid placing real evidence text in other task inputs.

Incident Investigator baseline:

- Hypothesis lines from `incident.hypotheses` are kept as supplied. Every hypothesis gets confidence `unconfirmed`. Source text comes from `incident.source`, else `Task input (not verified)`.
- Each finding note accepts an optional `observed:`, `inferred:` or `hypothesis:` prefix; a plain note is a `hypothesis`. Each finding gets confidence `unconfirmed` and a fixed recommendation to validate it with authorized case data and the investigation scope.
- Limitations always state that no incident coordination, timeline reconstruction, evidence correlation or evidence parsing was performed and that hypotheses, findings, sources and confidence were not verified. Missing hypotheses/findings or sources add questions.

Digital Forensics Agent baseline:

- Artifact lines accept an optional `type: artifact` prefix (`file`, `memory`, `disk`, `log`, `network`, `other`); a plain line gets type `other`. The baseline does not guess artifact type from text.
- Every artifact and finding gets confidence `unconfirmed`. Source text comes from `forensics.source`, else `Task input (not verified)`.
- Each note accepts an optional `observed:`, `inferred:` or `hypothesis:` prefix; a plain note is a `hypothesis`. Each finding gets a fixed recommendation to verify it against preserved originals or authorized copies in a controlled environment.
- Limitations always state that no forensic acquisition, evidence content parsing, sandbox execution or controlled-environment analysis was performed and that artifacts, types, sources and confidence were not verified. Missing artifacts/findings or sources add questions. Real evidence must be preserved and analyzed as copies in an isolated environment in later work; active actions need explicit human authorization and are not performed here.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON shape and the contract limits, and separates untrusted investigation data from the instructions. It uses only `aegis_context_lines` (allowlisted metadata, no `evidence.*` inputs).
- Task class comes from the task model policy when present, else `analysis`; the roster default `allowedProviders: []` denies every provider until an owner or admin changes the agent version policy. The gateway handles provider allowlist, redaction, ceilings and retries.
- The model answer must be a JSON object (markdown fences are tolerated). The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against the role schema.
- Non-JSON text or a schema mismatch returns a `FAILED` result with `error.code = "invalid_role_output"`. The model text is never copied into the result or error. Gateway errors keep their safe code (for example `provider_timeout`) and include the `llm` usage block.
- Do not enable a real provider with real AEGIS investigation data. This baseline defines no forensic tool, sandbox or external provider.

### Result shape

- `outputs`: one item, `{ name: "incident_investigation_report" | "digital_forensics_report", kind: "json", summary }`; the summary is at most 2000 characters. Top-level summary is at most 4000 characters.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.

## Contracts

Two role schemas are added in `packages/contracts/schemas/v1/` and exposed in JS (`SCHEMAS`, `validateIncidentInvestigationReport`, `validateDigitalForensicsReport`) and Python (`SCHEMA_FILES`, `validate_incident_investigation_report`, `validate_digital_forensics_report`). All objects reject unknown fields.

| Schema | Key fields |
|---|---|
| `incident-investigation-report` | `role: "incident_investigator"`, `mode`, `summary`, `investigationScope` (1–160), `hypotheses[{ hypothesis, confidence (high/medium/low/unconfirmed), source }]` max 20, `findings[{ observation, classification (observed/inferred/hypothesis), confidence (high/medium/low/unconfirmed), recommendation }]` max 20, `sources`, `limitations`, `assumptions`, `unresolvedQuestions` (each max 20 strings 1–300) |
| `digital-forensics-report` | `role: "digital_forensics_agent"`, `mode`, `summary`, `forensicsScope` (1–160), `artifacts[{ artifact, type (file/memory/disk/log/network/other), confidence (high/medium/low/unconfirmed), source }]` max 20, `findings[{ observation, classification (observed/inferred/hypothesis), confidence (high/medium/low/unconfirmed), recommendation }]` max 20, `sources`, `limitations`, `assumptions`, `unresolvedQuestions` (each max 20 strings 1–300) |

## Safety and limits

- No evidence content is opened, read, parsed or analyzed. No forensic acquisition, sandbox execution, tool call, active scanning, containment or remediation exists. Network tool permission is denied and no network library is imported.
- Evidence content is never loaded, parsed or included in prompts or baselines; only allowlisted case context and supplied analysis inputs are read.
- All role output is advisory and needs human review. The baselines do not judge whether a hypothesis, artifact or finding is real, do not verify sources and do not assign confirmed confidence or artifact type beyond explicit input hints.
- Tool execution, evidence parsing, sandbox isolation, task dispatch gating and investigation orchestration are still missing. The AEG-02 workflow gate still applies to investigation-linked AEGIS workflows before plan, start and approved plan decisions.
- No migration in AEG-06.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run test:integration:aegis-agents
npm run verify:aegis-agents
```

Related: `docs/architecture/aegis-agents.md`, `docs/architecture/aegis-monitoring-log-agents.md`, `docs/architecture/aegis-detection-vulnerability-agents.md`, `docs/architecture/aegis-investigations.md`, `docs/architecture/aegis-scope-evidence.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/agent-runtime.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026.
