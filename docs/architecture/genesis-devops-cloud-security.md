# SYNTRA — GENESIS DevOps, Cloud and Security Engineer Agents (GEN-08)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-08 |
| Source of truth | `SYNTRA_01` FR-04, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6, §9, §10; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018 |
| Code | `packages/contracts/schemas/v1/{devops-automation,cloud-deployment,security-review}.schema.json`, `services/ai-runtime/app/agents/{devops_engineer,cloud_engineer,security_engineer,delivery_spec}.py`, `services/ai-runtime/app/agents/{roles,executor,inputs}.py`, `apps/api/src/genesis/roster.js` |

## What is implemented

| Requirement (PDF 03 §4 steps 6–7, PDF 02 §4) | Status | Note |
|---|---|---|
| DevOps Engineer role: CI/CD, build and runtime automation | Done baseline | `devops-engineer` role agent with capability `devops.automation` and contract `devops-automation`: CI system, pipelines, environments, checks, files, tests, assumptions, unresolved questions |
| Cloud Engineer role: future cloud architecture and deployment | Done baseline | `cloud-engineer` role agent with capability `cloud.deployment` and contract `cloud-deployment`: provider, components, environments, deployment steps, files, tests, assumptions, unresolved questions |
| Security Engineer role: application security review | Done baseline | `security-engineer` role agent with capability `security.review` and contract `security-review`: review scope, findings, controls, files, tests, assumptions, unresolved questions |
| Plans use requirements, approved design text and named role inputs | Done baseline | Named task inputs `design.architecture`, `design.database`, requirements, project stack and constraints feed the deterministic baseline and the role prompt |
| DevOps, cloud and security roles in the workspace registry | Done baseline | `POST /genesis/roster/install` now registers fifteen role agents by default and accepts `{ "roles": ["devops_engineer", "cloud_engineer", "security_engineer"] }` |
| Write real CI files, infrastructure code or security code and run checks in an isolated workspace | Not yet | No sandbox, tool broker or artifact store exists; the output is a reviewed file blueprint only |
| Persisted DevOps, cloud and security implementation versions and review | Not yet | Output stays in the role result (`metadata.structuredOutput`); workflow results keep the summary |
| Cloud provisioning and security scanning | Not yet | The baselines list candidate components, steps, findings and controls only; no cloud API or scanner is called |
| Approved-design gate on workflow dispatch | Not yet | Approved designs are read only when they are passed as task inputs; the planning gate belongs to GEN-10 |
| DevOps, cloud and security UI for SYNTRA | Not yet | `apps/web` is planned for roadmap P10 |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `devops_engineer` | `DevOps Engineer` | `devops-engineer` | `devops.automation` | `devops-automation` | `devops_automation` |
| `cloud_engineer` | `Cloud Engineer` | `cloud-engineer` | `cloud.deployment` | `cloud-deployment` | `cloud_deployment` |
| `security_engineer` | `Security Engineer` | `security-engineer` | `security.review` | `security-review` | `security_review` |

- `POST /api/workspaces/:workspaceId/genesis/roster/install` installs fifteen GENESIS role agents by default: product manager, business analyst, system architect, database architect, frontend engineer, backend engineer, AI engineer, data engineer, DevOps engineer, cloud engineer, security engineer, QA engineer, performance engineer, code reviewer and documentation engineer. A subset via `{ "roles": ["devops_engineer"] }` still works.
- Install is idempotent by slug. Existing agents are not changed. New agents start in `draft`; activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.
- Tool permissions stay least-privilege: `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`. CI runs, cloud calls and scans arrive with the sandbox and tool broker.
- Workflow dispatch passes `metadata.agentRole = "DevOps Engineer"` / `"Cloud Engineer"` / `"Security Engineer"` and `metadata.agentSlug = "devops-engineer"` / `"cloud-engineer"` / `"security-engineer"` from the agent record, as in GEN-02, GEN-04, GEN-05, GEN-06 and GEN-07. Plan a task with capability `devops.automation`, `cloud.deployment` or `security.review` to select the agent.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

All three baselines are extractive: they use only the task objective and named task inputs. They never call a model and mark `metadata.mode = "deterministic"`, `modelCalled = false` and `toolCalled = false`.

Inputs read by name (first non-empty value wins):

| Input | Used for |
|---|---|
| `project.stack`, `requirements.stack` | File extension for the blueprint (`py`, `java`, `go`, `rb`, `php`, `cs`, `rs`, else `js`) |
| `design.architecture`, `design.summary` | Approved architecture summary in the role prompt |
| `design.database`, `design.database_summary` | Approved database summary in the role prompt |
| `requirements.summary`, `requirements.idea`, `workflow_objective` | Fallback project text |
| `requirements.functional`, `requirements.non_functional` | Need text and missing non-functional question |
| `requirements.assumptions`, `requirements.open_questions` | Shared assumptions and open questions |
| `devops.pipelines`, `design.pipelines` | Lines `Name: trigger: purpose`; `Name: purpose` leaves the trigger `Not decided` |
| `devops.environments`, `design.environments` | Lines `Name: purpose` |
| `devops.checks` | List of quality checks and gates |
| `devops.ci_system` | CI system name; default `GitHub Actions` (PDF 04 §6) |
| `devops.tests` | Test intents |
| `devops.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `cloud.provider` | Approved cloud provider; default `Not decided` (PDF 04 §10 stays local-first) |
| `cloud.components`, `design.cloud_components` | Lines `Name: type: purpose`; `Name: purpose` leaves type `Not decided` |
| `cloud.environments`, `design.cloud_environments` | Lines `Name: purpose` |
| `cloud.steps` | Lines `Name: purpose` |
| `cloud.tests` | Test intents |
| `cloud.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `security.scope`, `security.review_scope` | Review scope; default `Application security review` |
| `security.findings`, `design.security_findings` | Lines `Title: severity: recommendation`; unknown severity becomes `unrated` |
| `security.controls` | Security controls; default five candidate controls from SRS §8 |
| `security.tests` | Test intents |
| `security.files` | Lines `relative/path: purpose`; unsafe paths are skipped |

