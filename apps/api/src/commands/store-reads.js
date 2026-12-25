// Read queries and audit writes for the Command Center store (CORE-10).

export function createCommandReads(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getCommandBase({ workspaceId, commandId }) {
      const res = await pool.query(
        'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2',
        [workspaceId, commandId],
      );
      return res.rows[0] ?? null;
    },

    async listCommands({ workspaceId, status = null }) {
      const res = await pool.query(
        `SELECT * FROM command_requests
         WHERE workspace_id = $1 AND ($2::text IS NULL OR status = $2)
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [workspaceId, status],
      );
      return res.rows;
    },

    async getCommandDetail({ workspaceId, commandId }) {
      const commandRes = await pool.query(
        'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2',
        [workspaceId, commandId],
      );
      if (!commandRes.rowCount) return null;
      const [approvals, workflows, tasks] = await Promise.all([
        pool.query(
          `SELECT * FROM command_approvals
           WHERE workspace_id = $1 AND command_id = $2
           ORDER BY CASE gate WHEN 'command_plan' THEN 0 WHEN 'aegis_handoff' THEN 1 ELSE 2 END, created_at, id`,
          [workspaceId, commandId],
        ),
        pool.query(
          `SELECT w.* FROM command_workflows cw
           JOIN workflows w ON w.workspace_id = cw.workspace_id AND w.id = cw.workflow_id
           WHERE cw.workspace_id = $1 AND cw.command_id = $2
           ORDER BY CASE w.division WHEN 'genesis' THEN 0 ELSE 1 END`,
          [workspaceId, commandId],
        ),
        pool.query(
          `SELECT t.id, t.workflow_id, t.task_key, t.position, t.title, t.status,
                  t.result_summary, w.division
           FROM workflow_tasks t
           JOIN workflows w ON w.workspace_id = t.workspace_id AND w.id = t.workflow_id
           JOIN command_workflows cw ON cw.workspace_id = t.workspace_id AND cw.workflow_id = t.workflow_id
           WHERE cw.workspace_id = $1 AND cw.command_id = $2
           ORDER BY CASE w.division WHEN 'genesis' THEN 0 ELSE 1 END, t.position, t.id`,
          [workspaceId, commandId],
        ),
      ]);
      return {
        command: commandRes.rows[0],
        approvals: approvals.rows,
        workflows: workflows.rows,
        tasks: tasks.rows,
      };
    },

    async finishCommand({ workspaceId, commandId, status, errorCode = null, errorMessage = null }) {
      const res = await pool.query(
        `UPDATE command_requests
         SET status = $3, error_code = $4, error_message = $5, finished_at = now()
         WHERE workspace_id = $1 AND id = $2 AND status = 'RUNNING'
         RETURNING *`,
        [workspaceId, commandId, status, errorCode, errorMessage],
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
