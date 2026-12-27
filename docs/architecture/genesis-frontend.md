# SYNTRA — GENESIS Frontend Engineer Agent (GEN-05)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / GEN-05 |
| Source of truth | `SYNTRA_01` FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014, ADR 0015 |
| Code | `packages/contracts/schemas/v1/frontend-implementation.schema.json`, `services/ai-runtime/app/agents/{frontend_engineer,frontend_spec}.py`, `services/ai-runtime/app/agents/{roles,executor,inputs}.py`, `apps/api/src/genesis/roster.js` |

## What is implemented

| Requirement (PDF 03 §4 steps 6–7, PDF 02 §4) | Status | Note |
|---|---|---|
| Frontend Engineer role: UI implementation and client integration | Done baseline | `frontend-engineer` role agent with capability `frontend.implementation` and contract `frontend-implementation`: framework, routes, components, files, API calls, tests, assumptions, unresolved questions |
| Frontend plan uses requirements and approved design text | Done baseline | Named task inputs `design.architecture`, `design.database`, requirements, project stack and constraints feed the deterministic baseline and the role prompt |
| Frontend route and component plan in the workspace registry | Done baseline | `POST /genesis/roster/install` now registers five role agents by default and accepts `{ "roles": ["frontend_engineer"] }` |
| Write real frontend files in an isolated workspace | Not yet | No sandbox, tool broker or artifact store exists; the output is a reviewed file blueprint only |
| Persisted frontend implementation versions and review | Not yet | Output stays in the role result (`metadata.structuredOutput`); workflow results keep the summary |
| Approved-design gate on workflow dispatch | Not yet | Approved designs are read only when they are passed as task inputs; the planning gate belongs to GEN-10 |
| Frontend UI for SYNTRA | Not yet | `apps/web` is planned for roadmap P10 |

## Role identity

| Key | Role title | Agent slug | Capability | Output contract | Output name |
|---|---|---|---|---|---|
| `frontend_engineer` | `Frontend Engineer` | `frontend-engineer` | `frontend.implementation` | `frontend-implementation` | `frontend_implementation` |

- `POST /api/workspaces/:workspaceId/genesis/roster/install` installs five GENESIS role agents by default: product manager, business analyst, system architect, database architect and frontend engineer. A subset via `{ "roles": ["frontend_engineer"] }` still works.
- Install is idempotent by slug. Existing agents are not changed. New agents start in `draft`; activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.
- Tool permissions stay least-privilege: `allow: ["artifacts.read"]`, `deny: ["shell.exec", "filesystem.write", "network.request"]`. File write tools arrive with the sandbox and tool broker.
- Workflow dispatch passes `metadata.agentRole = "Frontend Engineer"` and `metadata.agentSlug = "frontend-engineer"` from the agent record, as in GEN-02 and GEN-04. Plan a task with capability `frontend.implementation` to select the agent.

## Runtime behavior

### Deterministic baseline (default, `LLM_ENABLED=false`)

The baseline is extractive: it uses only the task objective and named task inputs. It never calls a model and marks `metadata.mode = "deterministic"` and `modelCalled = false`, `toolCalled = false`.

Inputs read by name (first non-empty value wins):

| Input | Used for |
|---|---|
| `frontend.framework` | Framework label; else the first stack item with a frontend keyword |
| `project.stack`, `requirements.stack` | Framework detection (React, Next.js, Vue, Angular, Svelte, Vite, Tailwind, HTML, CSS) |
| `design.architecture`, `design.architecture_summary`, `design.summary` | Approved architecture summary in the role prompt |
| `design.database`, `design.database_summary` | Approved database summary in the role prompt |
| `requirements.summary`, `requirements.idea`, `workflow_objective` | Fallback text for the home route and the `App` component |
| `requirements.functional`, `requirements.non_functional` | First need text and missing non-functional question |
| `requirements.assumptions`, `requirements.open_questions` | Shared assumptions and open questions |
| `frontend.routes`, `design.routes`, `requirements.routes` | Lines `/path: purpose` (for example `/products: Show the catalogue`) |
| `frontend.components`, `design.components` | Lines `Name: responsibility` |
| `frontend.files` | Lines `relative/path: purpose`; unsafe paths are skipped |
| `frontend.api_calls`, `design.api_calls` | Lines `METHOD /path: purpose` (GET, POST, PUT, PATCH or DELETE) |
| `frontend.tests` | Test intents |

