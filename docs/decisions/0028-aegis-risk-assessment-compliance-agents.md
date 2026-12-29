# ADR 0028 — AEGIS Risk Assessment and Compliance Role Agents (AEG-08)

- **Status:** Accepted
- **Date:** 2026-12-29
- **Phase / milestone:** Phase 3 / AEG-08
- **Source of truth:** `SYNTRA_01` FR-05, FR-08, FR-09, FR-11, FR-17, NFR-01, NFR-08, §8, §9, §14; `SYNTRA_02` §4; `SYNTRA_03` §5 steps 4–6; `SYNTRA_04` §8–§9
- **Related:** ADR 0006, ADR 0008, ADR 0021, ADR 0022, ADR 0023, ADR 0024, ADR 0025, ADR 0026, ADR 0027

## Context

PDF 02 §4 lists 15 AEGIS roles. AEG-07 added the Identity Security Agent and Malware Analysis Agent (10 roles total). The next two roles in the sequence are the Risk Assessment Agent ("Assesses likelihood, impact and priority.") and the Compliance Agent ("Maps evidence to selected control requirements."). PDF 01 §8/§14 requires facts versus hypotheses, confidence, limitations and human authorization for active actions. PDF 03 §5 steps 4–6 covers provenance, controlled analysis and review before reporting risk and remediation. PDF 04 §8–§9 forbids silent active actions and sending real AEGIS evidence to the experimental provider.

## Decision

1. **Add two role identities.**
   - `risk_assessment_agent` / "Risk Assessment Agent" / slug `risk-assessment-agent` / capability `risk.assessment` / contract `risk-assessment-report` / output `risk_assessment_report`.
   - `compliance_agent` / "Compliance Agent" / slug `compliance-agent` / capability `compliance.mapping` / contract `compliance-report` / output `compliance_report`.
   - Aliases: `risk_assessment`, `risk`, `compliance_mapping`, `compliance`. Titles normalize case, spaces and hyphens. Roles route only for `division: "aegis"`.
2. **Add two strict contracts.** `risk-assessment-report` holds `assessmentScope`, `risks` (likelihood, impact, priority, confidence, source), `findings`, `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. `compliance-report` holds `mappingScope`, `controls` (status, confidence, source), `findings`, `sources`, `limitations`, `assumptions`, `unresolvedQuestions`. Both pin `contractVersion` and `role`, allow `mode` deterministic or llm, use max 20 list items and reject unknown fields at every object level. They are registered in JS and Python.
3. **Deterministic baselines are extractive only.** Risk entries parse only an explicit priority prefix (`critical`, `high`, `medium`, `low`, `unrated`; else `unrated`); likelihood and impact stay `unknown`. Control entries parse only an explicit status prefix (`met`, `partial`, `not_met`, `unknown`; else `unknown`). Notes parse only an explicit basis prefix (`observed`, `inferred`, `hypothesis`; else `hypothesis`). All entries and findings have `confidence: "unconfirmed"`. Findings are marked observed/inferred/hypothesis. Source falls back to `Task input (not verified)`. Missing inputs add open questions. Limitations state that no quantitative risk scoring, likelihood/impact estimation or risk ranking model (Risk Assessment) or no control framework assessment, evidence mapping, evidence content parsing or compliance audit (Compliance) was performed, and that entries and sources were not verified.
4. **Allowlisted context ignores evidence.** `aegis_task_context` reads only the existing investigation metadata and new `risk.*` and `compliance.*` inputs. `evidence.*` and unknown inputs are ignored. The workflow task builder still adds no evidence content.
5. **LLM path stays schema-checked and provider-empty.** Prompts mark investigation data as untrusted and use only allowlisted context. The runtime sets protocol fields and validates model JSON; invalid output returns `invalid_role_output` without echoing model text. Roster agents use `{ taskClass: "analysis", allowedProviders: [], maxTokens: 4000 }`, denying every provider until policy change. Tool permissions allow only `artifacts.read` and deny `shell.exec`, `filesystem.write` and `network.request`. No tool executes yet.
6. **AEGIS roster expands to twelve roles.** `POST /api/workspaces/:workspaceId/aegis/roster/install` registers all twelve AEGIS role agents in `draft` state, idempotent by slug, using the existing agents and agent_versions tables (no migration). Existing AEG-03 to AEG-07 agents are reported as `existing` and are not changed; the two new roles are created. Permission needs `agents.manage` and `investigations.manage` plus AEGIS division management; in practice owner/admin only. Audit `aegis.roster_install` metadata contains role keys and created/existing slugs only.
7. **No scoring, evidence mapping or audit.** AEG-08 does not run a quantitative risk model, rank risks, parse evidence content, map evidence bytes to controls, run a compliance audit, call a control framework service, perform active scanning/containment/remediation, or orchestrate an investigation. The AEG-02 workflow gate remains the analysis gate; task-level dispatch gating is still later work. Three AEGIS roles remain (Security Director, Evidence Verification, Security Reporting) for AEG-09, with orchestration/reporting to AEG-10.
8. **Tests and checks.** Update JS and Python contract tests, add Python role tests, update API roster unit/route tests, expand the AEGIS integration test to install, activate and dispatch all twelve roles without evidence content, update `verify-aegis-agents.sh`, CI step, docs and DUCK review.

## Consequences

- A workspace can install and activate twelve AEGIS role agents and dispatch them from an investigation-linked AEGIS workflow with role metadata.
- Risk Assessment Agent and Compliance Agent outputs are bounded, schema-valid and clearly marked as unconfirmed. They list candidate risks, controls, findings, limitations and open questions.
- Raw evidence bytes are never part of the role task inputs built by the workflow engine, and `evidence.*` inputs are ignored by AEGIS role context.
- Quantitative risk scoring, evidence-to-control mapping, compliance audit, identity provider integration, access-log parsing, malware execution/sandbox analysis, dispatch-time gate, findings persistence, orchestration and external providers remain missing and documented. Real evidence must not go to the experimental provider, and providers stay disabled by policy until reviewed.
- Three AEGIS roles, controlled-environment execution, dispatch-time gate, Command Center investigation linking, artifacts/download, reporting, UI and retention remain later work.
- No migration in AEG-08.
