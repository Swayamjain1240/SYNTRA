# SYNTRA — Workspaces, Memberships and Roles (CORE-05)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-05 (permission matrix extended in CORE-06 through CORE-11, GEN-01 and AEG-01) |
| Source of truth | `SYNTRA_01` FR-02, NFR-01, NFR-08, §5; ADR 0005 |
| Code | `apps/api/src/workspaces/`, migration `0003_workspaces_roles.sql` |

## What is implemented

| FR-02 item | Status | Note |
|---|---|---|
| Create workspace | Done | Creator becomes `owner` in one transaction; name and slug rules apply |
| List / read workspace | Done | A user sees only workspaces where they have a membership |
| Add member | Done locally | By email of an existing account; no email is sent |
| Assign / change role | Done | Owner and admin rules; last owner cannot be demoted |
| Remove member / leave | Done | Owner/admin rules; any member can leave; last owner cannot leave |
| Email invitation flow | Not yet | Needs an email provider (`SMTP_ENABLED=false`) |
| Workspace delete / archive | Not yet | Audit rows block delete by design; needs a separate review |

## Roles (SRS §5)

| Role | Workspace read | Members read | Update workspace | Manage members |
|---|---|---|---|---|
| `owner` | yes | yes | yes | yes, including admin and owner roles |
| `admin` | yes | yes | yes | yes, for developer, security_analyst, viewer only |
| `developer` | yes | yes | no | no |
| `security_analyst` | yes | yes | no | no |
| `viewer` | yes | yes | no | no |

- Only an owner can grant the `owner` or `admin` role.
- An admin cannot change or remove an owner or another admin.
- The last owner cannot be demoted or removed (`409 last_owner`).

### Agent and runtime permissions

| Permission | Allowed roles | Used by |
|---|---|---|
| `agents.read` | all roles | Agent registry and run list/detail |
| `agents.manage` | `owner`, `admin` | Register agents, add versions, change lifecycle state (CORE-06) |
| `agents.run` | `owner`, `admin`, `developer`, `security_analyst` | Create and cancel agent runs (CORE-07) |
| `tools.read` | all roles | List/read tools and tool execution records in readable divisions (CORE-11) |
| `tools.manage` | `owner`, `admin` | Register tools and change tool lifecycle state (CORE-11) |
| `tools.execute` | `owner`, `admin`, `developer`, `security_analyst` | Execute an active allowlisted tool for a managed division (CORE-11) |
| `artifacts.read` | all roles | List, inspect and download artifacts in readable divisions (CORE-12) |
| `artifacts.manage` | `owner`, `admin`, `developer`, `security_analyst` | Create artifacts in a managed division (CORE-12) |
| `usage.read` | all roles | Read LLM usage and quota status for a workspace (CORE-08) |
| `workflows.read` | all roles | List/read workflows in readable divisions (CORE-09) |
| `workflows.manage` | `owner`, `admin`, `developer`, `security_analyst` | Create, plan, approve, start, pause, resume and cancel workflows (CORE-09) |
| `memory.read` | all roles | Read scoped memory in readable divisions (CORE-09) |
| `memory.write` | `owner`, `admin`, `developer`, `security_analyst` | Create scoped memory records (CORE-09) |
| `commands.read` | all roles | List/read Command Center requests whose divisions are all readable (CORE-10) |
| `commands.manage` | `owner`, `admin`, `developer`, `security_analyst` | Create, plan and approve Command Center requests for managed divisions (CORE-10) |
| `observability.read` | all roles | Read the workspace observability overview and correlation traces (CORE-10) |
| `audit.read` | all roles | Read workspace audit events with optional filters (CORE-10) |
| `notifications.read` | all roles | Read the caller's own notification inbox (CORE-10) |
| `notifications.manage` | all roles | Mark the caller's own notifications read (CORE-10) |
| `projects.read` | all roles | List/read GENESIS projects in the `genesis` division (GEN-01) |
| `projects.manage` | `owner`, `admin`, `developer`, `security_analyst` | Create, configure, update, activate and archive GENESIS projects (GEN-01; `security_analyst` is denied by the division check) |

Division scope for CORE-09: owner/admin manage both divisions; `developer` manages and writes GENESIS only; `security_analyst` manages and writes AEGIS only. Read access: owner/admin/viewer read both divisions; developer reads GENESIS only; security_analyst reads AEGIS only. Helpers `DIVISIONS`, `readDivisionsForRole`, `canReadDivision`, `canManageDivision` are exported with the matrix. The permission matrix lives in `apps/api/src/workspaces/permissions.js`. Viewer is read-only everywhere. CORE-10 adds the same division policy to Command Center requests: a combined command needs both divisions, so it is managed and read by owner/admin (and read by viewer); developer and security_analyst see only single-division commands in their own division. Observability and audit reads apply the same readable divisions; notifications are caller-owned. GEN-01 uses the same division policy for GENESIS projects: owner/admin/developer manage and read; viewer reads only; security_analyst is AEGIS-only and gets `403 forbidden` on GENESIS project routes. CORE-11 uses the same division policy for tools: all roles read tools and executions in their readable divisions; owner/admin manage tools; owner/admin/developer/security_analyst execute tools for managed divisions; viewer is read-only. CORE-12 uses the same division policy for artifacts: all roles list, inspect and download artifacts in their readable divisions; owner/admin/developer/security_analyst create artifacts in managed divisions; viewer is read-only.