Baseline rules:

- Framework: explicit `frontend.framework`, else the first stack item with a frontend keyword, else `Not decided`.
- Routes: parsed lines with a leading `/` and no spaces; the route name comes from the last text segment (`/` gives `Home`). No route input gives one `/` route named `Home` with the first functional requirement or idea as purpose.
- Components: parsed `Name: responsibility` lines get `src/App.<ext>` for `App` and `src/components/<slug>.<ext>` for others. With no component input, `App` is the first component and each non-home route adds a `<Name>Page` component under `src/pages/`.
- Files: parsed safe relative paths, or a blueprint of `index.html`, `src/main.<ext>`, and one file per component. `<ext>` is `jsx` for React, Next.js, Vite and Svelte; else `js`.
- API calls: parsed method and path only; no endpoint is invented.
- Tests: explicit intents, else one render test for up to three routes and one API error test.
- Assumptions: project assumptions plus the framework line or `No frontend framework was named in the stack preference.` plus `Frontend output is a blueprint for review; no files are written yet.`
- Unresolved questions: requirements open questions, then questions for a missing framework, routes, components, API calls, non-functional requirements or approved requirements, then `Confirm the page routes, component boundaries and API calls.`

### LLM path (only when the gateway is enabled)

- The role prompt states the role, the JSON keys and contract limits. Task class, allowed providers and max tokens come from the task model policy when present, else `planning`, `[]` and the gateway default.
- The runtime sets `contractVersion`, `role` and `mode: "llm"` itself, then validates the whole object against `frontend-implementation`. Non-JSON or schema-invalid answers give `FAILED` with `error.code = "invalid_role_output"`; model text is never copied into the result or error. Gateway errors keep their safe code and include `llm` usage.

## Contract (`frontend-implementation`, v1.0)

| Field | Rule |
|---|---|
| `contractVersion` | `1.0` |
| `role` | `frontend_engineer` |
| `mode` | `deterministic` or `llm` |
| `summary` | 1–4000 characters |
| `framework` | 1–120 characters |
| `routes` | 1–20 items `{ path (starts with `/`, ≤ 120), name (≤ 80), purpose (≤ 300) }` |
| `components` | 1–20 items `{ name (≤ 80), responsibility (≤ 300), file (relative path, ≤ 200) }` |
| `files` | 0–40 items `{ path (relative path, ≤ 200), purpose (≤ 300) }` |
| `apiCalls` | 0–30 items `{ method (GET, POST, PUT, PATCH, DELETE), path (starts with `/`, ≤ 200), purpose (≤ 300) }` |
| `tests`, `assumptions`, `unresolvedQuestions` | 0–20 strings each, 1–300 characters |

- Unknown fields are rejected. File paths must start with an alphanumeric character and use only letters, digits, `.`, `_`, `/` and `-`.
- Semantic rule: `components[].file` and `files[].path` must not contain a `..` path segment. JS (`validateFrontendImplementation`) and Python (`validate_frontend_implementation`) both check this before accepting the object.

## Safety and limits

- No new migration and no new route: the role uses the existing `agents`, `agent_versions`, `agent_runs` and workflow tables. Roster audit metadata holds role slugs only.
- No file is written to disk, no shell runs and no provider is called outside the LLM Gateway. The output is a blueprint that needs human review.
- Deterministic output copies input text into the role output; treat it as untrusted content that needs review.
- Approved design text is an input only when the caller supplies it; the workflow engine does not load approved designs yet.

## Checks

```bash
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run test:integration:genesis-agents
npm run verify:genesis-frontend
```

Related: `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-designs.md`, `docs/architecture/agent-contracts.md`, ADR 0012, ADR 0014, ADR 0015.
