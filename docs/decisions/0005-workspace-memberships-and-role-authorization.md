# ADR 0005 — Workspace Memberships and Role Authorization

| Field | Value |
|---|---|
| Date | 2026-12-24 |
| Status | Accepted for Phase 1 / CORE-05 |
| Related | FR-02, NFR-01, NFR-08; `docs/source/SYNTRA_01_Requirements_Specification_v1.1.pdf` §5, §6, §9; ADR 0003, ADR 0004; `docs/architecture/workspaces.md` |

## Context

- FR-02 requires create/join workspaces, invite members and assign roles.
- The SRS (§5) role model is: Owner, Admin, Developer, Security Analyst, Viewer. Authorization combines role-based access control with resource-level checks.
- Migration 0001 created `workspaces` and `workspace_members` with a placeholder role `member` and the note "CORE-05 extends roles and permissions".
- CORE-04 provides authenticated users (`req.user`, Bearer access token) and append-only `audit_events`.
- Local `.env` has `SMTP_ENABLED=false`; email delivery is deferred by the SRS (§11). Email invitations that send messages are not possible yet.

## Decision

1. **Migration 0003:** add `workspace_members.updated_at` (trigger `set_updated_at`), change the role check to `owner`, `admin`, `developer`, `security_analyst`, `viewer`, and map the placeholder `member` rows to `developer` before the check changes. Add index (`workspace_id`, `role`). 0001 is not edited.
2. **Roles and permissions:** the role names match SRS §5. The permission matrix lives in `apps/api/src/workspaces/permissions.js`:
   - `workspace.read` and `members.read`: every role.
   - `workspace.update` (name) and `members.manage`: owner and admin.
   - Owner can grant any role, including admin and owner. Admin can grant only developer, security_analyst and viewer.
   - Owner can manage any member. Admin can manage only developer, security_analyst and viewer.
3. **Membership enforcement:** every workspace-scoped query includes a join or `EXISTS` on `workspace_members` for the acting user. Mutations check membership and role inside one transaction with a `FOR UPDATE` lock on the workspace row. A non-member gets `404 workspace_not_found` (no workspace enumeration). A member without the needed role gets `403 forbidden`.
4. **Last owner:** a workspace must keep at least one owner. Demoting or removing the last owner returns `409 last_owner`. Any member can leave a workspace (`DELETE` their own membership) unless they are the last owner.
5. **Create workspace:** name 1–120 characters; slug optional, lower-case form `^[a-z0-9][a-z0-9-]{1,62}$`. If no slug is given, it is derived from the name. A duplicate slug returns `409 slug_taken`. The creator becomes `owner` in the same transaction.
6. **Add member (local invite):** an owner or admin adds an existing account by email with a role. The account must exist (`404 user_not_found`); a duplicate membership returns `409 already_member`. Email delivery and invitation tokens are deferred with the email phase.
7. **HTTP API:** routes under `/api/workspaces` need a Bearer access token (shared middleware `apps/api/src/auth/require-auth.js`). JSON error bodies use stable codes only. No password hash, token or SQL text is returned.
8. **Audit:** `workspace.create`, `workspace.update`, `workspace.member_add`, `workspace.member_role_change`, `workspace.member_remove` and denied `workspace.access` write to `audit_events` in division `core`. `metadata` holds only a short reason, role or self flag. No email, password, token or hash is written. Audit failure logs a fixed message and does not block the request.
9. **Workspace delete:** not built in CORE-05. Audit rows use `ON DELETE RESTRICT` and history must stay intact; a delete or archive flow needs a separate review.

## Consequences

- FR-02 is partly delivered: create workspace, list own workspaces, add members, assign roles, remove members, leave workspace and read/update workspace are done. Email invitations and join-by-link are not built.
- Every future workspace-owned resource must filter by `workspace_id` and check membership the same way. Resource-level project and investigation checks come with their phases (FR-04, FR-05).
- Role changes take effect on the next request because membership is read from the database, not from the token.
- `user_not_found` on add-member reveals whether an email has an account. This matches the accepted local-only enumeration risk from CORE-04 and is recorded as a follow-up.
