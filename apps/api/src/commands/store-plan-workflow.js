// One division workflow inside the Command Center plan transaction (CORE-10).
// The AEGIS objective comes only from the handoff; GENESIS uses the command objective.

import { planWorkflowTasks } from '../workflows/planner.js';
import { buildAegisObjective } from './classifier.js';
import { clip, insertCheckpoint } from './store-utils.js';

export async function insertPlannedWorkflow(client, {
  workspaceId,
  commandId,
  command,
  division,
  handoff,
  actorId,
}) {
  const objective = division === 'aegis' ? buildAegisObjective(handoff) : command.objective;
  const agentsRes = await client.query(
    `SELECT a.id, a.created_at, v.capabilities
     FROM agents a
     JOIN LATERAL (
       SELECT capabilities FROM agent_versions
       WHERE workspace_id = a.workspace_id AND agent_id = a.id
       ORDER BY created_at DESC, id DESC LIMIT 1
     ) v ON true
     WHERE a.workspace_id = $1 AND a.division = $2 AND a.lifecycle_state = 'active'
     ORDER BY a.created_at, a.id`,
    [workspaceId, division],
  );
  const planned = planWorkflowTasks({}, { division, objective }, agentsRes.rows);
  const wfRes = await client.query(
    `INSERT INTO workflows
       (workspace_id, division, title, objective, idempotency_key, correlation_id,
        max_parallel_tasks, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, 4, $7)
     RETURNING id`,
    [
      workspaceId,
      division,
      clip(command.title, 160),
      objective,
      `cmd:${commandId}:${division}`,
      command.correlation_id,
      actorId,
    ],
  );
  const workflowId = wfRes.rows[0].id;
  const idByKey = new Map();
  for (let index = 0; index < planned.tasks.length; index += 1) {
    const task = planned.tasks[index];
    const inserted = await client.query(
      `INSERT INTO workflow_tasks
         (workspace_id, workflow_id, task_key, position, title, objective,
          capability, agent_id, max_attempts)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        workspaceId,
        workflowId,
        task.key,
        index,
        task.title,
        task.objective,
        task.capability,
        task.agentId,
        task.maxAttempts,
      ],
    );
    idByKey.set(task.key, inserted.rows[0].id);
  }
  for (const task of planned.tasks) {
    for (const depKey of task.dependsOn) {
      await client.query(
        `INSERT INTO workflow_task_dependencies
           (workspace_id, workflow_id, task_id, depends_on_task_id)
         VALUES ($1, $2, $3, $4)`,
        [workspaceId, workflowId, idByKey.get(task.key), idByKey.get(depKey)],
      );
    }
  }
  await client.query(
    "UPDATE workflows SET status = 'PLANNED' WHERE workspace_id = $1 AND id = $2",
    [workspaceId, workflowId],
  );
  await insertCheckpoint(client, workspaceId, workflowId, 'planned', {
    workflowStatus: 'PLANNED',
    tasks: planned.tasks.map((task) => ({
      taskKey: task.key,
      status: 'PENDING',
      attempts: 0,
    })),
  });
  await client.query(
    `INSERT INTO command_workflows (workspace_id, command_id, division, workflow_id)
     VALUES ($1, $2, $3, $4)`,
    [workspaceId, commandId, division, workflowId],
  );
  return planned.tasks.length;
}
