# ADR 0019 — GENESIS QA, Performance, Code Review and Documentation Engineer Agents (GEN-09)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-09 |
| Date | 2026-12-27 |
| Source | `SYNTRA_01` FR-04, FR-08, FR-09, FR-11, FR-17, NFR-04, NFR-06, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 8–9; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018 |

## Context

GEN-05 to GEN-08 added the Frontend, Backend, AI, Data, DevOps, Cloud and Security Engineer roles as reviewed blueprints. The project plan assigns GEN-09 to the QA, Performance, Code Review and Documentation agents. PDF 02 §4 gives the QA Engineer "Functional and integration testing", the Performance Engineer "Load, latency and resource optimization", the Code Reviewer "Maintainability and correctness review", and the Documentation Engineer "Technical and user documentation". PDF 03 §4 steps 8–9 validate tests, security and quality results and publish source artifacts, docs, test results and deployment guidance. SRS §8 requires GENESIS to assign QA work and deliver API documentation and test results; NFR-04 requires maintainability with documentation and automated tests; NFR-06 covers performance. FR-08 requires structured outputs and FR-09 requires tool control before each tool call.

No sandbox, tool broker or artifact store exists yet. The platform runs local-first with `LLM_ENABLED=false` by default. GEN-09 must add the four roles without claiming test runs, load tests, static analysis or published documents that do not exist.

## Decision

1. **New roles `qa_engineer`, `performance_engineer`, `code_reviewer` and `documentation_engineer`.** Titles `QA Engineer`, `Performance Engineer`, `Code Reviewer` and `Documentation Engineer`; slugs `qa-engineer`, `performance-engineer`, `code-reviewer` and `documentation-engineer`; capabilities `qa.testing`, `performance.optimization`, `code.review` and `documentation.authoring`; output contracts `qa-test-plan`, `performance-plan`, `code-review` and `documentation-plan`; output names `qa_test_plan`, `performance_plan`, `code_review` and `documentation_plan`. Role routing stays the GEN-02 path: `metadata.agentRole` for GENESIS tasks only, with case, space and hyphen normalization.
2. **Structured QA test plan.** `qa-test-plan` holds the test scope, test cases (name, type, purpose), checks, files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
3. **Structured performance plan.** `performance-plan` holds the workload, targets (name, metric, target), scenarios (name, purpose), files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
4. **Structured code review plan.** `code-review` holds the review scope, checklist, findings (title, severity in `high`/`medium`/`low`/`unrated`, recommendation), files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
5. **Structured documentation plan.** `documentation-plan` holds the documentation scope, documents (name, audience, purpose), files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
6. **Blueprints, not executed work.** All four outputs are plans for human review, not test files, load scripts, review results or published documents. Writing files and running checks needs the sandbox, tool broker and artifact store, which are out of scope here.
7. **Safe relative paths.** File paths in all four contracts use a restricted character set and relative project paths only. Both validators reject a `..` path segment (`safe_path`) in file paths, as in GEN-05 to GEN-08.
8. **Deterministic baselines.** With the gateway disabled, all four roles read named inputs only (`qa.*`, `performance.*`, `code_review.*`, `documentation.*`, requirements lists, `project.stack`, approved design summaries `design.architecture` and `design.database`) and never call a model. They mark `mode: deterministic`, `modelCalled: false`, `toolCalled: false`. Missing test cases, checks, targets, scenarios, findings, checklist, documents, scope, non-functional requirements or approved requirements become unresolved questions.
9. **No invented findings or measurements.** The QA baseline invents no test cases and the performance baseline reports no measured numbers. The code review baseline invents no defects; when no checklist is given it lists five fixed candidate checks from NFR-04 and states they need review. Unknown severities become `unrated`. File blueprints are placeholders (`tests/qa-plan.md`, `perf/load-test.<ext>`, `docs/code-review-checklist.md`, `docs/README.md`, `docs/user-guide.md`).
10. **LLM path stays behind the gateway.** When enabled, each role prompt goes through the existing gateway; the runtime sets `contractVersion`, `role` and `mode: "llm"` itself and validates the full object. Any other answer becomes `FAILED` with `invalid_role_output` and no model text is copied into the result or error.
11. **Roster install adds the twelfth to fifteenth roles.** `POST /api/workspaces/:workspaceId/genesis/roster/install` installs fifteen roles by default and accepts `{ "roles": ["qa_engineer", "performance_engineer", "code_reviewer", "documentation_engineer"] }`. Install stays owner/admin-only, idempotent by slug, audited with slugs only, and each new agent starts in `draft`. Tool permissions stay least-privilege (`artifacts.read` allowed; `shell.exec`, `filesystem.write`, `network.request` denied). Role results stay in `agent_runs.result.metadata.structuredOutput`; no persisted version, review route or migration is added in GEN-09.

## Consequences

- A GENESIS workflow can select active `qa-engineer`, `performance-engineer`, `code-reviewer` and `documentation-engineer` agents with capabilities `qa.testing`, `performance.optimization`, `code.review` and `documentation.authoring` and receive schema-valid plans from the runtime without a model call.
- The baselines are shallow: nothing is invented, so missing inputs show up as empty lists, default placeholders and open questions. They do not generate test code, load scripts, review fixes or published documents, and they do not run tests, load tools or static analysis.
- Consumers must treat every test case, target, scenario, finding, checklist item, document and file as a candidate that needs review.
- Release, publishing and rework still need human approval; no benchmark number, test result or document link is generated.
- The approved-design gate on planning and execution is still open. So are artifact storage, real file writes, review persistence, notifications and the web UI.
- No database migration is needed for GEN-09.
