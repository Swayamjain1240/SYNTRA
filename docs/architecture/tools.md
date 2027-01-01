# SYNTRA — Tool Registry and Execution Broker (CORE-11)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-11, extended in Phase 2 / P2-02 |
| Source of truth | `SYNTRA_01` FR-09, FR-10, FR-17, NFR-05, §10; `SYNTRA_02` §6, P4; `SYNTRA_03` §8; `SYNTRA_04` §6, §8, §14; ADR 0032, ADR 0040 |
| Code | `apps/api/src/tools/`, `apps/api/src/sandbox/`, migration `0014_tool_registry.sql`, migration `0019_genesis_project_tools.sql` |

## Purpose

The tool registry stores workspace-scoped tool definitions. The execution broker is the only path for a tool call. Before each call it checks the caller role, division scope, tool state, agent identity and allowlist, input size, correlation links, approval and output limit. Every call attempt after the tool lookup is stored in `tool_executions` and `audit_events`.

P2-02 adds project-scoped GENESIS handlers for project file list/read/write, allowlisted terminal commands, Git status/diff/commit and test/static/dependency checks. These handlers run only inside the isolated project sandbox (`docs/architecture/genesis-tools.md`, ADR 0040); they do not touch host files or the network. AEGIS tools, automatic agent tool calling and workflow integration are later work.

## Handler allowlist

`apps/api/src/tools/handlers.js` is the allowlist. A tool definition must name one handler from `TOOL_HANDLERS`; an unknown or non-function handler fails registration with `400 invalid_handler`. Handlers are pure functions with strict input shapes; unknown input keys are rejected.

| Handler | Input | Output | Notes |
|---|---|---|---|
| `core.echo` | `{ text }` string, 1–4000 chars | `{ text }` | Returns the same text; useful for broker and approval tests |
| `core.text.keywords` | `{ text (1–8000), limit? (1–20, default 8) }` | `{ keywords: string[], wordCount }` | Lower-case words of 3+ chars, stop words removed, count desc then name asc |
| `core.text.summary` | `{ text (1–8000), maxSentences? (1–5, default 3) }` | `{ summary (max 600 chars), sentenceCount }` | Takes the first sentences of the supplied text |
| `genesis.project.*` | See `docs/architecture/genesis-tools.md` | Sandbox result | Ten project handlers; GENESIS-only, project-scoped, approval rules and isolated container sandbox |

Core handlers read no environment, filesystem, database, network or request context. P2-02 project handlers send one bounded operation to the project sandbox with the validated `workspaceId` and `projectId`; see `docs/architecture/genesis-tools.md` for their schemas, approval rules, path boundary, command allowlist and limits. Tool input is passed only to the selected handler and is not stored in the execution row or audit row.

## Data model (migration 0014)

### `tools`

| Column | Rule |
|---|---|
| `id`, `workspace_id` | UUID; workspace cascade on delete |
| `name` | Tool key matching `^[a-z0-9][a-z0-9._:-]{0,119}$`; unique per workspace; this is the name used in agent `toolPermissions` |
| `description` | Optional, max 1000 chars |
| `division` | `genesis` or `aegis` |
| `handler` | Handler allowlist key; pattern checked in SQL and allowlist checked in the service |
| `requires_approval` | Boolean, default false |
| `max_input_bytes` | 1–16384, default 4096 |
| `max_output_bytes` | 1–16384, default 4096 |
| `timeout_ms` | 1–5000, default 1000 |
| `lifecycle_state` | `draft` → `active` / `disabled` / `retired`; new tools start `draft` |

### `tool_executions`

- Append-only: trigger `tool_executions_no_update` rejects UPDATE and DELETE.
- Each row stores `workspace_id`, `tool_id`, `tool_name` snapshot, `division`, `agent_id`, `agent_version_id`, `actor_user_id`, optional `workflow_id`, `task_id`, `run_id`, `approval_id`, `correlation_id`, `status`, `input_bytes`, `input_keys` (top-level keys only, max 50), optional `output` JSON, `output_bytes`, `duration_ms`, `error_code` and `created_at`.
- Raw input is never stored. Output is stored only for successful calls; the list route omits output and the detail route returns it.
- `status` is `SUCCEEDED`, `FAILED`, `TIMED_OUT` or `DENIED`. Denied policy calls are recorded with `DENIED` and their error code.
- The tool foreign key is `(workspace_id, tool_id)` → `tools (workspace_id, id)` with `ON DELETE RESTRICT`. Agent references are snapshots without a delete cascade so a denied call for an unknown agent can still be recorded.

## Broker policy order

