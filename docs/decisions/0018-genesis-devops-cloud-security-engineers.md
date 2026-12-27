# ADR 0018 — GENESIS DevOps, Cloud and Security Engineer Agents (GEN-08)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-08 |
| Date | 2026-12-27 |
| Source | `SYNTRA_01` FR-04, FR-08, FR-09, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6, §9, §10; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017 |

## Context

GEN-05, GEN-06 and GEN-07 added the Frontend, Backend, AI and Data Engineer roles as reviewed blueprints. The project plan assigns GEN-08 to the DevOps, Cloud and Security Engineering agents. PDF 02 §4 gives the DevOps Engineer "CI/CD, build and runtime automation", the Cloud Engineer "Future cloud architecture and deployment", and the Security Engineer "Application security review". PDF 03 §4 steps 6–7 plan the task graph and dispatch tasks to engineering agents. PDF 04 §6 lists GitHub Actions as the CI/CD baseline; §9 lists security rules; §10 keeps deployment local-first with optional cloud later. SRS FR-08 requires agents to return structured outputs and FR-09 requires tool control before each tool call.

No sandbox, tool broker or artifact store exists yet. The platform runs local-first with `LLM_ENABLED=false` by default. GEN-08 must add the three roles without claiming CI runs, cloud provisioning or security scanning that do not exist.

## Decision

1. **New roles `devops_engineer`, `cloud_engineer` and `security_engineer`.** Titles `DevOps Engineer`, `Cloud Engineer` and `Security Engineer`; slugs `devops-engineer`, `cloud-engineer` and `security-engineer`; capabilities `devops.automation`, `cloud.deployment` and `security.review`; output contracts `devops-automation`, `cloud-deployment` and `security-review`; output names `devops_automation`, `cloud_deployment` and `security_review`. Role routing stays the GEN-02 path: `metadata.agentRole` for GENESIS tasks only, with case, space and hyphen normalization.
2. **Structured DevOps automation plan.** `devops-automation` holds the CI system, pipelines (name, trigger, purpose), environments (name, purpose), checks, files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
3. **Structured cloud deployment plan.** `cloud-deployment` holds the provider, components (name, type, purpose), environments (name, purpose), deployment steps (name, purpose), files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
4. **Structured security review plan.** `security-review` holds the review scope, findings (title, severity in `high`/`medium`/`low`/`unrated`, recommendation), controls, files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
5. **Blueprints, not executed automation.** All three outputs are plans for human review, not CI files, infrastructure code, scanner results or test runs. Writing files and running checks needs the sandbox, tool broker and artifact store, which are out of scope here.
6. **Safe relative paths.** File paths in all three contracts use a restricted character set and relative project paths only. Both validators reject a `..` path segment (`safe_path`) in file paths, as in GEN-05, GEN-06 and GEN-07.
7. **Deterministic baselines.** With the gateway disabled, all three roles read named inputs only (`devops.*`, `cloud.*`, `security.*`, requirements lists, `project.stack`, approved design summaries `design.architecture` and `design.database`) and never call a model. They mark `mode: deterministic`, `modelCalled: false`, `toolCalled: false`. Missing pipelines, environments, checks, provider, components, steps, findings, scope, non-functional requirements or approved requirements become unresolved questions.
8. **Local-first cloud default and candidate controls.** The cloud baseline defaults `provider` to `Not decided` and states that deployment stays local-first; an explicit provider is copied and flagged for budget and policy review. The security baseline invents no findings; when no controls are given it lists five fixed candidate controls from SRS §8 and states they need review. Unknown severities become `unrated`.
9. **LLM path stays behind the gateway.** When enabled, each role prompt goes through the existing gateway; the runtime sets `contractVersion`, `role` and `mode: "llm"` itself and validates the full object. Any other answer becomes `FAILED` with `invalid_role_output` and no model text is copied into the result or error.
10. **Roster install adds the ninth, tenth and eleventh roles.** `POST /api/workspaces/:workspaceId/genesis/roster/install` installs eleven roles by default and accepts `{ "roles": ["devops_engineer", "cloud_engineer", "security_engineer"] }`. Install stays owner/admin-only, idempotent by slug, audited with slugs only, and each new agent starts in `draft`. Tool permissions stay least-privilege (`artifacts.read` allowed; `shell.exec`, `filesystem.write`, `network.request` denied). Role results stay in `agent_runs.result.metadata.structuredOutput`; no persisted implementation version, review route or migration is added in GEN-08.

## Consequences

- A GENESIS workflow can select active `devops-engineer`, `cloud-engineer` and `security-engineer` agents with capabilities `devops.automation`, `cloud.deployment` and `security.review` and receive schema-valid plans from the runtime without a model call.
- The baselines are shallow: nothing is invented, so missing inputs show up as empty lists, default placeholders and open questions. They do not generate CI files, infrastructure code or security fixes, and they do not run builds, scans or cloud changes.
- Consumers must treat every pipeline, environment, check, component, deployment step, finding, control and file as a candidate that needs review.
- Production deployment and remediation still need human approval; no cloud credential or provider endpoint is generated.
- The approved-design gate on planning and execution is still open. So are artifact storage, real file writes, review persistence, notifications and the web UI.
- No database migration is needed for GEN-08.
