// Transaction for planning a Command Center request into linked division workflows (CORE-10).

import { PlanError } from '../workflows/planner.js';
import { checkActor, rollback } from './store-utils.js';
import { insertPlannedWorkflow } from './store-plan-workflow.js';

export async function planCommandTx(pool, { workspaceId, commandId, actorId, handoff }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const cmdRes = await client.query(
      'SELECT * FROM command_requests WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, commandId],
    );
    if (!cmdRes.rowCount) {
      await rollback(client);
      return { status: 'command_not_found' };
    }
    const command = cmdRes.rows[0];
    const divisions = command.classification?.divisions ?? [];
    const actor = await checkActor(client, workspaceId, actorId, 'commands.manage', divisions);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    if (command.status !== 'DRAFT') {
      await rollback(client);
      return { status: 'command_not_plannable' };
    }
    const existing = await client.query(
      'SELECT 1 FROM command_workflows WHERE workspace_id = $1 AND command_id = $2 LIMIT 1',
      [workspaceId, commandId],
    );
    if (existing.rowCount) {
      await rollback(client);
      return { status: 'command_not_plannable' };
    }
    const gates = [];
    const taskCounts = {};
    for (const division of divisions) {
      try {
        taskCounts[division] = await insertPlannedWorkflow(client, {
          workspaceId,
          commandId,
          command,
          division,
          handoff,
          actorId,
        });
      } catch (err) {
        await rollback(client);
        if (err instanceof PlanError) return { status: err.code };
        throw err;
      }
    }
    await client.query(
      `INSERT INTO command_approvals
         (workspace_id, command_id, gate, scope, requested_by_user_id)
       VALUES ($1, $2, 'command_plan', $3::jsonb, $4)`,
      [
        workspaceId,
        commandId,
        JSON.stringify({ divisions, taskCounts, maxParallelTasks: 4 }),
        actorId,
      ],
    );
    gates.push('command_plan');
    if (divisions.includes('aegis')) {
      await client.query(
        `INSERT INTO command_approvals
           (workspace_id, command_id, gate, scope, requested_by_user_id)
         VALUES ($1, $2, 'aegis_handoff', $3::jsonb, $4)`,
        [
          workspaceId,
          commandId,
          JSON.stringify({
            target: handoff.target,
            scope: handoff.scope,
            artifactCount: handoff.artifactRefs.length,
            investigationId: handoff.investigationId ?? null,
          }),
          actorId,
        ],
      );
      gates.push('aegis_handoff');
    }
    await client.query(
      `UPDATE command_requests
       SET status = 'AWAITING_APPROVAL', handoff = $3::jsonb
       WHERE workspace_id = $1 AND id = $2`,
      [workspaceId, commandId, JSON.stringify(handoff ?? {})],
    );
    await client.query('COMMIT');
    return { status: 'ok', gates, workflowCount: divisions.length };
  } catch (err) {
    await rollback(client);
    if (err && err.code === '23505') return { status: 'command_not_plannable' };
    throw err;
  } finally {
    client.release();
  }
}
