// PostgreSQL persistence for the workspace-scoped agent registry (CORE-06).
// Every query checks membership of the acting user. Version rows are immutable.

import { hasPermission } from '../workspaces/permissions.js';

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the original error is returned by the caller.
  }
}

async function versionsInTx(client, workspaceId, agentId) {
  const res = await client.query(
    `SELECT * FROM agent_versions WHERE workspace_id = $1 AND agent_id = $2
     ORDER BY created_at DESC, id DESC`,
    [workspaceId, agentId],
  );
  return res.rows;
}

export function createAgentStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async listAgents({ workspaceId, actorId, division = null, lifecycleState = null }) {
      const agents = await pool.query(
        `SELECT a.* FROM agents a
         WHERE a.workspace_id = $1
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = a.workspace_id AND m.user_id = $2
           )
           AND ($3::text IS NULL OR a.division = $3)
           AND ($4::text IS NULL OR a.lifecycle_state = $4)
         ORDER BY a.created_at, a.id`,
        [workspaceId, actorId, division, lifecycleState],
      );
      if (!agents.rowCount) return [];
      const versions = await pool.query(
        `SELECT v.* FROM agent_versions v
         WHERE v.workspace_id = $1 AND v.agent_id = ANY($3::uuid[])
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = v.workspace_id AND m.user_id = $2
           )
         ORDER BY v.created_at DESC, v.id DESC`,
        [workspaceId, actorId, agents.rows.map((a) => a.id)],
      );
      const byAgent = new Map();
      for (const version of versions.rows) {
        if (!byAgent.has(version.agent_id)) byAgent.set(version.agent_id, []);
        byAgent.get(version.agent_id).push(version);
      }
      return agents.rows.map((agent) => ({ agent, versions: byAgent.get(agent.id) ?? [] }));
    },

    async getAgentDetail({ workspaceId, agentId, actorId }) {
      const agent = await pool.query(
        `SELECT a.* FROM agents a
         WHERE a.workspace_id = $1 AND a.id = $2
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = a.workspace_id AND m.user_id = $3
           )`,
        [workspaceId, agentId, actorId],
      );
      if (!agent.rowCount) return null;
      const versions = await pool.query(
        `SELECT v.* FROM agent_versions v
         WHERE v.workspace_id = $1 AND v.agent_id = $2
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = v.workspace_id AND m.user_id = $3
           )
         ORDER BY v.created_at DESC, v.id DESC`,
        [workspaceId, agentId, actorId],
      );
      return { agent: agent.rows[0], versions: versions.rows };
    },

    async registerAgent({ workspaceId, actorId, agent, version }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [
          workspaceId,
        ]);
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
        if (!hasPermission(actor.rows[0].role, 'agents.manage')) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const agentRes = await client.query(
          `INSERT INTO agents (workspace_id, slug, name, division, role, description)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING *`,
          [
            workspaceId,
            agent.slug,
            agent.name,
            agent.division,
            agent.role,
            agent.description,
          ],
        );
        const versionRes = await client.query(
          `INSERT INTO agent_versions
             (workspace_id, agent_id, version, contract_version, capabilities,
              model_policy, tool_permissions, changelog, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9)
           RETURNING *`,
          [
            workspaceId,
            agentRes.rows[0].id,
            version.version,
            version.contractVersion,
            JSON.stringify(version.capabilities),
            JSON.stringify(version.modelPolicy),
            JSON.stringify(version.toolPermissions),
            version.changelog,
            actorId,
          ],
        );
        await client.query('COMMIT');
        return {
          status: 'ok',
          agent: agentRes.rows[0],
          versions: [versionRes.rows[0]],
        };
      } catch (err) {
        await rollback(client);
        if (err && err.code === '23505') return { status: 'slug_taken' };
        throw err;
      } finally {
        client.release();
      }
    },

    async addVersion({ workspaceId, actorId, agentId, version }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [
          workspaceId,
        ]);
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
        if (!hasPermission(actor.rows[0].role, 'agents.manage')) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const agent = await client.query(
          'SELECT * FROM agents WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, agentId],
        );
        if (!agent.rowCount) {
          await rollback(client);
          return { status: 'agent_not_found' };
        }
        await client.query(
          `INSERT INTO agent_versions
             (workspace_id, agent_id, version, contract_version, capabilities,
              model_policy, tool_permissions, changelog, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8, $9)`,
          [
            workspaceId,
            agentId,
            version.version,
            version.contractVersion,
            JSON.stringify(version.capabilities),
            JSON.stringify(version.modelPolicy),
            JSON.stringify(version.toolPermissions),
            version.changelog,
            actorId,
          ],
        );
        const versions = await versionsInTx(client, workspaceId, agentId);
        await client.query('COMMIT');
        return { status: 'ok', agent: agent.rows[0], versions };
      } catch (err) {
        await rollback(client);
        if (err && err.code === '23505') return { status: 'version_taken' };
        throw err;
      } finally {
        client.release();
      }
    },

    async updateStatus({ workspaceId, actorId, agentId, lifecycleState }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [
          workspaceId,
        ]);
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
        if (!hasPermission(actor.rows[0].role, 'agents.manage')) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const current = await client.query(
          'SELECT lifecycle_state FROM agents WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, agentId],
        );
        if (!current.rowCount) {
          await rollback(client);
          return { status: 'agent_not_found' };
        }
        const updated = await client.query(
          `UPDATE agents SET lifecycle_state = $3
           WHERE workspace_id = $1 AND id = $2
           RETURNING *`,
          [workspaceId, agentId, lifecycleState],
        );
        const versions = await versionsInTx(client, workspaceId, agentId);
        await client.query('COMMIT');
        return {
          status: 'ok',
          agent: updated.rows[0],
          versions,
          previous: current.rows[0].lifecycle_state,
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
