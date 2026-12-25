// Transaction for Command Center approval decisions: reject-cancel or start all (CORE-10).

import { checkActor, rollback } from './store-utils.js';
import { rejectCommandTx, startCommandTx } from './store-approval-steps.js';

export async function decideApprovalTx(pool, {
  workspaceId,
  commandId,
  actorId,
  approvalId,
  decision,
  note,
}) {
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
    if (command.status !== 'AWAITING_APPROVAL') {
      await rollback(client);
      return { status: 'command_not_awaiting_approval' };
    }
    const apprRes = await client.query(
      `SELECT * FROM command_approvals
       WHERE workspace_id = $1 AND command_id = $2 AND id = $3 FOR UPDATE`,
      [workspaceId, commandId, approvalId],
    );
    if (!apprRes.rowCount) {
      await rollback(client);
      return { status: 'approval_not_found' };
    }
    const approval = apprRes.rows[0];
    if (approval.status !== 'PENDING') {
      await rollback(client);
      return { status: 'approval_already_decided' };
    }
    const approvalStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
    await client.query(
      `UPDATE command_approvals
       SET status = $4, decided_by_user_id = $5, decided_at = now(), decision_note = $6
       WHERE workspace_id = $1 AND command_id = $2 AND id = $3`,
      [workspaceId, commandId, approvalId, approvalStatus, actorId, note],
    );
    if (decision === 'rejected') {
      const workflowCount = await rejectCommandTx(client, { workspaceId, commandId, actorId });
      await client.query('COMMIT');
      return {
        status: 'ok',
        gate: approval.gate,
        decision: approvalStatus,
        commandStatus: 'CANCELLED',
        started: false,
        workflowCount,
      };
    }
    const pending = await client.query(
      `SELECT count(*)::int AS n FROM command_approvals
       WHERE workspace_id = $1 AND command_id = $2 AND status = 'PENDING'`,
      [workspaceId, commandId],
    );
    if (pending.rows[0].n > 0) {
      await client.query('COMMIT');
      return {
        status: 'ok',
        gate: approval.gate,
        decision: approvalStatus,
        commandStatus: 'AWAITING_APPROVAL',
        started: false,
        workflowCount: 0,
      };
    }
    const workflowCount = await startCommandTx(client, { workspaceId, commandId, command });
    await client.query('COMMIT');
    return {
      status: 'ok',
      gate: approval.gate,
      decision: approvalStatus,
      commandStatus: 'RUNNING',
      started: true,
      workflowCount,
    };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}
