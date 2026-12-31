# ADR 0032 — Tool Registry and Controlled Execution Broker (CORE-11)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-31 |
| Scope | Phase 1 / CORE-11 (roadmap P4 tool registry and execution records) |
| Related | ADR 0005, ADR 0006, ADR 0007, ADR 0009, ADR 0022 |

## Context

`SYNTRA_01` FR-09 says tool calls must check identity, scope, policy, resource limits and approval requirements before each call. FR-17 requires audit rows for tool executions, and NFR-05 requires correlation of workflow, task, agent run and tool execution. `SYNTRA_02` §6 names a Tool Registry and execution broker for controlled tool calls, and P4 includes the tool registry and execution records. `SYNTRA_04` §14 forbids any agent tool call that bypasses the Tool Broker and permission policy, and forbids unbounded tool execution. The project also has no sandbox manager yet, so no shell, filesystem or network tool can run safely.

## Decision

1. **Add a workspace-scoped tool registry.** Migration `0014_tool_registry.sql` creates `tools` with a name key that matches the existing `agent-permission-profile` tool name pattern, a division, a handler key, `requires_approval`, bounded input/output/timeout limits and the existing lifecycle states `draft`, `active`, `disabled`, `retired`. Names are unique per workspace.
2. **Use an explicit handler allowlist with pure local handlers.** `apps/api/src/tools/handlers.js` exports `TOOL_HANDLERS` with `core.echo`, `core.text.keywords` and `core.text.summary`. Registration rejects any handler not in the map. Handlers take a strict input object and return a bounded object. They have no network, shell, filesystem, environment, database or provider access.
3. **Add an append-only execution ledger.** Migration `0014` creates `tool_executions` with tool name and division snapshots, agent and optional workflow, task, run and approval identifiers, a correlation id, status, input byte count and key names only, optional successful output, output byte count, duration and error code. A trigger rejects UPDATE and DELETE. Raw input is not stored.
4. **Make the broker the only tool-call path.** `POST /api/workspaces/:workspaceId/tools/:toolId/execute` checks the request envelope, workspace membership, `tools.execute` permission, division management, active tool, active agent in the same division, agent `toolPermissions` deny then allow lists, input size, optional correlation references, approval when required, handler input, timeout and output size. Every failure after the tool lookup writes an execution row and an audit row; failures map to stable error codes with no internal details.
5. **Reuse existing roles and division rules.** Add `tools.read` (all roles), `tools.manage` (owner, admin) and `tools.execute` (owner, admin, developer, security_analyst, with division checks). Read visibility follows the existing read-division policy. Viewer is read-only.
6. **Use workflow approvals for approval-required tools.** A call to a tool with `requires_approval` needs `workflowId` and `approvalId` for an `APPROVED` `workflow_approvals` row in the same workspace, workflow and division. The broker never creates or decides approvals.
7. **Audit without payload content.** Audit events are `tool.register`, `tool.status_change`, `tool.execute` and `tool.access`. Metadata holds names, identifiers, state and error code only; it never holds input or output text. Tool events use the tool division.
8. **Keep scope bounded.** No shell, Git, file write, network, external integration, model provider, sandbox, UI, Python runtime change, contract schema change, automatic retry, idempotency replay, call budget, tool versioning or agent tool-calling integration is added in CORE-11.

## Consequences

- The control plane now has a persisted tool registry and a policy-checked broker with execution records and audit rows. Tests cover unit policy paths, route mapping and a live scratch-database run with roles, allowlists, cross-user and cross-division isolation, approvals, audit rows and append-only enforcement.
- `verify-tools.sh` checks the migration, handler allowlist, permissions, policy codes, wiring, unsafe code patterns and audit metadata lines; CI runs it.
- Tool definitions are not versioned yet and executions are synchronous single attempts. Add versioning, idempotency and bounded per-workspace or per-workflow call budgets before agents can call tools in loops.
- The broker must remain the only path for future agent tool calls. Real GENESIS and AEGIS tools must wait for the sandbox manager and artifact service and must add their handlers to this allowlist with their own policy review.
- Migration 0014 is applied by `npm run db:migrate` on the main local DB only when the project owner runs it. The integration test uses its own scratch database and does not change the main database.
