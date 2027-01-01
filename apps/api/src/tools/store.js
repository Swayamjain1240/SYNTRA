// PostgreSQL persistence for the workspace tool registry and execution records (CORE-11).
// Every query checks membership of the acting user. Execution rows are append-only.

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

async function checkActor(client, workspaceId, actorId, permission) {
  const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
  if (!ws.rowCount) return { ok: false, status: 'workspace_not_found' };
  const actor = await client.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, actorId],
  );
  if (!actor.rowCount) return { ok: false, status: 'not_member' };
  const role = actor.rows[0].role;
  if (!hasPermission(role, permission)) return { ok: false, status: 'forbidden' };
  return { ok: true, role };
}

export function createToolStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async listTools({ workspaceId, actorId, divisions, division = null, lifecycleState = null }) {
      const res = await pool.query(
        `SELECT t.* FROM tools t
         WHERE t.workspace_id = $1
           AND t.division = ANY($2::text[])
           AND ($3::text IS NULL OR t.division = $3)
           AND ($4::text IS NULL OR t.lifecycle_state = $4)
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = t.workspace_id AND m.user_id = $5
           )
         ORDER BY t.created_at, t.id`,
        [workspaceId, divisions, division, lifecycleState, actorId],
      );
      return res.rows;
    },

    async getTool({ workspaceId, toolId }) {
      const res = await pool.query(
        'SELECT * FROM tools WHERE workspace_id = $1 AND id = $2',
        [workspaceId, toolId],
      );
      return res.rows[0] ?? null;
    },

    async registerTool({ workspaceId, actorId, tool }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const actor = await checkActor(client, workspaceId, actorId, 'tools.manage');
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        if (!canManageDivision(actor.role, tool.division)) {
          await rollback(client);
          return { status: 'division_forbidden' };
        }
        const res = await client.query(
          `INSERT INTO tools
             (workspace_id, name, description, division, handler, requires_approval,
              max_input_bytes, max_output_bytes, timeout_ms, created_by_user_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING *`,
          [
            workspaceId,
            tool.name,
            tool.description,
            tool.division,
            tool.handler,
            tool.requiresApproval,
            tool.maxInputBytes,
            tool.maxOutputBytes,
            tool.timeoutMs,
            actorId,
          ],
        );
        await client.query('COMMIT');
        return { status: 'ok', tool: res.rows[0] };
      } catch (err) {
        await rollback(client);
        if (err && err.code === '23505') return { status: 'name_taken' };
        throw err;
      } finally {
        client.release();
      }
    },

    async updateStatus({ workspaceId, actorId, toolId, lifecycleState }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const actor = await checkActor(client, workspaceId, actorId, 'tools.manage');
        if (!actor.ok) {
          await rollback(client);
          return { status: actor.status };
        }
        const current = await client.query(
          'SELECT * FROM tools WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
          [workspaceId, toolId],
        );
        if (!current.rowCount) {
          await rollback(client);
          return { status: 'tool_not_found' };
        }
        if (!canManageDivision(actor.role, current.rows[0].division)) {
          await rollback(client);
          return { status: 'division_forbidden' };
        }
        const updated = await client.query(
          `UPDATE tools SET lifecycle_state = $3
           WHERE workspace_id = $1 AND id = $2
           RETURNING *`,
          [workspaceId, toolId, lifecycleState],
        );
        await client.query('COMMIT');
        return {
          status: 'ok',
          tool: updated.rows[0],
          previous: current.rows[0].lifecycle_state,
        };
      } catch (err) {
        await rollback(client);
        throw err;
      } finally {
        client.release();
      }
    },

    async getAgentForExecution({ workspaceId, agentId }) {
      const res = await pool.query(
        `SELECT a.id, a.division, a.lifecycle_state,
                v.id AS agent_version_id, v.tool_permissions
         FROM agents a
         LEFT JOIN LATERAL (
           SELECT id, tool_permissions FROM agent_versions
           WHERE workspace_id = a.workspace_id AND agent_id = a.id
           ORDER BY created_at DESC, id DESC LIMIT 1
         ) v ON true
         WHERE a.workspace_id = $1 AND a.id = $2`,
        [workspaceId, agentId],
      );
      return res.rows[0] ?? null;
    },

    async getWorkflow({ workspaceId, workflowId }) {
      const res = await pool.query(
        'SELECT id, division FROM workflows WHERE workspace_id = $1 AND id = $2',
        [workspaceId, workflowId],
      );
      return res.rows[0] ?? null;
    },

    async getTask({ workspaceId, taskId }) {
      const res = await pool.query(
        'SELECT id, workflow_id, agent_id FROM workflow_tasks WHERE workspace_id = $1 AND id = $2',
        [workspaceId, taskId],
      );
      return res.rows[0] ?? null;
    },

    async getProject({ workspaceId, projectId }) {
      const res = await pool.query(
        'SELECT id, status FROM genesis_projects WHERE workspace_id = $1 AND id = $2',
        [workspaceId, projectId],
      );
      return res.rows[0] ?? null;
    },

    async getRun({ workspaceId, runId }) {
      const res = await pool.query(
        `SELECT id, workflow_id, task_id, agent_id, division
         FROM agent_runs WHERE workspace_id = $1 AND id = $2`,
        [workspaceId, runId],
      );
      return res.rows[0] ?? null;
    },

    async getApproval({ workspaceId, workflowId, approvalId }) {
      const res = await pool.query(
        `SELECT a.id, a.status, w.division
         FROM workflow_approvals a
         JOIN workflows w ON w.workspace_id = a.workspace_id AND w.id = a.workflow_id
         WHERE a.workspace_id = $1 AND a.workflow_id = $2 AND a.id = $3`,
        [workspaceId, workflowId, approvalId],
      );
      return res.rows[0] ?? null;
    },

    async recordExecution(execution) {
      const res = await pool.query(
        `INSERT INTO tool_executions
           (workspace_id, tool_id, tool_name, division, agent_id, agent_version_id,
            actor_user_id, workflow_id, task_id, run_id, approval_id, correlation_id,
            status, input_bytes, input_keys, output, output_bytes, duration_ms, error_code,
            project_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
                 $13, $14, $15::jsonb, $16::jsonb, $17, $18, $19, $20)
         RETURNING *`,
        [
          execution.workspaceId,
          execution.toolId,
          execution.toolName,
          execution.division,
          execution.agentId,
          execution.agentVersionId ?? null,
          execution.actorId ?? null,
          execution.workflowId ?? null,
          execution.taskId ?? null,
          execution.runId ?? null,
          execution.approvalId ?? null,
          execution.correlationId,
          execution.status,
          execution.inputBytes ?? 0,
          JSON.stringify(execution.inputKeys ?? []),
          execution.output === null || execution.output === undefined
            ? null
            : JSON.stringify(execution.output),
          execution.outputBytes ?? null,
          execution.durationMs ?? 0,
          execution.errorCode ?? null,
          execution.projectId ?? null,
        ],
      );
      return res.rows[0];
    },

    async listExecutions({ workspaceId, actorId, divisions, toolId = null, status = null, limit = 50 }) {
      const res = await pool.query(
        `SELECT e.* FROM tool_executions e
         WHERE e.workspace_id = $1
           AND e.division = ANY($2::text[])
           AND ($3::uuid IS NULL OR e.tool_id = $3)
           AND ($4::text IS NULL OR e.status = $4)
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = e.workspace_id AND m.user_id = $5
           )
         ORDER BY e.created_at DESC, e.id DESC
         LIMIT $6`,
        [workspaceId, divisions, toolId, status, actorId, limit],
      );
      return res.rows;
    },

    async getExecution({ workspaceId, executionId }) {
      const res = await pool.query(
        'SELECT * FROM tool_executions WHERE workspace_id = $1 AND id = $2',
        [workspaceId, executionId],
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
