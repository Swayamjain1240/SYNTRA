# ADR 0016 — GENESIS Backend Engineer Agent (GEN-06)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-06 |
| Date | 2026-12-27 |
| Source | `SYNTRA_01` FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0009, ADR 0012, ADR 0014, ADR 0015 |

## Context

GEN-05 added the Frontend Engineer role as a reviewed file blueprint. The project plan assigns GEN-06 to the Backend Engineering agent. PDF 02 §4 says the Backend Engineer owns "APIs, domain logic and service integration". PDF 03 §4 steps 6–7 plan the task graph, assign agents and dispatch tasks. SRS FR-08 requires agents to return structured outputs.

No sandbox, tool broker or artifact store exists yet (CORE-07, GEN-04 DUCK, GEN-05 DUCK). The platform runs local-first with `LLM_ENABLED=false` by default. GEN-06 must add the Backend Engineer role without claiming file execution that does not exist.

## Decision

1. **New role `backend_engineer`.** Title `Backend Engineer`, slug `backend-engineer`, capability `backend.implementation`, output contract `backend-implementation`, output name `backend_implementation`. Role routing stays the GEN-02 path: `metadata.agentRole` for GENESIS tasks only, with case, space and hyphen normalization.
2. **Structured backend implementation plan.** The contract holds runtime, endpoints (method, path, purpose), modules (name, responsibility, path), files (path, purpose), integrations, tests, assumptions and unresolved questions. At least one module is required; endpoints and integrations may be empty; lists are bounded; unknown fields are rejected.
3. **Blueprint, not executed code.** The output is a plan for human review. It lists candidate API endpoints, module boundaries, file paths and integrations, not file contents and not test runs. Writing files and running tests needs the sandbox, tool broker and artifact store, which are out of scope here.
4. **Safe relative paths.** File and module paths use a restricted character set and relative project paths only. Both validators reject a `..` path segment (`safe_path`) in module paths and file paths, as in GEN-05, so a later file-write step cannot receive a path that escapes the workspace.
5. **Deterministic baseline.** With the gateway disabled, the role reads named inputs only: `backend.runtime`, `project.stack`, requirements lists, `backend.endpoints`, `backend.modules`, `backend.files`, `backend.integrations`, `backend.tests`, approved design summaries (`design.architecture`, `design.database`) and approved data entities (`design.entities`). It never calls a model, writes no files and marks `mode: deterministic`, `modelCalled: false`, `toolCalled: false`. Missing runtime, endpoints, module boundaries, integrations, non-functional requirements or approved requirements become unresolved questions.
6. **Data entities seed candidate modules.** When no explicit module input is given, each entity name from the approved database design text becomes one module with `Domain logic and service integration for <Name>.`. With no entities either, one `Service` module is listed and a module-boundary question is added. Entities are candidate names only; the reviewer confirms them.
7. **LLM path stays behind the gateway.** When enabled, the role prompt goes through the existing gateway; the runtime sets `contractVersion`, `role` and `mode: "llm"` itself and validates the full object against `backend-implementation`. Any other answer becomes `FAILED` with `invalid_role_output` and no model text is copied into the result or error.
8. **Roster install adds the sixth role.** `POST /api/workspaces/:workspaceId/genesis/roster/install` installs six roles by default and accepts `{ "roles": ["backend_engineer"] }`. Install stays owner/admin-only, idempotent by slug, audited with slugs only, and each new agent starts in `draft`.
9. **Least-privilege tools.** The role agent keeps `allow: ["artifacts.read"]` and denies `shell.exec`, `filesystem.write` and `network.request`. Write and test tools are added only with the sandbox and tool broker.
10. **No new table or route.** Role results stay in `agent_runs.result.metadata.structuredOutput`; no persisted backend implementation version or review route is added in GEN-06. Persisted deliverables and execution gates belong to GEN-10.

## Consequences

- A GENESIS workflow can select an active `backend-engineer` agent with capability `backend.implementation` and receive a schema-valid backend plan from the runtime without a model call.
- The blueprint is shallow: endpoints come only from explicit input, modules come from explicit input or entity names, and open questions show what is missing. It does not generate backend code, database migrations or test runs.
- Consumers must treat every endpoint, module, file and integration as a candidate that needs review.
- The approved-design gate on planning and execution is still open. So are artifact storage, real file writes, review persistence, notifications and the web UI.
- No database migration is needed for GEN-06.