DevOps Engineer baseline:

- CI system: explicit `devops.ci_system`, else `GitHub Actions`. No CI vendor call is made.
- Pipelines and environments: parsed lines only; no pipeline or environment is invented. An empty list adds an unresolved question.
- Checks: explicit only; an empty list adds an unresolved question.
- Files: parsed safe relative paths, or a blueprint of `ci/pipeline.<ext>` and one `ci/pipelines/<slug>.<ext>` file per pipeline.
- Tests: explicit intents, else one build test for up to three pipelines and `A failed build blocks the release.`.
- Assumptions: project assumptions plus the CI system line plus `DevOps automation output is a blueprint for review; no files are written or executed yet.`.
- Unresolved questions: requirements open questions, missing pipelines, environments, checks, non-functional requirements or approved requirements, a human-approval question for production, and `Confirm the CI system, pipelines, environments and checks.`.

Cloud Engineer baseline:

- Provider: explicit `cloud.provider`, else `Not decided`. The baseline never selects a cloud vendor and never creates a resource.
- Components, environments and deployment steps: parsed lines only; no component, environment or step is invented. Empty lists add unresolved questions.
- Files: parsed safe relative paths, or a blueprint of `infra/deployment.<ext>` and one `infra/components/<slug>.<ext>` file per component.
- Tests: explicit intents, else one test for up to three components and `Deployment stops when a required secret is missing.`.
- Assumptions: project assumptions plus the provider line (`No cloud provider was named; deployment stays local-first.` or `Cloud provider: <value> (confirm budget and policy).`) plus `Cloud deployment output is a blueprint for review; no resources are created yet.`.
- Unresolved questions: requirements open questions, a provider and region question when none is named, missing components, environments or deployment steps, non-functional requirements, approved requirements, a human-approval question for production, and `Confirm the cloud provider, components, environments and deployment steps.`.

Security Engineer baseline:

- Review scope: explicit `security.scope`, else `Application security review`.
- Findings: parsed `Title: severity: recommendation` lines only; no vulnerability is invented. Unknown severities become `unrated`. An empty list adds an unresolved question.
- Controls: explicit `security.controls`, else five fixed candidate controls (`Authenticate users and authorize every protected resource.`, `Validate tool inputs and outputs against explicit schemas.`, `Keep secrets out of source control, prompts and logs.`, `Isolate code execution and limit network egress.`, `Record audit events for sensitive actions and approvals.`).
- Files: parsed safe relative paths, or a blueprint of `src/security/policy.<ext>` and `security/review-checklist.md`.
- Tests: explicit intents, else one regression test for up to three findings and `Protected routes reject requests without a valid token.`.
- Assumptions: project assumptions plus `No security findings were supplied; the controls are candidate checks.` when no finding is given plus `Security review output is a blueprint for review; no files are written and no scan runs.`.
- Unresolved questions: requirements open questions, a scope question when the scope is not explicit, missing findings, non-functional requirements or approved requirements, a human-approval question for remediation, and `Confirm the security findings, severity and recommended controls.`.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON keys and contract limits, and separates untrusted project data from the instructions.
- Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against `devops-automation`, `cloud-deployment` or `security-review`. Non-JSON or schema-invalid answers give `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

### Result shape

- `outputs`: one item, `{ name: "devops_automation" | "cloud_deployment" | "security_review", kind: "json", summary }`.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.

## Contracts

| Schema | Key fields |
|---|---|
| `devops-automation` | `role: "devops_engineer"`, `mode`, `summary`, `ciSystem`, `pipelines[{ name, trigger, purpose }]` (0–20), `environments[{ name, purpose }]` (0–20), `checks` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-08) |
| `cloud-deployment` | `role: "cloud_engineer"`, `mode`, `summary`, `provider`, `components[{ name, type, purpose }]` (0–20), `environments[{ name, purpose }]` (0–20), `deploymentSteps[{ name, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-08) |
| `security-review` | `role: "security_engineer"`, `mode`, `summary`, `reviewScope`, `findings[{ title, severity (high\|medium\|low\|unrated), recommendation }]` (0–20), `controls` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-08) |

All objects reject unknown fields. All three contracts are validated in JS (`validateDevopsAutomation`, `validateCloudDeployment`, `validateSecurityReview`) and Python (`validate_devops_automation`, `validate_cloud_deployment`, `validate_security_review`).

## Safety and limits

- No new migration: role results stay in the existing run result; roster install uses the existing agent tables and audit events.
- Input is bounded and validated; all three baselines skip unsafe file paths and mark missing decisions as questions.
- The baselines are extractive only. They do not run CI jobs, create cloud resources, scan code, or judge severity. Finding severity is copied from input or marked `unrated`.
- Cloud output keeps the local-first default from PDF 04 §10; a named provider is copied and flagged for budget and policy review. Production deployment still needs human approval.
- Every pipeline, environment, check, component, step, finding, control and file is a candidate that needs review by a person.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:genesis-devops-cloud-security
npm run test:integration:genesis-agents
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-ai-data.md`, `docs/architecture/genesis-backend.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/overview.md`, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017, ADR 0018.
