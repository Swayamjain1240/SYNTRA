// Shared transaction helpers for the Command Center store (CORE-10).

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';

export async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

export async function checkActor(client, workspaceId, actorId, permission, divisions = []) {
  const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
  if (!ws.rowCount) return { ok: false, status: 'workspace_not_found' };
  const actor = await client.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, actorId],
  );
  if (!actor.rowCount) return { ok: false, status: 'not_member' };
  const role = actor.rows[0].role;
  if (!hasPermission(role, permission)) return { ok: false, status: 'forbidden' };
  if (divisions.some((division) => !canManageDivision(role, division))) {
    return { ok: false, status: 'division_forbidden' };
  }
  return { ok: true, role };
}

export function clip(value, max) {
  const text = typeof value === 'string' ? value : '';
  return text.length > max ? text.slice(0, max) : text;
}

export async function insertCheckpoint(client, workspaceId, workflowId, label, state) {
  const seq = await client.query(
    'SELECT COALESCE(MAX(sequence), 0) + 1 AS next FROM workflow_checkpoints WHERE workflow_id = $1',
    [workflowId],
  );
  await client.query(
    `INSERT INTO workflow_checkpoints (workspace_id, workflow_id, sequence, label, state)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [workspaceId, workflowId, seq.rows[0].next, label, JSON.stringify(state)],
  );
}
