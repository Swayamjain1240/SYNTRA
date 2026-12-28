// Transactional writes for AEGIS scope and authorization (AEG-02).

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
  if (!hasPermission(role, 'investigations.manage')) return { ok: false, status: 'forbidden' };
  if (!canManageDivision(role, DIVISION)) return { ok: false, status: 'division_forbidden' };
  return { ok: true, role };
}

export async function setScopeTx(pool, {
  workspaceId,
  investigationId,
  actorId,
  assets,
  timeFrom,
  timeTo,
  exclusions,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    const found = await client.query(
      'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, investigationId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'investigation_not_found' };
    }
    const current = found.rows[0].status;
    if (current === 'ARCHIVED') {
      await rollback(client);
      return { status: 'investigation_archived' };
    }
    if (current !== 'DRAFT' && current !== 'CONFIGURED') {
      await rollback(client);
      return { status: 'scope_locked' };
    }
    const authorizationCleared = Boolean(found.rows[0].authorized_at);
    const res = await client.query(
      `UPDATE aegis_investigations
       SET scope_assets = $3::jsonb, scope_time_from = $4, scope_time_to = $5,
           scope_exclusions = $6::jsonb, scope_defined_at = now(),
           scope_defined_by_user_id = $7,
           authorization_authority = NULL, authorization_reference = NULL,
           authorized_by_user_id = NULL, authorized_at = NULL
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [
        workspaceId,
        investigationId,
        JSON.stringify(assets),
        timeFrom,
        timeTo,
        JSON.stringify(exclusions),
        actorId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'ok', investigation: res.rows[0], authorizationCleared };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}

export async function grantAuthorizationTx(pool, {
  workspaceId,
  investigationId,
  actorId,
  authority,
  reference,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    const found = await client.query(
      'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, investigationId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'investigation_not_found' };
    }
    if (found.rows[0].status === 'ARCHIVED') {
      await rollback(client);
      return { status: 'investigation_archived' };
    }
    if (!found.rows[0].scope_defined_at) {
      await rollback(client);
      return { status: 'scope_not_defined' };
    }
    if (found.rows[0].authorized_at) {
      await rollback(client);
      return { status: 'authorization_already_granted' };
    }
    const res = await client.query(
      `UPDATE aegis_investigations
       SET authorization_authority = $3, authorization_reference = $4,
           authorized_by_user_id = $5, authorized_at = now()
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [workspaceId, investigationId, authority, reference, actorId],
    );
    await client.query('COMMIT');
    return { status: 'ok', investigation: res.rows[0] };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}

export async function revokeAuthorizationTx(pool, { workspaceId, investigationId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    const found = await client.query(
      'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, investigationId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'investigation_not_found' };
    }
    if (found.rows[0].status === 'ARCHIVED') {
      await rollback(client);
      return { status: 'investigation_archived' };
    }
    if (!found.rows[0].authorized_at) {
      await rollback(client);
      return { status: 'authorization_not_granted' };
    }
    const res = await client.query(
      `UPDATE aegis_investigations
       SET authorization_authority = NULL, authorization_reference = NULL,
           authorized_by_user_id = NULL, authorized_at = NULL
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [workspaceId, investigationId],
    );
    await client.query('COMMIT');
    return { status: 'ok', investigation: res.rows[0] };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}
