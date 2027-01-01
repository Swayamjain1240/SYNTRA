// PostgreSQL persistence for workspaces and memberships (CORE-05).
// Every workspace-scoped query checks membership of the acting user.
// Role changes run in a transaction with a workspace row lock.

import { canAssignRole, canManageTarget, hasPermission } from './permissions.js';

function workspaceRow(row) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    role: row.role,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function rollback(client) {
  await client.query('ROLLBACK');
}

export function createWorkspaceStore(pool) {
  return {
    async createWorkspace({ name, slug, ownerId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query(
          `INSERT INTO workspaces (name, slug) VALUES ($1, $2)
           RETURNING id, name, slug, created_at, updated_at`,
          [name, slug],
        );
        await client.query(
          "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')",
          [ws.rows[0].id, ownerId],
        );
        await client.query('COMMIT');
        return { ...ws.rows[0], role: 'owner' };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async listForUser(userId) {
      const res = await pool.query(
        `SELECT w.id, w.name, w.slug, w.created_at, w.updated_at, m.role
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.user_id = $1
         ORDER BY w.created_at, w.id`,
        [userId],
      );
      return res.rows.map(workspaceRow);
    },

    async getForUser(workspaceId, userId) {
      const res = await pool.query(
        `SELECT w.id, w.name, w.slug, w.created_at, w.updated_at, m.role
         FROM workspace_members m
         JOIN workspaces w ON w.id = m.workspace_id
         WHERE m.workspace_id = $1 AND m.user_id = $2`,
        [workspaceId, userId],
      );
      return res.rows[0] ? workspaceRow(res.rows[0]) : null;
    },

    async updateName({ workspaceId, actorId, name }) {
      const res = await pool.query(
        `WITH actor AS (
           SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2
         ), updated AS (
           UPDATE workspaces w SET name = $3
           WHERE w.id = $1 AND EXISTS (
             SELECT 1 FROM actor WHERE actor.role IN ('owner', 'admin')
           )
           RETURNING w.id, w.name, w.slug, w.created_at, w.updated_at
         )
         SELECT updated.*, actor.role FROM updated CROSS JOIN actor`,
        [workspaceId, actorId, name],
      );
      if (res.rows[0]) return { status: 'updated', workspace: workspaceRow(res.rows[0]) };
      const member = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, actorId],
      );
      if (!member.rowCount) return { status: 'not_member' };
      return { status: hasPermission(member.rows[0].role, 'workspace.update') ? 'not_member' : 'forbidden' };
    },

    async listMembers({ workspaceId, actorId }) {
      const res = await pool.query(
        `SELECT u.id AS user_id, u.email, u.display_name, m.role, m.created_at, m.updated_at
         FROM workspace_members actor
         JOIN workspace_members m ON m.workspace_id = actor.workspace_id
         JOIN users u ON u.id = m.user_id
         WHERE actor.workspace_id = $1 AND actor.user_id = $2
         ORDER BY m.created_at, u.id`,
        [workspaceId, actorId],
      );
      return res.rows;
    },

    async addMember({ workspaceId, actorId, email, role }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
        if (!ws.rowCount) {
          await rollback(client);
          return { status: 'workspace_not_found' };
        }
        const actor = await client.query(
          'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
          [workspaceId, actorId],
        );
        if (!actor.rowCount) {
          await rollback(client);
          return { status: 'not_member' };
        }
        const actorRole = actor.rows[0].role;
        if (!hasPermission(actorRole, 'members.manage') || !canAssignRole(actorRole, role)) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const user = await client.query('SELECT id, email, display_name FROM users WHERE email = $1', [email]);
        if (!user.rowCount) {
          await rollback(client);
          return { status: 'user_not_found' };
        }
        const inserted = await client.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)
           ON CONFLICT (workspace_id, user_id) DO NOTHING
           RETURNING role, created_at, updated_at`,
          [workspaceId, user.rows[0].id, role],
        );
        if (!inserted.rowCount) {
          await rollback(client);
          return { status: 'already_member' };
        }
        await client.query('COMMIT');
        return {
          status: 'ok',
          member: {
            user_id: user.rows[0].id,
            email: user.rows[0].email,
            display_name: user.rows[0].display_name,
            ...inserted.rows[0],
          },
        };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async updateMemberRole({ workspaceId, actorId, targetUserId, role }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
        if (!ws.rowCount) {
          await rollback(client);
          return { status: 'workspace_not_found' };
        }
        const actor = await client.query(
          'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
          [workspaceId, actorId],
        );
        if (!actor.rowCount) {
          await rollback(client);
          return { status: 'not_member' };
        }
        const actorRole = actor.rows[0].role;
        if (!hasPermission(actorRole, 'members.manage')) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const target = await client.query(
          `SELECT m.role, u.email, u.display_name
           FROM workspace_members m JOIN users u ON u.id = m.user_id
           WHERE m.workspace_id = $1 AND m.user_id = $2
           FOR UPDATE OF m`,
          [workspaceId, targetUserId],
        );
        if (!target.rowCount) {
          await rollback(client);
          return { status: 'member_not_found' };
        }
        const targetRole = target.rows[0].role;
        if (!canManageTarget(actorRole, targetRole) || !canAssignRole(actorRole, role)) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        if (targetRole === 'owner' && role !== 'owner') {
          const owners = await client.query(
            "SELECT count(*)::int AS n FROM workspace_members WHERE workspace_id = $1 AND role = 'owner'",
            [workspaceId],
          );
          if (owners.rows[0].n <= 1) {
            await rollback(client);
            return { status: 'last_owner' };
          }
        }
        const updated = await client.query(
          `UPDATE workspace_members SET role = $3
           WHERE workspace_id = $1 AND user_id = $2
           RETURNING role, created_at, updated_at`,
          [workspaceId, targetUserId, role],
        );
        await client.query('COMMIT');
        return {
          status: 'ok',
          member: {
            user_id: targetUserId,
            email: target.rows[0].email,
            display_name: target.rows[0].display_name,
            ...updated.rows[0],
          },
        };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async removeMember({ workspaceId, actorId, targetUserId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
        if (!ws.rowCount) {
          await rollback(client);
          return { status: 'workspace_not_found' };
        }
        const actor = await client.query(
          'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
          [workspaceId, actorId],
        );
        if (!actor.rowCount) {
          await rollback(client);
          return { status: 'not_member' };
        }
        const actorRole = actor.rows[0].role;
        const target = await client.query(
          `SELECT role FROM workspace_members
           WHERE workspace_id = $1 AND user_id = $2 FOR UPDATE`,
          [workspaceId, targetUserId],
        );
        if (!target.rowCount) {
          await rollback(client);
          return { status: 'member_not_found' };
        }
        const targetRole = target.rows[0].role;
        const isSelf = actorId === targetUserId;
        if (!isSelf && (!hasPermission(actorRole, 'members.manage') || !canManageTarget(actorRole, targetRole))) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        if (targetRole === 'owner') {
          const owners = await client.query(
            "SELECT count(*)::int AS n FROM workspace_members WHERE workspace_id = $1 AND role = 'owner'",
            [workspaceId],
          );
          if (owners.rows[0].n <= 1) {
            await rollback(client);
            return { status: 'last_owner' };
          }
        }
        await client.query('DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [
          workspaceId,
          targetUserId,
        ]);
        await client.query('COMMIT');
        return { status: 'ok', role: targetRole, self: isSelf };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async createInvitation({ workspaceId, actorId, email, role, tokenHash, expiresAt }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
        if (!ws.rowCount) {
          await rollback(client);
          return { status: 'workspace_not_found' };
        }
        const actor = await client.query(
          'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
          [workspaceId, actorId],
        );
        if (!actor.rowCount) {
          await rollback(client);
          return { status: 'not_member' };
        }
        if (!hasPermission(actor.rows[0].role, 'members.manage') || !canAssignRole(actor.rows[0].role, role)) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const existingUser = await client.query('SELECT id FROM users WHERE email = $1', [email]);
        if (existingUser.rowCount) {
          const member = await client.query(
            'SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
            [workspaceId, existingUser.rows[0].id],
          );
          if (member.rowCount) {
            await rollback(client);
            return { status: 'already_member' };
          }
        }
        const pending = await client.query(
          `SELECT 1 FROM workspace_invitations
           WHERE workspace_id = $1 AND lower(email) = $2 AND accepted_at IS NULL`,
          [workspaceId, email],
        );
        if (pending.rowCount) {
          await rollback(client);
          return { status: 'invitation_exists' };
        }
        const res = await client.query(
          `INSERT INTO workspace_invitations
             (workspace_id, email, role, token_hash, invited_by_user_id, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING id, workspace_id, email, role, invited_by_user_id, expires_at, created_at`,
          [workspaceId, email, role, tokenHash, actorId, expiresAt],
        );
        await client.query('COMMIT');
        return { status: 'ok', invitation: res.rows[0] };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async listInvitations({ workspaceId, actorId }) {
      const actor = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, actorId],
      );
      if (!actor.rowCount) return { status: 'not_member' };
      if (!hasPermission(actor.rows[0].role, 'members.manage')) return { status: 'forbidden' };
      const res = await pool.query(
        `SELECT id, workspace_id, email, role, invited_by_user_id, expires_at, created_at
         FROM workspace_invitations
         WHERE workspace_id = $1 AND accepted_at IS NULL AND expires_at > now()
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [workspaceId],
      );
      return { status: 'ok', rows: res.rows };
    },

    async revokeInvitation({ workspaceId, actorId, invitationId }) {
      const actor = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, actorId],
      );
      if (!actor.rowCount) return { status: 'not_member' };
      if (!hasPermission(actor.rows[0].role, 'members.manage')) return { status: 'forbidden' };
      const res = await pool.query(
        'DELETE FROM workspace_invitations WHERE workspace_id = $1 AND id = $2 AND accepted_at IS NULL',
        [workspaceId, invitationId],
      );
      if (!res.rowCount) return { status: 'invitation_not_found' };
      return { status: 'ok' };
    },

    async acceptInvitation({ tokenHash, userId }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const inv = await client.query(
          `SELECT i.id, i.workspace_id, i.email, i.role, w.name AS workspace_name, w.slug AS workspace_slug
           FROM workspace_invitations i
           JOIN workspaces w ON w.id = i.workspace_id
           WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.expires_at > now()
           FOR UPDATE OF i`,
          [tokenHash],
        );
        if (!inv.rowCount) {
          await rollback(client);
          return { status: 'invitation_not_found' };
        }
        const invitation = inv.rows[0];
        const user = await client.query('SELECT email FROM users WHERE id = $1 AND status = \'active\'', [userId]);
        if (!user.rowCount) {
          await rollback(client);
          return { status: 'not_member' };
        }
        if (user.rows[0].email.toLowerCase() !== invitation.email.toLowerCase()) {
          await rollback(client);
          return { status: 'invitation_email_mismatch' };
        }
        const inserted = await client.query(
          `INSERT INTO workspace_members (workspace_id, user_id, role)
           VALUES ($1, $2, $3)
           ON CONFLICT (workspace_id, user_id) DO NOTHING
           RETURNING role`,
          [invitation.workspace_id, userId, invitation.role],
        );
        await client.query(
          'UPDATE workspace_invitations SET accepted_at = now(), accepted_by_user_id = $2 WHERE id = $1',
          [invitation.id, userId],
        );
        await client.query('COMMIT');
        return {
          status: 'ok',
          alreadyMember: !inserted.rowCount,
          workspace: {
            id: invitation.workspace_id,
            name: invitation.workspace_name,
            slug: invitation.workspace_slug,
            role: invitation.role,
          },
          invitationId: invitation.id,
        };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async audit({
      actorUserId = null,
      workspaceId = null,
      action,
      resourceType = null,
      resourceId = null,
      outcome = 'ok',
      division = 'core',
      metadata = {},
    }) {
      await pool.query(
        `INSERT INTO audit_events
           (workspace_id, actor_user_id, action, resource_type, resource_id, outcome, division, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          workspaceId,
          actorUserId,
          action,
          resourceType,
          resourceId,
          outcome,
          division,
          JSON.stringify(metadata),
        ],
      );
    },
  };
}
