# ADR 0015 — GENESIS Frontend Engineer Agent (GEN-05)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-05 |
| Date | 2026-12-27 |
| Source | `SYNTRA_01` FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014 |

## Context

GEN-02 and GEN-04 added the analysis and design roles: Product Manager, Business Analyst, System Architect and Database Architect. The project plan assigns GEN-05 to the Frontend Engineering agent. PDF 02 §4 says the Frontend Engineer owns "UI implementation and client integration". PDF 03 §4 step 6 plans the task graph and agent assignments; step 7 executes the approved workflow. SRS FR-08 requires agents to return structured outputs and artifact references; FR-04 requires review and approval gates.

No sandbox, tool broker or artifact store exists yet (CORE-07, GEN-04 DUCK). The platform runs local-first with `LLM_ENABLED=false` by default. GEN-05 must add the Frontend Engineer role without claiming file execution that does not exist.

## Decision

1. **New role `frontend_engineer`.** Title `Frontend Engineer`, slug `frontend-engineer`, capability `frontend.implementation`, output contract `frontend-implementation`, output name `frontend_implementation`. Role routing stays the GEN-02 path: `metadata.agentRole` for GENESIS tasks only, with case, space and hyphen normalization.
2. **Structured frontend implementation plan.** The contract holds framework, routes (path, name, purpose), components (name, responsibility, file), files (path, purpose), API calls (method, path, purpose), tests, assumptions and unresolved questions. Routes and components need at least one item; lists are bounded; unknown fields are rejected.
3. **Blueprint, not executed code.** The output is a plan for human review. It lists candidate file paths and responsibilities, not file contents. Writing files needs the sandbox, tool broker and artifact store, which are out of scope here.
4. **Safe relative paths.** File paths use a restricted character set and relative project paths only. Both validators reject a `..` path segment (`safe_path`) in component files and file paths, so a later file-write step cannot receive a path that escapes the workspace.
5. **Deterministic baseline.** With the gateway disabled, the role reads named inputs only: `frontend.framework`, `project.stack`, requirements lists, `frontend.routes`, `frontend.components`, `frontend.files`, `frontend.api_calls`, `frontend.tests`, and approved design text (`design.architecture`, `design.database`). It never calls a model, writes no files and marks `mode: deterministic`, `modelCalled: false`, `toolCalled: false`. Missing framework, routes, components, API calls, non-functional requirements or approved requirements become unresolved questions.
6. **Approved design text as input.** The shared role input helper reads `design.architecture`/`design.summary` and `design.database` into the role context and prompt. This lets an engineering role consume approved architecture and data model summaries when they are given as task inputs. The workflow engine does not load approved designs automatically yet; that gate stays with GEN-10.
7. **LLM path stays behind the gateway.** When enabled, the role prompt goes through the existing gateway; the runtime sets `contractVersion`, `role` and `mode: "llm"` itself and validates the full object against `frontend-implementation`. Any other answer becomes `FAILED` with `invalid_role_output` and no model text is copied into the result or error.
8. **Roster install adds the fifth role.** `POST /api/workspaces/:workspaceId/genesis/roster/install` installs five roles by default and accepts `{ "roles": ["frontend_engineer"] }`. Install stays owner/admin-only, idempotent by slug, audited with slugs only, and each new agent starts in `draft`.
9. **Least-privilege tools.** The role agent keeps `allow: ["artifacts.read"]` and denies `shell.exec`, `filesystem.write` and `network.request`. Write tools are added only with the sandbox and tool broker.
10. **No new table or route.** Role results stay in `agent_runs.result.metadata.structuredOutput`; no persisted frontend implementation version or review route is added in GEN-05. Persisted deliverables and execution gates belong to GEN-10.

## Consequences

- A GENESIS workflow can select an active `frontend-engineer` agent with capability `frontend.implementation` and receive a schema-valid frontend plan from the runtime without a model call.
- The blueprint is shallow: routes, components and files come from explicit inputs or a small default shell (`App`, `index.html`, `src/main`, `src/App`), and open questions show what is missing. It does not generate UI code or styles.
- Consumers must treat every route, component and file as a candidate that needs review.
- The approved-design gate on planning and execution is still open. So are artifact storage, real file writes, review persistence, notifications and the web UI.
- No database migration is needed for GEN-05.