`POST /api/workspaces/:workspaceId/tools/:toolId/execute` runs these checks in order. Once the tool row exists, every failure stores a `tool_executions` row and an audit row.

| Step | Check | Denial code (HTTP) | Execution status / audit outcome |
|---|---|---|---|
| 1 | Request envelope: `agentId` UUID, `input` plain object, optional context UUIDs, `correlationId` 1–120 | `invalid_agent`, `invalid_input`, `invalid_workflow`, `invalid_task`, `invalid_run`, `invalid_approval`, `invalid_correlation_id` (400) | Not recorded (bad request shape) |
| 2 | Workspace membership | `workspace_not_found` (404) | Audit only (`reason: not_member`) |
| 3 | Tool exists in the workspace | `tool_not_found` (404) | Audit only (`reason: tool_not_found`) |
| 4 | Caller role has `tools.execute` | `forbidden` (403) | `DENIED` / denied |
| 5 | Caller role manages the tool division (`owner`/`admin` both; `developer` GENESIS; `security_analyst` AEGIS) | `forbidden` (403) | `DENIED` / denied |
| 6 | Tool is `active` | `tool_not_active` (409) | `DENIED` / denied |
| 7 | Agent exists, is `active`, and has the same division as the tool | `agent_not_found` (404), `agent_not_active` (409), `agent_division_mismatch` (403) | `DENIED` / denied |
| 8 | Tool name is on the agent version `toolPermissions.deny` list, then on the `allow` list | `tool_denied_by_policy` or `tool_not_allowlisted` (403) | `DENIED` / denied |
| 9 | Serialized input bytes are within `max_input_bytes` and the 16,384-byte hard cap | `input_too_large` (413) | `DENIED` / denied |
| 10 | Context links are valid: workflow exists in the workspace and matches the tool division; task exists, belongs to the same workflow and assigned agent; run exists, belongs to the same workflow, task, agent and division | `invalid_workflow`, `invalid_task`, `invalid_run`, `invalid_approval` (400) | `DENIED` / denied |
| 11 | Approval: a tool with `requires_approval` needs `workflowId` + `approvalId`; the approval must be `APPROVED` in the same workspace, workflow and division | `approval_required` (409), `approval_not_approved` (409) | `DENIED` / denied |
| 12 | Handler exists in the allowlist | `tool_failed` (500) | `FAILED` / error |
| 13 | Handler input shape and values | `invalid_input` (400) | `FAILED` / error |
| 14 | Handler finishes within `timeout_ms` | `tool_timeout` (504) | `TIMED_OUT` / error |
| 15 | Handler returns a plain object and serialized output is within `max_output_bytes` and the 16,384-byte hard cap | `tool_failed` (500) or `output_too_large` (500) | `FAILED` / error |

Handler exceptions are mapped to `tool_failed` without the exception text. A successful call stores the execution with status `SUCCEEDED` and returns `200 { execution }` with `output`.

## HTTP endpoints

All routes are under `/api/workspaces/:workspaceId/tools` and need a Bearer token and workspace membership. Non-members get `404 workspace_not_found`.

| Method | Path | Permission | Success | Main errors |
|---|---|---|---|---|
| GET | `/` | member (`tools.read`) | `200 { tools }`; filters `?division=&lifecycleState=` | `400 invalid_division/invalid_lifecycle_state`; `403 forbidden` for a division the role cannot read |
| POST | `/` | owner/admin (`tools.manage`) for the tool division | `201 { tool }` | `400 invalid_name/invalid_description/invalid_division/invalid_handler/invalid_requires_approval/invalid_max_input_bytes/invalid_max_output_bytes/invalid_timeout_ms`; `403 forbidden`; `409 name_taken` |
| GET | `/:toolId` | member (`tools.read`) + readable division | `200 { tool }` | `403 forbidden`; `404 tool_not_found` |
| PATCH | `/:toolId/status` | owner/admin (`tools.manage`) for the tool division | `200 { tool }` | `400 invalid_lifecycle_state`; `403 forbidden`; `404 tool_not_found` |
| POST | `/:toolId/execute` | `tools.execute` for the tool division | `200 { execution }` with `output` | See policy table; `401`, `400 invalid_json`, `413 payload_too_large`, `500 internal_error` are common |
| GET | `/executions` | member (`tools.read`) in readable divisions | `200 { executions }` without `output`; filters `?toolId=&status=&limit=` (limit 1–100, default 50) | `400 invalid_tool/invalid_status/invalid_limit` |
| GET | `/executions/:executionId` | member (`tools.read`) + readable division | `200 { execution }` with `output` | `403 forbidden`; `404 execution_not_found` |

