# ADR 0023 — AEGIS Threat Intelligence and OSINT Role Agents (AEG-03)

| Field | Value |
|---|---|
| Status | Accepted — Phase 3 / AEG-03 |
| Date | 2026-12-28 |
| Source | `SYNTRA_01` FR-05, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 step 5; `SYNTRA_04` §7–§9; ADR 0006, ADR 0008, ADR 0021, ADR 0022 |

## Context

AEG-02 delivered investigation scope, authorization, bounded evidence and the AEGIS workflow gate. No AEGIS role agents existed. PDF 02 §4 names 15 AEGIS roles, starting with the Threat Intelligence Agent ("Enriches findings with threat intelligence") and the OSINT Agent ("Collects and assesses permitted public-source information"). PDF 01 §8/§14 requires facts, hypotheses, confidence and limitations, and forbids sending real AEGIS evidence to the experimental provider. PDF 04 §7 says external intelligence providers need review before use.

The first AEGIS role subpart must follow the GEN-02 pattern: two structured role contracts, deterministic extractive baselines by default, schema-checked LLM paths only through the gateway, and an idempotent roster install. It must not pretend to query external intelligence or public sources.

## Decision

1. **Two AEGIS roles and contracts.** Add `threat_intelligence_agent` with contract `threat-intel-brief` and `osint_agent` with contract `osint-assessment`. Both are registered in JS and Python with validators and strict unknown-field rejection. Both include confidence, limitations, assumptions and unresolved questions.
2. **Division-aware routing.** The runtime resolves `task.metadata.agentRole` only inside the task's division: GENESIS role titles run only on GENESIS tasks; the two AEGIS role titles run only on AEGIS tasks. Other roles or divisions keep the CORE/generic executor.
3. **Deterministic baselines default.** With `LLM_ENABLED=false` the roles use only allowlisted task inputs. Threat Intelligence parses supplied indicators and findings and marks confidence `unconfirmed`, stating that no external provider was queried. OSINT builds candidate sources and classifies claims as `observed`, `inferred` or `hypothesis`, stating that no collection was performed. Missing inputs add questions; no facts or sources are invented.
4. **Allowlisted AEGIS context.** `aegis_task_context` reads only investigation metadata and role analysis inputs. Inputs named `evidence.*` and unknown inputs are ignored, so raw evidence content cannot reach an AEGIS baseline or prompt through this path. Callers must not put real evidence in other text inputs.
5. **LLM path stays schema-checked and provider-empty.** Prompts separate untrusted investigation data from instructions. The runtime sets protocol fields and validates model JSON against the role schema; invalid output becomes a safe `invalid_role_output` failure. Roster agents use `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, so the gateway denies every provider until an owner or admin changes the policy. No external intelligence provider or OSINT collector is added.
6. **Tool permissions deny active capability.** Roster agents allow only `artifacts.read` and deny `shell.exec`, `filesystem.write` and `network.request`. No tool execution exists.
7. **AEGIS roster install.** `POST /api/workspaces/:workspaceId/aegis/roster/install` registers the two AEGIS roles in `draft` state, idempotent by slug, using the existing agents and agent_versions tables (no migration). Permission needs `agents.manage` and `investigations.manage` plus AEGIS division management; in practice owner/admin only, matching GENESIS roster install. Audit `aegis.roster_install` metadata contains role keys and created/existing slugs only.
8. **No evidence parsing, sandbox, dispatch gate or orchestration.** AEG-03 does not load evidence content, parse logs, call tools, run a sandbox or orchestrate investigations. The AEG-02 workflow gate remains the analysis gate; task-level dispatch gating is still later work. The remaining 13 AEGIS roles belong to AEG-04 to AEG-09 and orchestration/reporting to AEG-10.
9. **Contract tests and checks.** Update JS and Python contract tests, add Python role tests, API roster unit/route tests, an AEGIS integration test (roster install + workflow dispatch role metadata for both roles without evidence content), `verify-aegis-agents.sh`, CI, ADR and docs.

## Consequences

- A workspace can install and activate the first two AEGIS role agents and dispatch them from an investigation-linked AEGIS workflow with role metadata.
- Threat Intelligence and OSINT outputs are bounded, schema-valid and clearly marked as unverified where applicable, with limitations and open questions.
- Raw evidence bytes are never part of the role task inputs built by the workflow engine, and `evidence.*` inputs are ignored by AEGIS role context.
- External enrichment and collection remain missing and documented. Real evidence must not go to the experimental provider, and providers stay disabled by policy until reviewed.
- Thirteen AEGIS roles, evidence parsing, sandbox/tool execution, dispatch-time gate, Command Center investigation linking, artifacts/download, reporting, UI and retention remain later work.
