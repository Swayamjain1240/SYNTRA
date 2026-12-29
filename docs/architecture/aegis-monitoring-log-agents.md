# SYNTRA — AEGIS Role Agents: Network Monitoring and Log Analysis (AEG-04)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-04 |
| Source of truth | `SYNTRA_01` FR-05, FR-08, FR-09 (policy part), FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 step 5; `SYNTRA_04` §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024 |
| Code | `services/ai-runtime/app/agents/network_monitoring_agent.py`, `log_analysis_agent.py`, `roles.py`, `inputs.py`, `executor.py`; `apps/api/src/aegis/roster.js`, `operations-roster.js`; contracts in `packages/contracts/schemas/v1/` |

## Scope confirmed from the plan and PDFs

The project plan names AEG-04 "Network Monitoring and Log Analysis Agents", after AEG-03. The PDFs define the roles:

- PDF 02 §4: the Network Monitoring Agent "Analyzes authorized network telemetry." The Log Analysis Agent "Parses and correlates system/application logs." The full AEGIS roster has 15 roles and is delivered over AEG-03 to AEG-09.
- PDF 03 §5 step 5: after approval, AEGIS parses, correlates and enriches evidence in controlled environments. Network and log analysis are part of that step, but the controlled parsing environment is not built yet.
- PDF 01 §8 and §14: require defined authorization and scope before analysis; preserve provenance; distinguish observed facts, hypotheses and recommendations; include confidence and limitations; treat evidence as untrusted.
- PDF 04 §7–§9: uploaded evidence and tool outputs are untrusted; isolate AEGIS workers and tools; do not send real AEGIS evidence to the experimental model provider.

AEG-04 delivers the next two AEGIS role agents, their two output contracts, deterministic baselines, schema-checked LLM paths through the gateway, division-aware routing and the expanded AEGIS roster install. It does not capture live network traffic, open or parse log files, read raw evidence content, call tools, run a sandbox or orchestrate an investigation. Those remain later AEGIS subparts.

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `network_monitoring_agent` | `Network Monitoring Agent` | `network-monitoring-agent` | `network.monitoring` | `network-monitoring-report` | `network_monitoring_report` |
| `log_analysis_agent` | `Log Analysis Agent` | `log-analysis-agent` | `log.analysis` | `log-analysis-report` | `log_analysis_report` |

- The runtime reads the role from `task.metadata.agentRole` only when `task.division` is `aegis`. GENESIS role titles do not run on AEGIS tasks, and AEGIS role titles do not run on GENESIS tasks; such tasks keep the CORE executor (or the generic LLM executor when the gateway is enabled).
- Titles normalize case, spaces and hyphens: `Network Monitoring Agent`, `network-monitoring-agent` and `network-monitoring` map to `network_monitoring_agent`; `Log Analysis Agent`, `log-analysis-agent` and `log-analysis` map to `log_analysis_agent`.
- `buildAgentTask` copies `agentRole` and `agentSlug` from the dispatched agent record into task metadata, for both divisions.
- At AEG-04 the roster has four of the 15 AEGIS roles. AEG-05 adds Anomaly Detection and Vulnerability Analysis (six roles total); see `docs/architecture/aegis-detection-vulnerability-agents.md`. AEG-06 adds Incident Investigator and Digital Forensics Agent (eight roles total); see `docs/architecture/aegis-incident-forensics-agents.md`. AEG-07 adds Identity Security Agent and Malware Analysis Agent (ten roles total); see `docs/architecture/aegis-identity-malware-agents.md`. AEG-08 adds Risk Assessment Agent and Compliance Agent (twelve roles total); see `docs/architecture/aegis-risk-compliance-agents.md`. AEG-09 adds Security Director, Evidence Verification Agent and Security Reporting Agent (fifteen roles total); see `docs/architecture/aegis-director-verification-reporting-agents.md`.

## Roster install

At AEG-04, `POST /api/workspaces/:workspaceId/aegis/roster/install` registers all four AEGIS role agents. AEG-05 extends the same route to six roles; see `docs/architecture/aegis-detection-vulnerability-agents.md`.

- Permission: Bearer token, `agents.manage` and `investigations.manage`, and AEGIS division management. In practice this is owner or admin, matching the GENESIS roster install. Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`.
- Body: `{}` (all four roles) or `{ "roles": ["network_monitoring_agent"] }` (subset, no duplicates). Anything else gives `400 invalid_roles`.
- Each agent is created in division `aegis` with version `1.0.0`, contract `1.0`, its capability, model policy `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, tool permissions `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`, and `draft` lifecycle state.
- Install is idempotent by slug. A first install returns `201`; a repeat or subset install returns `200` with `created: []` and the existing slugs. Existing agents are not changed. Workspaces that already installed the two AEG-03 roles get the two new roles created on the next empty-body install.
- Activate agents through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Response: `{ "roster": { "roles": [...], "created": [...], "existing": [...], "agents": [{ id, workspaceId, slug, name, division, role, lifecycleState, version, capabilities, createdAt }] } }`.
- Audit: action `aegis.roster_install`, division `aegis`, `resource_type = "roster"`, `resource_id = workspaceId`; metadata holds `roles`, `created` slugs and `existing` slugs only. Denials write a denied row with a reason.
- No migration: the roster uses the existing `agents` and `agent_versions` tables and `audit_events`.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only allowlisted task inputs. It never calls a model or network service, and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

`aegis_task_context` reads only these named inputs (first non-empty value wins) for the AEG-04 roles:

| Input group | Inputs | Used for |
|---|---|---|
| Investigation metadata | `investigation.name`, `investigation.objective`, `investigation.incident_type`, `investigation.scope`, `investigation.constraints`, `investigation.assumptions`, `investigation.open_questions`, `workflow_objective` | Case context and scope text |
| Network telemetry | `network.telemetry` (or `network.flows`, `network.observations`, `investigation.network_telemetry`), `network.findings` (or `network.signals`, `investigation.network_findings`), `network.sources`, `network.source`, `network.scope` / `network.monitoring_scope` | Candidate telemetry items, signals to classify, authorized sources and scope |
| Log analysis | `logs.entries` (or `logs.events`, `logs.logs`, `investigation.log_entries`), `logs.correlations` (or `logs.findings`, `investigation.log_correlations`), `logs.sources`, `logs.source`, `logs.scope` / `logs.analysis_scope` | Candidate log events, correlations to classify, log sources and scope |

**Evidence content rule:** inputs named `evidence.*` and unknown input names are ignored. Raw evidence bytes never enter an AEGIS role baseline or prompt through this path. Callers must also avoid placing real evidence text in other task inputs.

Network Monitoring baseline:

- Telemetry lines accept an optional `protocol: value` prefix (`tcp`, `udp`, `icmp`, `http`, `tls`, `dns`, `other`); a plain line gets a simple protocol hint from keywords, else `other`.
- Every telemetry item and finding uses confidence `unconfirmed`. Source text comes from `network.source`, else `Task input (not verified)`.
- Each network observation accepts an optional `observed:`, `inferred:` or `hypothesis:` prefix; a plain observation is a `hypothesis`. Each finding gets a fixed recommendation to validate it against authorized telemetry and the investigation scope.
- Limitations always state that no live network capture, telemetry collection or traffic parsing was performed and that protocol hints, sources and observations were not verified. Missing inputs add questions.

Log Analysis baseline:

- Log entry lines accept an optional `level: value` prefix (`debug`, `info`, `notice`, `warning`/`warn`, `error`, `critical`, `unknown`); a plain line gets a simple level hint from keywords, else `unknown`. `warn` maps to `warning`.
- Every log event and finding uses confidence `unconfirmed`. Source text comes from `logs.source`, else `Task input (not verified)`.
- Each correlation accepts an optional `observed:`, `inferred:` or `hypothesis:` prefix; a plain correlation is a `hypothesis`. Each finding gets a fixed recommendation to correlate it with authorized log sources and the investigation scope.
- Limitations always state that no log files or raw evidence were opened, parsed or correlated and that log formats, timestamps, levels, sources and correlations were not verified. Missing inputs add questions.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON shape and the contract limits, and separates untrusted investigation data from the instructions. It uses only `aegis_context_lines` (allowlisted metadata, no `evidence.*` inputs).
- Task class comes from the task model policy when present, else `analysis`; the roster default `allowedProviders: []` denies every provider until an owner or admin changes the agent version policy. The gateway handles provider allowlist, redaction, ceilings and retries.
- The model answer must be a JSON object (markdown fences are tolerated). The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against the role schema.
- Non-JSON text or a schema mismatch returns a `FAILED` result with `error.code = "invalid_role_output"`. The model text is never copied into the result or error. Gateway errors keep their safe code (for example `provider_timeout`) and include the `llm` usage block.
- Do not enable a real provider with real AEGIS investigation data. This baseline defines no live capture, log parser or external telemetry provider.

### Result shape

- `outputs`: one item, `{ name: "network_monitoring_report" | "log_analysis_report", kind: "json", summary }`; the summary is at most 2000 characters. Top-level summary is at most 4000 characters.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.

## Contracts

Two role schemas are added in `packages/contracts/schemas/v1/` and exposed in JS (`SCHEMAS`, `validateNetworkMonitoringReport`, `validateLogAnalysisReport`) and Python (`SCHEMA_FILES`, `validate_network_monitoring_report`, `validate_log_analysis_report`). All objects reject unknown fields.

| Schema | Key fields |
|---|---|
| `network-monitoring-report` | `role: "network_monitoring_agent"`, `mode`, `summary`, `monitoringScope` (1–160), `telemetry[{ value, protocol (tcp/udp/icmp/http/tls/dns/other), confidence (high/medium/low/unconfirmed), source }]` max 20, `findings[{ observation, classification (observed/inferred/hypothesis), confidence (high/medium/low/unconfirmed), recommendation }]` max 20, `sources`, `limitations`, `assumptions`, `unresolvedQuestions` (each max 20 strings 1–300) |
| `log-analysis-report` | `role: "log_analysis_agent"`, `mode`, `summary`, `analysisScope` (1–160), `events[{ value, source, level (debug/info/notice/warning/error/critical/unknown), confidence (high/medium/low/unconfirmed) }]` max 20, `findings[{ observation, classification (observed/inferred/hypothesis), confidence (high/medium/low/unconfirmed), recommendation }]` max 20, `sources`, `limitations`, `assumptions`, `unresolvedQuestions` (each max 20 strings 1–300) |

## Safety and limits

- No live traffic capture, packet analysis, log file read, log parser, telemetry collector, network lookup or external provider is called. Network tool permission is denied and no network library is imported.
- Evidence content is never loaded, parsed or included in prompts or baselines; only allowlisted case context and supplied analysis inputs are read.
- All role output is advisory and needs human review. The baselines do not judge whether an observation is true, do not verify sources and do not assign confirmed confidence.
- Tool execution, evidence parsing, sandbox isolation, task dispatch gating and investigation orchestration are still missing. The AEG-02 workflow gate still applies to investigation-linked AEGIS workflows before plan, start and approved plan decisions.
- No migration in AEG-04.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run test:integration:aegis-agents
npm run verify:aegis-agents
```

Related: `docs/architecture/aegis-agents.md`, `docs/architecture/aegis-investigations.md`, `docs/architecture/aegis-scope-evidence.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/agent-runtime.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0021, ADR 0022, ADR 0023, ADR 0024.
