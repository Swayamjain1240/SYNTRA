# SYNTRA — GENESIS QA, Performance, Code Review and Documentation Engineer Agents (GEN-09)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-09 |
| Source of truth | `SYNTRA_01` FR-04, FR-08, FR-09, FR-11, FR-17, NFR-04, NFR-06, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 8–9; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019 |
| Code | `packages/contracts/schemas/v1/{qa-test-plan,performance-plan,code-review,documentation-plan}.schema.json`, `services/ai-runtime/app/agents/{qa_engineer,performance_engineer,code_reviewer,documentation_engineer}.py`, `services/ai-runtime/app/agents/{roles,executor,inputs}.py`, `apps/api/src/genesis/roster.js` |

## What is implemented

| Requirement (PDF 03 §4 steps 8–9, PDF 02 §4) | Status | Note |
|---|---|---|
| QA Engineer role: functional and integration testing | Done baseline | `qa-engineer` role agent with capability `qa.testing` and contract `qa-test-plan`: test scope, test cases, checks, files, tests, assumptions, unresolved questions |
| Performance Engineer role: load, latency and resource optimization | Done baseline | `performance-engineer` role agent with capability `performance.optimization` and contract `performance-plan`: workload, targets, scenarios, files, tests, assumptions, unresolved questions |
| Code Reviewer role: maintainability and correctness review | Done baseline | `code-reviewer` role agent with capability `code.review` and contract `code-review`: review scope, checklist, findings, files, tests, assumptions, unresolved questions |
| Documentation Engineer role: technical and user documentation | Done baseline | `documentation-engineer` role agent with capability `documentation.authoring` and contract `documentation-plan`: documentation scope, documents, files, tests, assumptions, unresolved questions |
| Plans use requirements, approved design text and named role inputs | Done baseline | Named task inputs `design.architecture`, `design.database`, requirements, project stack and constraints feed the deterministic baseline and the role prompt |
| QA, performance, code review and documentation roles in the workspace registry | Done baseline | `POST /genesis/roster/install` now registers eighteen role agents by default (GEN-10 adds three) and accepts `{ "roles": ["qa_engineer", "performance_engineer", "code_reviewer", "documentation_engineer"] }` |
| Write real test, load, review or documentation files and run checks in an isolated workspace | Not yet | No sandbox, tool broker or artifact store exists; the output is a reviewed file blueprint only |
| Persisted QA, performance, review and documentation versions | Not yet | Output stays in the role result (`metadata.structuredOutput`); workflow results keep the summary |
| Run tests, load tests, static analysis or publish documents | Not yet | The baselines list candidate test cases, targets, checklist items and documents only; no tool runs |
| Approved-design gate on workflow planning, start and dispatch | Done baseline (GEN-10) | Project-linked GENESIS workflows need an `ACTIVE` project, an approved requirement and approved architecture and database designs at plan, start and approval decision; the workflow engine loads approved requirement and design data into task inputs. See `docs/architecture/genesis-planning-release.md` |
| QA, performance, review and documentation UI for SYNTRA | Not yet | `apps/web` is planned for roadmap P10 |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `qa_engineer` | `QA Engineer` | `qa-engineer` | `qa.testing` | `qa-test-plan` | `qa_test_plan` |
| `performance_engineer` | `Performance Engineer` | `performance-engineer` | `performance.optimization` | `performance-plan` | `performance_plan` |
| `code_reviewer` | `Code Reviewer` | `code-reviewer` | `code.review` | `code-review` | `code_review` |
| `documentation_engineer` | `Documentation Engineer` | `documentation-engineer` | `documentation.authoring` | `documentation-plan` | `documentation_plan` |

- `POST /api/workspaces/:workspaceId/genesis/roster/install` installs eighteen GENESIS role agents by default: product manager, business analyst, system architect, database architect, frontend engineer, backend engineer, AI engineer, data engineer, DevOps engineer, cloud engineer, security engineer, QA engineer, performance engineer, code reviewer, documentation engineer, CEO / Organizational Coordinator, Project Manager and Release Manager. A subset via `{ "roles": ["qa_engineer"] }` still works.
- Install is idempotent by slug. Existing agents are not changed. New agents start in `draft`; activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.
- Tool permissions stay least-privilege: `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`. Test runs, load runs, review tools and document publishing arrive with the sandbox and tool broker.
- Workflow dispatch passes `metadata.agentRole` = `"QA Engineer"` / `"Performance Engineer"` / `"Code Reviewer"` / `"Documentation Engineer"` and `metadata.agentSlug` = `"qa-engineer"` / `"performance-engineer"` / `"code-reviewer"` / `"documentation-engineer"` from the agent record, as in GEN-02 and GEN-04 to GEN-08. Plan a task with capability `qa.testing`, `performance.optimization`, `code.review` or `documentation.authoring` to select the agent.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

