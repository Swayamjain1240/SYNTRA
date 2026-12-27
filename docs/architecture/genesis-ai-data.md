# SYNTRA — GENESIS AI Engineer and Data Engineer Agents (GEN-07)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-07 |
| Source of truth | `SYNTRA_01` FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017 |
| Code | `packages/contracts/schemas/v1/{ai-integration,data-pipeline}.schema.json`, `services/ai-runtime/app/agents/{ai_engineer,ai_spec,data_engineer,data_spec}.py`, `services/ai-runtime/app/agents/{roles,executor,inputs}.py`, `apps/api/src/genesis/roster.js` |

## What is implemented

| Requirement (PDF 03 §4 steps 6–7, PDF 02 §4) | Status | Note |
|---|---|---|
| AI Engineer role: model and AI feature integration, agent logic and LLM workflows | Done baseline | `ai-engineer` role agent with capability `ai.integration` and contract `ai-integration`: model access, features, workflows, guardrails, files, tests, assumptions, unresolved questions |
| Data Engineer role: data ingestion and processing pipelines | Done baseline | `data-engineer` role agent with capability `data.pipeline` and contract `data-pipeline`: schedule, sources, transformations, destinations, files, tests, assumptions, unresolved questions |
| AI and data plan use requirements, approved design text and named role inputs | Done baseline | Named task inputs `design.architecture`, `design.database`, requirements, project stack and constraints feed the deterministic baseline and the role prompt |
| AI and data roles in the workspace registry | Done baseline | `POST /genesis/roster/install` now registers eight role agents by default and accepts `{ "roles": ["ai_engineer", "data_engineer"] }` |
| Write real AI feature code or pipeline code and run tests in an isolated workspace | Not yet | No sandbox, tool broker or artifact store exists; the output is a reviewed file blueprint only |
| Persisted AI and data implementation versions and review | Not yet | Output stays in the role result (`metadata.structuredOutput`); workflow results keep the summary |
| Approved-design gate on workflow dispatch | Not yet | Approved designs are read only when they are passed as task inputs; the planning gate belongs to GEN-10 |
| AI and data UI for SYNTRA | Not yet | `apps/web` is planned for roadmap P10 |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `ai_engineer` | `AI Engineer` | `ai-engineer` | `ai.integration` | `ai-integration` | `ai_integration` |
| `data_engineer` | `Data Engineer` | `data-engineer` | `data.pipeline` | `data-pipeline` | `data_pipeline` |

- `POST /api/workspaces/:workspaceId/genesis/roster/install` installs eight GENESIS role agents by default: product manager, business analyst, system architect, database architect, frontend engineer, backend engineer, AI engineer and data engineer. A subset via `{ "roles": ["ai_engineer"] }` still works.
- Install is idempotent by slug. Existing agents are not changed. New agents start in `draft`; activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.
- Tool permissions stay least-privilege: `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`. File write and test-run tools arrive with the sandbox and tool broker.
- Workflow dispatch passes `metadata.agentRole = "AI Engineer"` / `"Data Engineer"` and `metadata.agentSlug = "ai-engineer"` / `"data-engineer"` from the agent record, as in GEN-02, GEN-04, GEN-05 and GEN-06. Plan a task with capability `ai.integration` or `data.pipeline` to select the agent.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

Both baselines are extractive: they use only the task objective and named task inputs. They never call a model and mark `metadata.mode = "deterministic"`, `modelCalled = false` and `toolCalled = false`.

Inputs read by name (first non-empty value wins):

