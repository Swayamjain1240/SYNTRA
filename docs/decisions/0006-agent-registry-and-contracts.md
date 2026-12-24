# ADR 0006 — Agent Registry and Agent Contracts

| Field | Value |
|---|---|
| Date | 2026-12-24 |
| Status | Accepted for Phase 1 / CORE-06 |
| Related | FR-06, FR-08, NFR-01, NFR-08; `SYNTRA_01` §6; `SYNTRA_02` §4, §5, §6, P4; `SYNTRA_03` §8; ADR 0003, ADR 0005; `docs/architecture/agent-registry.md`; `docs/architecture/agent-contracts.md` |

## Context

- FR-06 requires an Agent Registry to inspect agent capabilities, versions, status and permission profiles.
- FR-08 requires agents to receive schema-validated inputs and return structured outputs, status, artifact references and metadata.
- PDF 02 §6 lists the registry fields: role, capabilities, version, model policy, tool permissions and lifecycle state. PDF 02 P4 names the agent foundation: registry, base agent contract, LLM gateway, tool registry and execution records.
- PDF 02 §5 says the initial release uses a small working team in each division; the full 18 GENESIS + 15 AEGIS roster is a later expansion.
- PDF 03 §8 defines agent run states: `CREATED → ACTIVE → SUCCEEDED / FAILED / TIMED_OUT / CANCELLED`.
- CORE-05 provides workspace membership, the role set and permission checks. CORE-06 adds registry permissions on top.
- `packages/contracts` was a placeholder created in CORE-01; no real schemas existed yet.

## Decision

1. **Migration 0004:** add workspace-scoped `agents` and `agent_versions` tables. `agents` holds identity, division (`genesis`/`aegis`), role, description and `lifecycle_state` (`draft`, `active`, `disabled`, `retired`). `agent_versions` holds semver `version`, `contract_version`, `capabilities`, `model_policy`, `tool_permissions`, `changelog` and the creating user. Composite foreign key `(workspace_id, agent_id)` keeps versions inside the agent's workspace. `agent_versions` rejects UPDATE with a trigger; versions are immutable history.
2. **Roles and permissions:** extend the workspace permission matrix with `agents.read` (all roles) and `agents.manage` (owner and admin). Every agent route requires a Bearer token and checks workspace membership. A non-member gets `404 workspace_not_found`; a member without `agents.manage` gets `403 forbidden`; an agent outside the workspace gets `404 agent_not_found`.
3. **Registry API:** under `/api/workspaces/:workspaceId/agents`: list (optional `division` and `lifecycleState` filters), read one with full version history, register an agent with its first version, add a new version, and change lifecycle state. List returns summaries with `currentVersion`; detail returns all versions. Current version is the newest version row.
4. **Contracts package:** create `@syntra/contracts` `0.1.0` with version `1.0` JSON Schema draft 2020-12 documents in `packages/contracts/schemas/v1/` for `agent-task`, `agent-result` and `agent-permission-profile`. Add a small dependency-free subset validator in `src/validate.js` (no new external package). Strict schemas reject unknown fields and limit sizes. Extra rules: `FAILED` and `TIMED_OUT` results require `error`; `toolPermissions.allow` and `deny` must not overlap. Validation returns path and rule only, not data values.
5. **Contract versions:** `SUPPORTED_CONTRACT_VERSIONS` is `['1.0']`. Registry versions store `contract_version`; the API defaults it to `1.0` and rejects unsupported values with `400 unsupported_contract_version`. New contract versions need new schema files and a new entry in the supported list.
6. **Input validation:** agent name, slug, division, role, description, semver version, changelog and permission profile are validated before any write. Permission profiles are checked with `validatePermissionProfile`; a failure returns `400 invalid_permission_profile`. Duplicate slug returns `409 slug_taken`; duplicate version returns `409 version_taken`.
7. **Audit:** `agent.register`, `agent.version_add`, `agent.status_change` and denied `agent.access` write to `audit_events` in division `core`. `metadata` holds only role/version/reason/state values. No email, password, token or hash is written. Audit failure logs a fixed message and does not block the request.
8. **Deferred:** no agent execution runtime, no LLM call, no tool execution, no task or result persistence, no built-in initial roster seeding and no agent delete. Agents are registered by a workspace owner or admin through the API for now. CORE-07 adds runtime and background jobs; CORE-08 adds the LLM gateway; CORE-09 adds workflows. The full roster expansion stays later per PDF 02 §5.

## Consequences

- FR-06 is delivered for registered agents: capabilities, versions, lifecycle status and permission profiles can be inspected through the workspace API.
- FR-08 has versioned input/output contracts ready, but enforcement runs in the runtime (CORE-07). The runtime must validate tasks and results with `@syntra/contracts` before accepting them.
- The registry is workspace-scoped and follows CORE-05 authorization rules. Cross-workspace access is denied and audited.
- `agents` and `agent_versions` are durable PostgreSQL rows; JSONB profiles use database type checks plus API validation against the contract.
- Initial roster seeding and the full GENESIS/AEGIS roster remain open. Local-only security posture and carried follow-ups stay tracked.