All four baselines are extractive: they use only the task objective and named task inputs. They never call a model and mark `metadata.mode = "deterministic"`, `modelCalled = false` and `toolCalled = false`.

Inputs read by name (first non-empty value wins):

| Input | Used for |
|---|---|
| `project.stack`, `requirements.stack` | File extension for the blueprint (`py`, `java`, `go`, `rb`, `php`, `cs`, `rs`, else `js`) |
| `design.architecture`, `design.summary` | Approved architecture summary in the role prompt |
| `design.database`, `design.database_summary` | Approved database summary in the role prompt |
| `requirements.summary`, `requirements.idea`, `workflow_objective` | Fallback project text |
| `requirements.functional`, `requirements.non_functional` | Need text and missing quality question |
| `requirements.assumptions`, `requirements.open_questions` | Shared assumptions and open questions |
| `qa.test_cases`, `design.test_cases` | Lines `Name: type: purpose`; `Name: purpose` leaves type `Not decided` |
| `qa.scope`, `qa.test_scope` | Test scope; default `Functional and integration testing` |
| `qa.checks` | List of quality checks and exit criteria |
| `qa.tests` | Test intents |
| `qa.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `performance.workload` | Workload name; default `Load, latency and resource baseline` |
| `performance.targets`, `design.performance_targets` | Lines `Name: metric: target`; `Name: target` leaves metric `Not decided` |
| `performance.scenarios`, `design.scenarios` | Lines `Name: purpose` |
| `performance.tests` | Test intents |
| `performance.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `code_review.scope`, `code_review.review_scope` | Review scope; default `Maintainability and correctness review` |
| `code_review.findings`, `design.code_findings` | Lines `Title: severity: recommendation`; unknown severity becomes `unrated` |
| `code_review.checklist` | Review checklist; default five candidate checks from NFR-04 |
| `code_review.tests` | Test intents |
| `code_review.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `documentation.scope`, `documentation.doc_scope` | Documentation scope; default `Technical and user documentation` |
| `documentation.documents`, `design.documents` | Lines `Name: audience: purpose`; `Name: purpose` leaves audience `Not decided` |
| `documentation.tests` | Documentation checks |
| `documentation.files` | Lines `relative/path: purpose`; unsafe paths are skipped |

QA Engineer baseline:

- Test scope: explicit `qa.scope`, else `Functional and integration testing`.
- Test cases: parsed `Name: type: purpose` lines only; no test case is invented. An empty list adds an unresolved question.
- Checks: explicit only; an empty list adds an unresolved question.
- Files: parsed safe relative paths, or a blueprint of `tests/qa-plan.md` plus one `tests/cases/<slug>.js` file per test case.
- Tests: explicit intents, else one check for up to three test cases plus `A failed test blocks delivery.`.
- Assumptions: project assumptions plus `No test cases were supplied; the test scope is a candidate baseline.` when no case is given plus `QA output is a blueprint for review; no files are written and no test runs.`.
- Unresolved questions: requirements open questions, a scope question when the scope is not explicit, missing test cases, checks, non-functional requirements or approved requirements, a human-approval question for test results, and `Confirm the test scope, test cases, checks and tests.`.

Performance Engineer baseline:

- Workload: explicit `performance.workload`, else `Load, latency and resource baseline`.
- Targets: parsed `Name: metric: target` lines only; no target is invented. An empty list adds an unresolved question.
- Scenarios: parsed `Name: purpose` lines only; an empty list adds an unresolved question.
- Files: parsed safe relative paths, or a blueprint of `perf/load-test.<ext>` plus one `perf/scenarios/<slug>.<ext>` file per scenario.
- Tests: explicit intents, else one check for up to three scenarios plus `Performance results stay within the agreed targets.`.
- Assumptions: project assumptions plus `No performance targets were supplied; the targets are candidate checks.` when no target is given plus `Performance output is a blueprint for review; no load test runs and no files are written.`.
- Unresolved questions: requirements open questions, missing targets, scenarios, non-functional requirements or approved requirements, a human-approval question for performance results, and `Confirm the workload, targets, scenarios and tests.`.

Code Reviewer baseline:

- Review scope: explicit `code_review.scope`, else `Maintainability and correctness review`.
- Findings: parsed `Title: severity: recommendation` lines only; no defect is invented. Unknown severities become `unrated`. An empty list adds an unresolved question.
- Checklist: explicit `code_review.checklist`, else five fixed candidate checks (`Code is modular and keeps clear interfaces.`, `Functions are small and have a single purpose.`, `Errors are handled and returned with stable codes.`, `Inputs are validated at every trust boundary.`, `Tests cover the changed logic and edge cases.`).
- Files: parsed safe relative paths, or a blueprint of `docs/code-review-checklist.md` and `src/review/checks.<ext>`.
- Tests: explicit intents, else one regression check for up to three findings plus `Changed code passes the existing test suite.`.
- Assumptions: project assumptions plus `No code findings were supplied; the checklist items are candidate checks.` when no finding is given plus `Code review output is a blueprint for review; no files are written and no code runs.`.
- Unresolved questions: requirements open questions, a scope question when the scope is not explicit, missing findings, non-functional requirements or approved requirements, a human-approval question for rework, and `Confirm the review scope, checklist, findings and tests.`.

Documentation Engineer baseline:

- Documentation scope: explicit `documentation.scope`, else `Technical and user documentation`.
- Documents: parsed `Name: audience: purpose` lines only; no document is invented. An empty list adds an unresolved question.
- Files: parsed safe relative paths, or a blueprint of `docs/README.md`, `docs/user-guide.md` and one `docs/<slug>.md` file per document.
- Tests: explicit intents, else one check for up to three documents plus `Every documented link resolves.` (and `A new user can follow the setup guide to a running app.` when no document is given).
- Assumptions: project assumptions plus `No documents were supplied; the document list is a candidate baseline.` when no document is given plus `Documentation output is a blueprint for review; no files are written yet.`.
- Unresolved questions: requirements open questions, a scope question when the scope is not explicit, missing documents, non-functional requirements or approved requirements, a human-approval question for publishing, and `Confirm the documentation scope, documents, files and checks.`.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON keys and contract limits, and separates untrusted project data from the instructions.
- Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against `qa-test-plan`, `performance-plan`, `code-review` or `documentation-plan`. Non-JSON or schema-invalid answers give `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