| Input | Used for |
|---|---|
| `project.stack`, `requirements.stack` | File extension for the blueprint (`py`, `java`, `go`, `rb`, `php`, `cs`, `rs`, else `js`) |
| `design.architecture`, `design.summary` | Approved architecture summary in the role prompt |
| `design.database`, `design.database_summary` | Approved database summary in the role prompt |
| `requirements.summary`, `requirements.idea`, `workflow_objective` | Fallback project text |
| `requirements.functional`, `requirements.non_functional` | First need text and missing non-functional question |
| `requirements.assumptions`, `requirements.open_questions` | Shared assumptions and open questions |
| `ai.features`, `design.ai_features` | Lines `Name: purpose` |
| `ai.workflows` | Lines `Name: purpose` |
| `ai.tests` | Test intents |
| `ai.model_access` | Model access path; default `SYNTRA LLM Gateway` |
| `ai.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `data.sources`, `design.sources` | Lines `Name: type: purpose`; `Name: purpose` leaves the type `Not decided` |
| `data.transformations`, `design.transformations` | Lines `Name: purpose` |
| `data.destinations`, `design.destinations` | Lines `Name: type: purpose` |
| `data.schedule` | Short schedule text; default `Not decided` |
| `data.tests` | Test intents |
| `data.files` | Lines `relative/path: purpose`; unsafe paths are skipped |

AI Engineer baseline:

- Model access: explicit `ai.model_access`, else `SYNTRA LLM Gateway`. All model calls go through the gateway; no direct provider call is generated.
- Features and workflows: parsed `Name: purpose` lines only; no feature or workflow is invented. An empty list adds an unresolved question.
- Guardrails: four fixed candidate rules (`All model calls go through the LLM Gateway.`, `Validate model output against a versioned contract.`, `Do not send secrets, private code or personal data to an external provider.`, `Apply timeouts, token ceilings and bounded retries.`).
- Files: parsed safe relative paths, or a blueprint of `src/ai/gateway-client.<ext>` and one `src/ai/features/<slug>.<ext>` file per feature.
- Tests: explicit intents, else one contract-valid response test for up to three features and `The gateway failure path returns a safe error.`.
- Assumptions: project assumptions plus the model access line plus `AI integration output is a blueprint for review; no files are written yet.`.
- Unresolved questions: requirements open questions, missing features or workflows, a model and task class question when features exist, missing non-functional requirements or approved requirements, and `Confirm the AI feature list, model access path and guardrails.`.

Data Engineer baseline:

- Sources and destinations: parsed `Name: type: purpose` lines; no source or destination is invented. An empty list adds an unresolved question.
- Transformations: parsed `Name: purpose` lines only; no transformation is invented.
- Schedule: explicit `data.schedule`, else `Not decided` with an unresolved question.
- Files: parsed safe relative paths, or a blueprint of `src/data/pipeline.<ext>` and one `src/data/sources/<slug>.<ext>` file per source.
- Tests: explicit intents, else one valid-output test for up to three transformations and `Invalid input data is rejected with a clear error.`.
- Assumptions: project assumptions plus the schedule line or `No pipeline schedule was named.` plus `Data pipeline output is a blueprint for review; no files are written yet.`.
- Unresolved questions: requirements open questions, missing sources, transformations, destinations or schedule, missing non-functional requirements or approved requirements, and `Confirm the data sources, transformations, destinations and schedule.`.

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON keys and contract limits, and separates untrusted project data from the instructions.
- Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against `ai-integration` or `data-pipeline`. Non-JSON or schema-invalid answers give `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

### Result shape

- `outputs`: one item, `{ name: "ai_integration" | "data_pipeline", kind: "json", summary }`.
- `metadata`: `runtime`, `executor` (`role-baseline` or `llm-gateway`), `role`, `roleSchema`, `mode`, `modelCalled`, `toolCalled: false`, `structuredOutput: { schema, data }`, and `llm` only when the gateway was called.

## Contracts

| Schema | Key fields |
|---|---|
| `ai-integration` | `role: "ai_engineer"`, `mode`, `summary`, `modelAccess`, `features[{ name, purpose }]` (0–20), `workflows[{ name, purpose }]` (0–20), `guardrails` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-07) |
| `data-pipeline` | `role: "data_engineer"`, `mode`, `summary`, `schedule`, `sources[{ name, type, purpose }]` (0–20), `transformations[{ name, purpose }]` (0–30), `destinations[{ name, type, purpose }]` (0–20), `files[{ path, purpose }]` (0–40), `tests`, `assumptions`, `unresolvedQuestions`; relative file paths reject `..` segments (GEN-07) |

All objects reject unknown fields. Both contracts are validated in JS (`validateAiIntegration`, `validateDataPipeline`) and Python (`validate_ai_integration`, `validate_data_pipeline`).

## Safety and limits

- No new migration: role results stay in the existing run result; roster install uses the existing agent tables and audit events.
- Input is bounded and validated; both baselines skip unsafe file paths and mark missing decisions as questions.
- The baselines are extractive only. They do not judge quality, feasibility, privacy or cost, and they do not write files, run tests or call external providers.
- Every feature, workflow, source, transformation, destination and file is a candidate that needs review by a person.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:genesis-ai-data
npm run test:integration:genesis-agents
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-frontend.md`, `docs/architecture/genesis-backend.md`, `docs/architecture/agent-contracts.md`, `docs/architecture/overview.md`, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017.