Tool object: `{ id, name, description, division, handler, requiresApproval, limits: { maxInputBytes, maxOutputBytes, timeoutMs }, lifecycleState, createdAt, updatedAt }`.

Execution object: `{ id, toolId, toolName, division, status, agentId, agentVersionId, actorUserId, workflowId, taskId, runId, approvalId, correlationId, inputBytes, outputBytes, durationMs, error: { code } | null, createdAt }`. The detail and successful execute responses also include `output`.

`GET /` and `GET /executions` filter by readable divisions: owner/admin/viewer read both; `developer` reads GENESIS only; `security_analyst` reads AEGIS only. A specific tool or execution in an unreadable division returns `403 forbidden`. Viewer reads but cannot execute.

## Roles and permissions

| Permission | Roles | Use |
|---|---|---|
| `tools.read` | all roles | List/read tools and execution records in readable divisions |
| `tools.manage` | `owner`, `admin` | Register tools and change lifecycle state |
| `tools.execute` | `owner`, `admin`, `developer`, `security_analyst` | Run a tool call for a managed division |

Division rules use the existing `canReadDivision`, `canManageDivision`, `readDivisionsForRole` helpers in `apps/api/src/workspaces/permissions.js`. `developer` manages and executes GENESIS tools only; `security_analyst` manages and executes AEGIS tools only.

## Approval rule

A tool with `requiresApproval: true` needs an explicit approval reference on the call: `workflowId` and `approvalId` of a `workflow_approvals` row with status `APPROVED` in the same workspace, workflow and division. The broker does not create or decide approvals. Approval decisions use the existing workflow approval routes and rules (CORE-09). A PENDING or REJECTED approval is refused with `approval_not_approved`.

## Audit events

Audit rows never include tool input or output text. `tool.execute` metadata is `{ toolName, agentId, status, errorCode }`.

| Action | Outcomes | Resource type | Metadata |
|---|---|---|---|
| `tool.register` | ok; denied | `tool` or `workspace` | `{ name, division, handler }`; denied: `{ reason }` |
| `tool.status_change` | ok; denied | `tool` or `workspace` | `{ name, from, to }`; denied: `{ reason }` |
| `tool.execute` | ok; denied; error | `tool` or `workspace` | `{ toolName, agentId, status, errorCode }`; unknown tool/workspace: `{ reason }` |
| `tool.access` | denied | `workspace`, `tool` or `tool_execution` | `{ reason }` |

Division is `genesis` or `aegis` for tool events; access denials use the default `core` division. Denials caused by a non-member or unknown workspace or tool record only the audit row because no safe tool/execution row exists.

## Correlation and traceability

- `correlationId` is optional on execute and defaults to a random UUID. It is stored on the execution row and in the response.
- `workflowId`, `taskId`, `runId` and `approvalId` are optional UUIDs. When supplied they must exist in the same workspace and be consistent with each other and the agent/division. They are stored on the execution row.
- NFR-05 links an execution to a workflow, task, agent run and approval. Correlation traces from the observability module remain the existing request-level trace.

## Security notes and limits

- Core handlers have no shell, filesystem, network, provider, environment or dynamic code access in `apps/api/src/tools`; `verify-tools.sh` checks this statically. Project handlers call only the isolated sandbox runner in `apps/api/src/sandbox/`; `verify-genesis-tools.sh` checks its policy.
- Tool names are unique per workspace across divisions. A tool definition is not versioned in this baseline; changes are lifecycle state only. Add versioning before tool semantics change in place.
- Each execution is a single synchronous attempt with one input-size check, one timeout and one output-size check. There is no automatic retry, idempotency-key replay or per-workspace call budget yet. Add bounded budgets and idempotency before agents call tools automatically in a loop.
- No agent runtime, Python runtime or orchestrator calls the broker yet. Agent plans do not execute tools. When agent tool calling is added, every call must go through this broker; no direct tool path may bypass it (PDF 04 §14).
- No UI exists for tools or execution history; reads use the API.
- Project tools exist in P2-02 but no workflow, Python runtime or agent calls them automatically yet; project bootstrap, artifact capture and UI display stay in P2-03. No AEGIS evidence analysis tool exists in the broker.
- `requiresApproval` checks one approved workflow approval. Per-call approval binding to a specific tool, input hash or scope is not stored; a future change can add that binding if needed.

## Local check

```bash
npm run test:integration:tools   # live registry/broker test; scratch DB syntra_tools_test, dropped after
npm run verify:tools             # static policy and wiring checks
```

No main local database migration is applied by the integration test. To use the API locally, run `npm run db:migrate` to apply migration 0014, start the API, then register an active agent and an active tool before calling execute.