### Result shape

- `outputs`: one item, `{ name: "qa_test_plan" | "performance_plan" | "code_review" | "documentation_plan", kind: "json", summary }`.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.

## Contracts

| Schema | Key fields |
|---|---|
| `qa-test-plan` | `role: "qa_engineer"`, `mode`, `summary`, `testScope`, `testCases[{ name, type, purpose }]` (0–20), `checks` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `performance-plan` | `role: "performance_engineer"`, `mode`, `summary`, `workload`, `targets[{ name, metric, target }]` (0–20), `scenarios[{ name, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `code-review` | `role: "code_reviewer"`, `mode`, `summary`, `reviewScope`, `checklist` (0–20), `findings[{ title, severity (high\|medium\|low\|unrated), recommendation }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |
| `documentation-plan` | `role: "documentation_engineer"`, `mode`, `summary`, `docScope`, `documents[{ name, audience, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-09) |

All objects reject unknown fields. All four contracts are validated in JS (`validateQaTestPlan`, `validatePerformancePlan`, `validateCodeReview`, `validateDocumentationPlan`) and Python (`validate_qa_test_plan`, `validate_performance_plan`, `validate_code_review`, `validate_documentation_plan`).

## Safety and limits

- No new migration: role results stay in the existing run result; roster install uses the existing agent tables and audit events.
- Input is bounded and validated; all four baselines skip unsafe file paths and mark missing decisions as questions.
- The baselines are extractive only. They do not run tests, load tools, static analysis or document publish, and they do not judge quality, coverage or severity. Finding severity is copied from input or marked `unrated`.
- Performance plans report no measured numbers; targets come only from input or `Not decided`.
- Every test case, target, scenario, finding, checklist item, document and file is a candidate that needs review by a person.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:genesis-quality-docs
npm run test:integration:genesis-agents
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-devops-cloud-security.md`, `docs/architecture/genesis-planning-release.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/overview.md`, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018, ADR 0019, ADR 0020.
