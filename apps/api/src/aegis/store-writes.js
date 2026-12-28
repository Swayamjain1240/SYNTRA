// Transactional writes for AEGIS investigations: create, update and configure (AEG-01).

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

function failureFromError(err, fallback = null) {
  if (err && err.code === '23505' && err.constraint === 'aegis_investigations_active_name') {
    return { status: 'investigation_name_taken' };
  }
  return fallback;
}

export async function createInvestigationTx(pool, { workspaceId, actorId, investigation }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    if (investigation.idempotencyKey) {
      const existing = await client.query(
        'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND idempotency_key = $2',
        [workspaceId, investigation.idempotencyKey],
      );
      if (existing.rowCount) {
        await rollback(client);
        return { status: 'replay', investigation: existing.rows[0] };
      }
    }
    const res = await client.query(
      `INSERT INTO aegis_investigations
         (workspace_id, name, objective, idempotency_key, correlation_id, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        workspaceId,
        investigation.name,
        investigation.objective,
        investigation.idempotencyKey,
        investigation.correlationId,
        actorId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'created', investigation: res.rows[0] };
  } catch (err) {
    await rollback(client);
    if (err && err.code === '23505' && investigation.idempotencyKey) {
      const existing = await pool.query(
        'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND idempotency_key = $2',
        [workspaceId, investigation.idempotencyKey],
      );
      if (existing.rowCount) return { status: 'replay', investigation: existing.rows[0] };
    }
    const failure = failureFromError(err);
    if (failure) return failure;
    throw err;
  } finally {
    client.release();
  }
}

export async function updateInvestigationTx(pool, { workspaceId, investigationId, actorId, name, objective }) {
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
    if (!['DRAFT', 'CONFIGURED'].includes(found.rows[0].status)) {
      await rollback(client);
      return { status: 'investigation_not_editable' };
    }
    const res = await client.query(
      `UPDATE aegis_investigations
       SET name = COALESCE($3, name), objective = COALESCE($4, objective)
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [workspaceId, investigationId, name, objective],
    );
    await client.query('COMMIT');
    return { status: 'ok', investigation: res.rows[0] };
  } catch (err) {
    await rollback(client);
    const failure = failureFromError(err);
    if (failure) return failure;
    throw err;
  } finally {
    client.release();
  }
}

export async function configureInvestigationTx(pool, { workspaceId, investigationId, actorId, incidentType }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    const found = await client.query(
      'SELECT status FROM aegis_investigations WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, investigationId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'investigation_not_found' };
    }
    if (!['DRAFT', 'CONFIGURED'].includes(found.rows[0].status)) {
      await rollback(client);
      return { status: 'investigation_not_configurable' };
    }
    const res = await client.query(
      `UPDATE aegis_investigations
       SET incident_type = $3, status = 'CONFIGURED',
           configured_at = COALESCE(configured_at, now())
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [workspaceId, investigationId, incidentType],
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