## HTTP endpoints

All routes need `Authorization: Bearer <accessToken>`. A user must be a member of the workspace.

| Method | Path | Permission | Success | Errors |
|---|---|---|---|---|
| POST | `/api/workspaces` | any authenticated user | `201` `{ workspace }` (role `owner`) | `400 invalid_name`, `invalid_slug`; `409 slug_taken` |
| GET | `/api/workspaces` | authenticated user | `200` `{ workspaces }` (own memberships only) | `401 unauthorized` |
| GET | `/api/workspaces/:workspaceId` | member | `200` `{ workspace }` | `404 workspace_not_found` |
| PATCH | `/api/workspaces/:workspaceId` | owner, admin | `200` `{ workspace }` | `400 invalid_name`; `403 forbidden`; `404 workspace_not_found` |
| GET | `/api/workspaces/:workspaceId/members` | member | `200` `{ members }` | `404 workspace_not_found` |
| POST | `/api/workspaces/:workspaceId/members` | owner, admin | `201` `{ member }` | `400 invalid_email`, `invalid_role`; `403 forbidden`; `404 workspace_not_found`, `user_not_found`; `409 already_member` |
| PATCH | `/api/workspaces/:workspaceId/members/:userId` | owner; admin for non-admin targets | `200` `{ member }` | `400 invalid_role`; `403 forbidden`; `404 workspace_not_found`, `member_not_found`; `409 last_owner` |
| DELETE | `/api/workspaces/:workspaceId/members/:userId` | owner/admin for others; self for leave | `204` | `403 forbidden`; `404 workspace_not_found`, `member_not_found`; `409 last_owner` |

Common errors: `401 unauthorized`, `400 invalid_json`, `413 payload_too_large`, `500 internal_error` (no details in the body).

Workspace object: `{ id, name, slug, role, createdAt, updatedAt }`. Member object: `{ userId, email, displayName, role, createdAt, updatedAt }`. Password hashes and tokens are never in a response.

## Membership checks

- `getForUser` and `listForUser` join `workspace_members` on `user_id`; a user cannot read a workspace without a membership row.
- `updateName` and `listMembers` also require the acting member in the same SQL statement.
- Member add, role change and remove run in one transaction with `SELECT ... FOR UPDATE` on the workspace row. This serialises role changes per workspace, so the last-owner count stays correct.
- A non-member receives `404 workspace_not_found` on every workspace route. A member without the right role receives `403 forbidden`.
- Role changes apply on the next request; roles are not stored in the access token.

## Data model (migration 0003)

- `workspace_members`: adds `updated_at` with trigger `workspace_members_set_updated_at`; role check becomes `owner`, `admin`, `developer`, `security_analyst`, `viewer`; existing `member` rows become `developer`; index `(workspace_id, role)`.
- `workspaces` (from 0001): `name` 1–120; unique lower-case `slug` 2–63; `updated_at` trigger.

## Audit events

Division `core`; `workspace_id` is set for workspace events when the workspace exists. No email, password, token or hash is written.

| Action | Outcomes | Metadata |
|---|---|---|
| `workspace.create` | ok | none |
| `workspace.update` | ok | none |
| `workspace.member_add` | ok; denied | `{ role }`; reason |
| `workspace.member_role_change` | ok; denied | `{ role }`; reason (`insufficient_role`, `last_owner`, ...) |
| `workspace.member_remove` | ok; denied | `{ self, role }`; reason |
| `workspace.access` | denied | reason `not_member` or `insufficient_role` |

## Security notes and limits

- Workspace enumeration through workspace routes is limited: non-members get the same `404` for missing and forbidden workspaces.
- `404 user_not_found` when adding a member reveals whether an email has an account. Accepted for local use, same as the CORE-04 email-enumeration risk; generic responses are a follow-up.
- CORE-14 adds an Origin allowlist check on state-changing requests and per-IP rate limits (separate auth bucket). CORS headers for separate origins and CSRF tokens are still not built. Do not expose the API outside localhost. See `docs/architecture/security-hardening.md`.
- No workspace delete or archive route exists yet. Audit rows use `ON DELETE RESTRICT`, so delete needs a reviewed retention design.
- Role permissions are code constants, not database rows. Any change needs code and tests; a policy table can replace this later if roles become configurable.

## How to call it locally

```bash
# Register or login and keep the access token in ACCESS (use test accounts only).
curl -s -H 'content-type: application/json' \
  -d '{"email":"demo@example.test","password":"correct-horse-battery"}' \
  http://127.0.0.1:4000/api/auth/register

ACCESS='<paste accessToken>'
curl -s -H "authorization: Bearer $ACCESS" -H 'content-type: application/json' \
  -d '{"name":"Demo Workspace"}' http://127.0.0.1:4000/api/workspaces
curl -s -H "authorization: Bearer $ACCESS" http://127.0.0.1:4000/api/workspaces
```

Never paste a real account token into a shared log or chat.

## Checks

```bash
npm test                             # unit tests: permissions, workspace routes, auth
npm run db:migrate                   # applies 0003 to the local syntra database
npm run test:integration:workspaces  # live test on scratch DB syntra_workspaces_test (created and dropped)
```

The integration test covers migration 0003, workspace creation and validation, listing, member add/remove, role permissions for each role, last-owner protection, leave, cross-workspace denial and audit metadata.
