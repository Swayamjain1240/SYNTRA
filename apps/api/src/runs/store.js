// PostgreSQL persistence for agent run records and their background jobs (CORE-07).
// Every workspace mutation checks membership and role inside its transaction.

import { hasPermission } from '../workspaces/permissions.js';

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

async function latestVersion(client, workspaceId, agentId) {
  const res = await client.query(
    `SELECT * FROM agent_versions
     WHERE workspace_id = $1 AND agent_id = $2
     ORDER BY created_at DESC, id DESC
     LIMIT 1`,
    [workspaceId, agentId],
  );
  return res.rows[0] ?? null;
}

export function createRunStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getAgent(workspaceId, agentId) {
      const res = await pool.query('SELECT * FROM agents WHERE workspace_id = $1 AND id = $2', [
        workspaceId,
        agentId,
      ]);
      return res.rows[0] ?? null;
    },

    async listRuns({ workspaceId, agentId, status = null }) {
      const res = await pool.query(
        `SELECT * FROM agent_runs
         WHERE workspace_id = $1 AND agent_id = $2
           AND ($3::text IS NULL OR status = $3)
         ORDER BY created_at DESC, id DESC
         LIMIT 100`,
        [workspaceId, agentId, status],
      );
      return res.rows;
    },

    async getRun({ workspaceId, agentId, runId }) {
      const res = await pool.query(
        `SELECT * FROM agent_runs
         WHERE workspace_id = $1 AND agent_id = $2 AND id = $3`,
        [workspaceId, agentId, runId],
      );
      return res.rows[0] ?? null;
    },

    async getRunById(runId) {
      const res = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [runId]);
      return res.rows[0] ?? null;
    },

    async getRunModelPolicy({ workspace_id: workspaceId, agent_id: agentId, agent_version_id: versionId }) {
      const res = await pool.query(
        `SELECT model_policy FROM agent_versions
         WHERE workspace_id = $1 AND agent_id = $2 AND id = $3`,
        [workspaceId, agentId, versionId],
      );
      return res.rows[0]?.model_policy ?? null;
    },

    async createRunWithJob({
      workspaceId,
      agentId,
      actorId,
      task,
      idempotencyKey,
      correlationId,
      jobMaxAttempts = 3,
    }) {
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
        if (!hasPermission(actor.rows[0].role, 'agents.run')) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const agentRes = await client.query(
          'SELECT * FROM agents WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, agentId],
        );
        if (!agentRes.rowCount) {
          await rollback(client);
          return { status: 'agent_not_found' };
        }
        const agent = agentRes.rows[0];
        if (agent.lifecycle_state !== 'active') {
          await rollback(client);
          return { status: 'agent_not_active' };
        }
        const version = await latestVersion(client, workspaceId, agentId);
        if (!version) {
          await rollback(client);
          return { status: 'agent_not_active' };
        }
        if (version.contract_version !== task.contractVersion) {
          await rollback(client);
          return { status: 'contract_version_mismatch' };
        }
        if (agent.division !== task.division) {
          await rollback(client);
          return { status: 'task_mismatch' };
        }
        if (idempotencyKey) {
          const existing = await client.query(
            'SELECT * FROM agent_runs WHERE workspace_id = $1 AND idempotency_key = $2',
            [workspaceId, idempotencyKey],
          );
          if (existing.rowCount) {
            await rollback(client);
            return { status: 'replay', run: existing.rows[0] };
          }
        }
        const runRes = await client.query(
          `INSERT INTO agent_runs
             (workspace_id, agent_id, agent_version_id, task_id, workflow_id, division,
              contract_version, idempotency_key, correlation_id, task, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)
           RETURNING *`,
          [
            workspaceId,
            agentId,
            version.id,
            task.taskId,
            task.workflowId,
            task.division,
            task.contractVersion,
            idempotencyKey,
            correlationId,
            JSON.stringify(task),
            actorId,
          ],
        );
        const run = runRes.rows[0];
        await client.query(
          `INSERT INTO background_jobs
             (workspace_id, queue, job_type, payload, max_attempts, idempotency_key, correlation_id)
           VALUES ($1, $2, 'agent.run', $3::jsonb, $4, $5, $6)`,
          [
            workspaceId,
            agent.division,
            JSON.stringify({ runId: run.id }),
            jobMaxAttempts,
            `run:${run.id}`,
            correlationId,
          ],
        );
        await client.query('COMMIT');
        return { status: 'created', run };
      } catch (err) {
        await rollback(client);
        if (err && err.code === '23505' && idempotencyKey) {
          const existing = await pool.query(
            'SELECT * FROM agent_runs WHERE workspace_id = $1 AND idempotency_key = $2',
            [workspaceId, idempotencyKey],
          );
          if (existing.rowCount) return { status: 'replay', run: existing.rows[0] };
        }
        throw err;
      } finally {
        client.release();
      }
    },

    async cancelRun({ workspaceId, agentId, runId, actorId }) {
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
        if (!hasPermission(actor.rows[0].role, 'agents.run')) {
          await rollback(client);
          return { status: 'forbidden' };
        }
        const current = await client.query(
          `SELECT * FROM agent_runs
           WHERE workspace_id = $1 AND agent_id = $2 AND id = $3 FOR UPDATE`,
          [workspaceId, agentId, runId],
        );
        if (!current.rowCount) {
          await rollback(client);
          return { status: 'run_not_found' };
        }
        if (!['CREATED', 'ACTIVE'].includes(current.rows[0].status)) {
          await rollback(client);
          return { status: 'run_not_cancellable' };
        }
        const updated = await client.query(
          `UPDATE agent_runs
           SET status = 'CANCELLED', finished_at = now()
           WHERE id = $1
           RETURNING *`,
          [runId],
        );
        await client.query(
          `UPDATE background_jobs
           SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL,
               finished_at = now()
           WHERE workspace_id = $1 AND job_type = 'agent.run'
             AND payload->>'runId' = $2 AND status IN ('pending', 'running')`,
          [workspaceId, runId],
        );
        await client.query('COMMIT');
        return { status: 'ok', run: updated.rows[0] };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async markActive(runId) {
      const res = await pool.query(
        `UPDATE agent_runs
         SET status = 'ACTIVE', started_at = COALESCE(started_at, now())
         WHERE id = $1 AND status IN ('CREATED', 'ACTIVE')
         RETURNING *`,
        [runId],
      );
      return res.rows[0] ?? null;
    },

    async finishRun({ runId, status, result = null, errorCode = null, errorMessage = null }) {
      const res = await pool.query(
        `UPDATE agent_runs
         SET status = $2,
             result = $3::jsonb,
             error_code = $4,
             error_message = $5,
             finished_at = now()
         WHERE id = $1 AND status IN ('CREATED', 'ACTIVE')
         RETURNING *`,
        [
          runId,
          status,
          result === null ? null : JSON.stringify(result),
          errorCode,
          errorMessage,
        ],
      );
      return res.rows[0] ?? null;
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
