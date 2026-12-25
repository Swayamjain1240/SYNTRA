// Rejection and start steps of the Command Center approval transaction (CORE-10).

import { insertCheckpoint } from './store-utils.js';

export async function rejectCommandTx(client, { workspaceId, commandId, actorId }) {
  await client.query(
    `UPDATE command_approvals
     SET status = 'REJECTED', decided_by_user_id = $3, decided_at = now(),
         decision_note = 'Command rejected.'
     WHERE workspace_id = $1 AND command_id = $2 AND status = 'PENDING'`,
    [workspaceId, commandId, actorId],
  );
  const wfs = await client.query(
    'SELECT workflow_id FROM command_workflows WHERE workspace_id = $1 AND command_id = $2',
    [workspaceId, commandId],
  );
  for (const row of wfs.rows) {
    await client.query(
      `UPDATE workflow_tasks
       SET status = 'CANCELLED', error_code = COALESCE(error_code, 'approval_rejected'),
           error_message = COALESCE(error_message, 'Plan rejected by reviewer.'),
           finished_at = now(), ready_at = NULL
       WHERE workspace_id = $1 AND workflow_id = $2
         AND status NOT IN ('SUCCEEDED', 'FAILED', 'CANCELLED')`,
      [workspaceId, row.workflow_id],
    );
    await client.query(
      `UPDATE workflows
       SET status = 'CANCELLED', error_code = 'approval_rejected',
           error_message = 'Plan rejected by reviewer.', finished_at = now()
       WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, row.workflow_id],
    );
    await insertCheckpoint(client, workspaceId, row.workflow_id, 'approval_rejected', {
      workflowStatus: 'CANCELLED',
    });
  }
  await client.query(
    `UPDATE command_requests
     SET status = 'CANCELLED', error_code = 'approval_rejected',
         error_message = 'Plan rejected by reviewer.', finished_at = now()
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, commandId],
  );
  return wfs.rowCount;
}

export async function startCommandTx(client, { workspaceId, commandId, command }) {
  const wfs = await client.query(
    'SELECT workflow_id, division FROM command_workflows WHERE workspace_id = $1 AND command_id = $2',
    [workspaceId, commandId],
  );
  for (const row of wfs.rows) {
    await client.query(
      `UPDATE workflows
       SET status = 'RUNNING', started_at = COALESCE(started_at, now())
       WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, row.workflow_id],
    );
    await client.query(
      `UPDATE workflow_tasks t
       SET status = 'READY', ready_at = now()
       WHERE t.workspace_id = $1 AND t.workflow_id = $2 AND t.status = 'PENDING'
         AND NOT EXISTS (
           SELECT 1 FROM workflow_task_dependencies d
           WHERE d.workspace_id = t.workspace_id AND d.task_id = t.id
         )`,
      [workspaceId, row.workflow_id],
    );
    const taskRows = await client.query(
      `SELECT task_key, status, attempt_count FROM workflow_tasks
       WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position, id`,
      [workspaceId, row.workflow_id],
    );
    await insertCheckpoint(client, workspaceId, row.workflow_id, 'started', {
      workflowStatus: 'RUNNING',
      tasks: taskRows.rows.map((task) => ({
        taskKey: task.task_key,
        status: task.status,
        attempts: task.attempt_count,
      })),
    });
    await client.query(
      `INSERT INTO background_jobs
         (workspace_id, queue, job_type, payload, max_attempts, correlation_id)
       VALUES ($1, $2, 'workflow.tick', $3::jsonb, 3, $4)`,
      [
        workspaceId,
        row.division,
        JSON.stringify({ workflowId: row.workflow_id }),
        command.correlation_id,
      ],
    );
  }
  await client.query(
    `UPDATE command_requests
     SET status = 'RUNNING', started_at = COALESCE(started_at, now())
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, commandId],
  );
  return wfs.rowCount;
}
