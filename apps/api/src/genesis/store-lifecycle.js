// Transactional lifecycle writes for GENESIS projects: activate and archive (GEN-01).

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';
import { DIVISION } from './context.js';

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

async function checkActor(client, workspaceId, actorId) {
  const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
  if (!ws.rowCount) return { ok: false, status: 'workspace_not_found' };
  const actor = await client.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, actorId],
  );
  if (!actor.rowCount) return { ok: false, status: 'not_member' };
  const role = actor.rows[0].role;
  if (!hasPermission(role, 'projects.manage')) return { ok: false, status: 'forbidden' };
  if (!canManageDivision(role, DIVISION)) return { ok: false, status: 'division_forbidden' };
  return { ok: true, role };
}

export async function transitionProjectTx(pool, { workspaceId, projectId, actorId, action }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    const found = await client.query(
      'SELECT status FROM genesis_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, projectId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'project_not_found' };
    }
    const current = found.rows[0].status;
    let res;
    if (action === 'activate') {
      if (current !== 'CONFIGURED') {
        await rollback(client);
        return { status: 'project_not_activatable' };
      }
      res = await client.query(
        `UPDATE genesis_projects SET status = 'ACTIVE'
         WHERE workspace_id = $1 AND id = $2 RETURNING *`,
        [workspaceId, projectId],
      );
    } else {
      if (current === 'ARCHIVED') {
        await rollback(client);
        return { status: 'project_already_archived' };
      }
      res = await client.query(
        `UPDATE genesis_projects SET status = 'ARCHIVED', archived_at = now()
         WHERE workspace_id = $1 AND id = $2 RETURNING *`,
        [workspaceId, projectId],
      );
    }
    await client.query('COMMIT');
    return { status: 'ok', project: res.rows[0] };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}
