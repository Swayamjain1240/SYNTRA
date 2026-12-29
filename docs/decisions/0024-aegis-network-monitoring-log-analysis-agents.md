# ADR 0024 — AEGIS Network Monitoring and Log Analysis Role Agents (AEG-04)

| Field | Value |
|---|---|
| Status | Accepted — Phase 3 / AEG-04 |
| Date | 2026-12-29 |
| Source | `SYNTRA_01` FR-05, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 step 5; `SYNTRA_04` §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023 |

## Context

AEG-03 delivered the first two AEGIS role agents: Threat Intelligence and OSINT. No network telemetry or log analysis roles existed. PDF 02 §4 names 15 AEGIS roles. After Threat Intelligence and OSINT, it lists the Network Monitoring Agent ("Analyzes authorized network telemetry.") and the Log Analysis Agent ("Parses and correlates system/application logs."). PDF 03 §5 step 5 says AEGIS parses, correlates and enriches evidence in controlled environments after approval. PDF 01 §8/§14 requires facts, hypotheses, confidence and limitations, defined authorization and scope before analysis, and treats evidence as untrusted. PDF 04 §7–§9 forbids sending real AEGIS evidence to the experimental provider and requires isolated AEGIS workers and tools.

The next role subpart must follow the same pattern as AEG-03: two structured contracts, deterministic extractive baselines by default, schema-checked LLM paths only through the gateway, division-aware routing, allowlisted context that ignores `evidence.*`, and an idempotent roster install. It must not pretend to capture live traffic, open log files, parse raw evidence, execute tools or run a sandbox.

## Decision

1. **Two AEGIS roles and contracts.** Add `network_monitoring_agent` with contract `network-monitoring-report` and `log_analysis_agent` with contract `log-analysis-report`. Both are registered in JS and Python with validators and strict unknown-field rejection. Both include confidence, limitations, assumptions and unresolved questions.
2. **Division-aware routing.** The runtime resolves `task.metadata.agentRole` only inside the task's division. GENESIS role titles run only on GENESIS tasks; the four AEGIS role titles run only on AEGIS tasks. Other roles or divisions keep the CORE/generic executor.
3. **Deterministic baselines default.** With `LLM_ENABLED=false` the roles use only allowlisted task inputs. Network Monitoring parses supplied telemetry protocol hints and observations, marks every item and finding `unconfirmed`, and states that no live capture or telemetry collection was performed. Log Analysis parses supplied log entry level hints and correlations, marks every event and finding `unconfirmed`, and states that no log files or raw evidence were opened, parsed or correlated. Facts, inferred conclusions and hypotheses use observed/inferred/hypothesis labels. Missing inputs add questions; no traffic, hosts, log entries or sources are invented.
4. **Allowlisted AEGIS context.** `aegis_task_context` reads only investigation metadata and allowlisted role analysis inputs. Inputs named `evidence.*` and unknown inputs are ignored, so raw evidence content cannot reach an AEGIS baseline or prompt through this path. Callers must not put real evidence in other text inputs.
5. **LLM path stays schema-checked and provider-empty.** Prompts separate untrusted investigation data from instructions. The runtime sets protocol fields and validates model JSON against the role schema; invalid output becomes a safe `invalid_role_output` failure. Roster agents use `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, so the gateway denies every provider until an owner or admin changes the policy. No network capture, log parser or external collector is added.
6. **Tool permissions deny active capability.** Roster agents allow only `artifacts.read` and deny `shell.exec`, `filesystem.write` and `network.request`. No tool execution exists.
7. **AEGIS roster expands to four roles.** `POST /api/workspaces/:workspaceId/aegis/roster/install` registers all four AEGIS role agents in `draft` state, idempotent by slug, using the existing agents and agent_versions tables (no migration). An empty body installs all four. Existing AEG-03 agents are reported as `existing` and are not changed; the two new roles are created. Permission needs `agents.manage` and `investigations.manage` plus AEGIS division management; in practice owner/admin only. Audit `aegis.roster_install` metadata contains role keys and created/existing slugs only.
8. **No evidence parsing, network capture, sandbox, dispatch gate or orchestration.** AEG-04 does not capture network traffic, open or parse log files, read evidence content, call tools, run a sandbox or orchestrate investigations. Network Monitoring and Log Analysis reports use supplied summaries and mark limitations. The AEG-02 workflow gate remains the analysis gate; task-level dispatch gating is still later work. The remaining 11 AEGIS roles belong to AEG-05 to AEG-09 and orchestration/reporting to AEG-10.
9. **Contract tests and checks.** Update JS and Python contract tests, add Python role tests, update API roster unit/route tests, expand the AEGIS integration test to install, activate and dispatch all four roles without evidence content, update `verify-aegis-agents.sh`, CI step, ADR and docs.

## Consequences

- A workspace can install and activate four AEGIS role agents and dispatch them from an investigation-linked AEGIS workflow with role metadata.
- Network Monitoring and Log Analysis outputs are bounded, schema-valid and clearly marked as unconfirmed. They list candidate telemetry/events, findings, limitations and open questions.
- Raw evidence bytes are never part of the role task inputs built by the workflow engine, and `evidence.*` inputs are ignored by AEGIS role context.
- Live capture, log parsing, correlation of real evidence, sandbox/tool execution and external collection remain missing and documented. Real evidence must not go to the experimental provider, and providers stay disabled by policy until reviewed.
- Eleven AEGIS roles, evidence parsing, sandbox/tool execution, dispatch-time gate, Command Center investigation linking, artifacts/download, reporting, UI and retention remain later work.
- No migration in AEG-04.
