# ADR 0017 — GENESIS AI Engineer and Data Engineer Agents (GEN-07)

| Field | Value |
|---|---|
| Status | Accepted — Phase 2 / GEN-07 |
| Date | 2026-12-27 |
| Source | `SYNTRA_01` FR-04, FR-08, FR-17, NFR-01, NFR-08, §8; `SYNTRA_02` §4; `SYNTRA_03` §4 steps 6–7; `SYNTRA_04` §6; ADR 0006, ADR 0008, ADR 0009, ADR 0012, ADR 0014, ADR 0015, ADR 0016 |

## Context

GEN-05 and GEN-06 added the Frontend Engineer and Backend Engineer roles as reviewed blueprints. The project plan assigns GEN-07 to the AI Engineer and Data Engineer agents. PDF 02 §4 gives the AI Engineer "model and AI feature integration" and the Data Engineer "data ingestion and processing pipelines". PDF 03 §4 steps 6–7 plan the task graph and dispatch tasks to engineering agents. SRS FR-08 requires agents to return structured outputs.

No sandbox, tool broker or artifact store exists yet. The platform runs local-first with `LLM_ENABLED=false` by default. GEN-07 must add both roles without claiming file execution that does not exist.

## Decision

1. **New roles `ai_engineer` and `data_engineer`.** Titles `AI Engineer` and `Data Engineer`, slugs `ai-engineer` and `data-engineer`, capabilities `ai.integration` and `data.pipeline`, output contracts `ai-integration` and `data-pipeline`, output names `ai_integration` and `data_pipeline`. Role routing stays the GEN-02 path: `metadata.agentRole` for GENESIS tasks only, with case, space and hyphen normalization.
2. **Structured AI integration plan.** `ai-integration` holds model access, features (name, purpose), workflows (name, purpose), guardrails, files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
3. **Structured data pipeline plan.** `data-pipeline` holds schedule, sources (name, type, purpose), transformations (name, purpose), destinations (name, type, purpose), files (path, purpose), tests, assumptions and unresolved questions. Lists are bounded and unknown fields are rejected.
4. **Blueprints, not executed code.** Both outputs are plans for human review, not file contents or test runs. Writing files and running tests needs the sandbox, tool broker and artifact store, which are out of scope here.
5. **Safe relative paths.** File paths in both contracts use a restricted character set and relative project paths only. Both validators reject a `..` path segment (`safe_path`) in file paths, as in GEN-05 and GEN-06.
6. **Deterministic baselines.** With the gateway disabled, both roles read named inputs only (`ai.*`, `data.*`, requirements lists, `project.stack`, approved design summaries `design.architecture` and `design.database`) and never call a model. They mark `mode: deterministic`, `modelCalled: false`, `toolCalled: false`. Missing features, workflows, sources, transformations, destinations, schedule, non-functional requirements or approved requirements become unresolved questions.
7. **Model access goes through the LLM Gateway.** The AI baseline defaults `modelAccess` to `SYNTRA LLM Gateway` and always lists gateway and safety guardrails. It does not generate provider keys or direct provider endpoints. An explicit `ai.model_access` value is copied and flagged for provider-policy review.
8. **LLM path stays behind the gateway.** When enabled, each role prompt goes through the existing gateway; the runtime sets `contractVersion`, `role` and `mode: "llm"` itself and validates the full object. Any other answer becomes `FAILED` with `invalid_role_output` and no model text is copied into the result or error.
9. **Roster install adds the seventh and eighth roles.** `POST /api/workspaces/:workspaceId/genesis/roster/install` installs eight roles by default and accepts `{ "roles": ["ai_engineer", "data_engineer"] }`. Install stays owner/admin-only, idempotent by slug, audited with slugs only, and each new agent starts in `draft`.
10. **Least-privilege tools and no new table or route.** Both agents keep `allow: ["artifacts.read"]` and deny `shell.exec`, `filesystem.write` and `network.request`. Role results stay in `agent_runs.result.metadata.structuredOutput`; no persisted implementation version, review route or migration is added in GEN-07.

## Consequences

- A GENESIS workflow can select active `ai-engineer` and `data-engineer` agents with capabilities `ai.integration` and `data.pipeline` and receive schema-valid plans from the runtime without a model call.
- The baselines are shallow: nothing is invented, so missing inputs show up as empty lists and open questions. They do not generate AI feature code, pipeline code, migrations or test runs.
- Consumers must treat every feature, workflow, source, transformation, destination and file as a candidate that needs review.
- The approved-design gate on planning and execution is still open. So are artifact storage, real file writes, review persistence, notifications and the web UI.
- No database migration is needed for GEN-07.
