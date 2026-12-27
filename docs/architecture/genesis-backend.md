# SYNTRA — GENESIS Backend Engineer Agent (GEN-06)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-06 |
| Source of truth | `SYNTRA_01` FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016 |
| Code | `packages/contracts/schemas/v1/backend-implementation.schema.json`, `services/ai-runtime/app/agents/{backend_engineer,backend_spec}.py`, `services/ai-runtime/app/agents/{roles,executor,inputs}.py`, `apps/api/src/genesis/roster.js` |

## What is implemented

| Requirement (PDF 03 §4 steps 6–7, PDF 02 §4) | Status | Note |
|---|---|---|
| Backend Engineer role: APIs, domain logic and service integration | Done baseline | `backend-engineer` role agent with capability `backend.implementation` and contract `backend-implementation`: runtime, endpoints, modules, files, integrations, tests, assumptions, unresolved questions |
| Backend plan uses requirements, approved design text and data entities | Done baseline | Named task inputs `design.architecture`, `design.database`, `design.entities`, requirements, project stack and constraints feed the deterministic baseline and the role prompt |
| Backend role in the workspace registry | Done baseline | `POST /genesis/roster/install` now registers six role agents by default and accepts `{ "roles": ["backend_engineer"] }` |
| Write real backend code and run tests in an isolated workspace | Not yet | No sandbox, tool broker or artifact store exists; the output is a reviewed file blueprint only |
| Persisted backend implementation versions and review | Not yet | Output stays in the role result (`metadata.structuredOutput`); workflow results keep the summary |
| Approved-design gate on workflow dispatch | Not yet | Approved designs are read only when they are passed as task inputs; the planning gate belongs to GEN-10 |
| Backend UI for SYNTRA | Not yet | `apps/web` is planned for roadmap P10 |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `backend_engineer` | `Backend Engineer` | `backend-engineer` | `backend.implementation` | `backend-implementation` | `backend_implementation` |

- `POST /api/workspaces/:workspaceId/genesis/roster/install` installs six GENESIS role agents by default: product manager, business analyst, system architect, database architect, frontend engineer and backend engineer. A subset via `{ "roles": ["backend_engineer"] }` still works.
- Install is idempotent by slug. Existing agents are not changed. New agents start in `draft`; activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.
- Tool permissions stay least-privilege: `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`. File write and test-run tools arrive with the sandbox and tool broker.
- Workflow dispatch passes `metadata.agentRole = "Backend Engineer"` and `metadata.agentSlug = "backend-engineer"` from the agent record, as in GEN-02, GEN-04 and GEN-05. Plan a task with capability `backend.implementation` to select the agent.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only the task objective and named task inputs. It never calls a model and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

Inputs read by name (first non-empty value wins):

| Input | Used for |
|---|---|
| `backend.runtime` | Runtime label; else the first stack item with a backend keyword |
| `project.stack`, `requirements.stack` | Runtime detection (Node.js, Express, Python, FastAPI, Java, Go, Ruby, PHP, .NET, Rust, Deno, Bun) and file extension |
| `design.architecture`, `design.summary` | Approved architecture summary in the role prompt |
| `design.database`, `design.database_summary` | Approved database summary in the role prompt |
| `design.entities`, `requirements.entities` | Candidate module per entity when no explicit module input is given |
| `requirements.summary`, `requirements.idea`, `workflow_objective` | Fallback text for the default `Service` module |
| `requirements.functional`, `requirements.non_functional` | First need text and missing non-functional question |
| `requirements.assumptions`, `requirements.open_questions` | Shared assumptions and open questions |
| `backend.endpoints`, `design.endpoints`, `requirements.endpoints` | Lines `METHOD /path: purpose` (GET, POST, PUT, PATCH or DELETE) |
| `backend.modules`, `design.modules` | Lines `Name: responsibility` |
| `backend.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `backend.integrations`, `design.integrations` | Service and external integration names |
| `backend.tests` | Test intents |

Baseline rules:

- Runtime: explicit `backend.runtime`, else the first stack item with a backend keyword, else `Not decided`. The file extension follows the runtime and stack: `py` for Python/FastAPI/Django/Flask, `java` for Java/Spring, `go` for Go, `rb` for Ruby/Rails, `php` for PHP/Laravel, `cs` for .NET/C#, `rs` for Rust, else `js`.
- Endpoints: parsed `METHOD /path: purpose` lines only; no endpoint is invented. No endpoints leave the list empty and add an unresolved question.
- Modules: parsed `Name: responsibility` lines get `src/modules/<slug>.<ext>`. With no module input, each approved data entity name becomes a module with `Domain logic and service integration for <Name>.`; with no entities either, one `Service` module is added under `src/service.<ext>`.
- Files: parsed safe relative paths, or a blueprint of `src/server.<ext>` (HTTP server entry and route registration) and one file per module.
- Integrations: parsed names only; no integration is invented.
- Tests: explicit intents, else one response test for up to three endpoints and one controlled dependency-failure test.
- Assumptions: project assumptions plus the runtime line or `No backend runtime was named in the stack preference.` plus `Backend output is a blueprint for review; no files are written yet.`
- Unresolved questions: requirements open questions, then questions for a missing runtime, endpoints, module boundaries, integrations, non-functional requirements or approved requirements, then `Confirm the API endpoints, module boundaries and integrations.`

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON keys and contract limits. Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against `backend-implementation`. Non-JSON or schema-invalid answers give `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

## Contract (`backend-implementation`, v1.0)

| Field | Rule |
|---|---|
| `contractVersion` | `1.0` |
| `role` | `backend_engineer` |
| `mode` | `deterministic` or `llm` |
| `summary` | 1–4000 characters |
| `runtime` | 1–120 characters |
| `endpoints` | 0–30 items `{ method (GET, POST, PUT, PATCH, DELETE), path (starts with `/`, ≤ 200), purpose (≤ 300) }` |
| `modules` | 1–20 items `{ name (≤ 80), responsibility (≤ 300), path (relative path, ≤ 200) }` |
| `files` | 0–40 items `{ path (relative path, ≤ 200), purpose (≤ 300) }` |
| `integrations`, `tests`, `assumptions`, `unresolvedQuestions` | 0–20 strings each, 1–300 characters |

- Unknown fields are rejected. File paths must start with an alphanumeric character and use only letters, digits, `.`, `_`, `/` and `-`.
- Semantic rule: `modules[].path` and `files[].path` must not contain a `..` path segment. JS (`validateBackendImplementation`) and Python (`validate_backend_implementation`) both check this before accepting the object.

## Safety and limits

- No new migration and no new route: the role uses the existing `agents`, `agent_versions`, `agent_runs` and workflow tables. Roster audit metadata holds role slugs only.
- No file is written to disk, no build or test runs and no provider is called outside the LLM Gateway. The output is a blueprint that needs human review.
- Deterministic output copies input text into the role output; treat it as untrusted content that needs review.
- Approved design and entity text is an input only when the caller supplies it; the workflow engine does not load approved designs yet.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run test:integration:genesis-agents
npm run verify:genesis-backend
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/genesis-frontend.md`, `docs/architecture/agent-contracts.md`, ADR 0012, ADR 0014, ADR 0015, ADR 0016.
