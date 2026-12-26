// Transactional writes for GENESIS projects: create, update, configure and lifecycle (GEN-01).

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

function failureFromError(err, fallback = null) {
  if (err && err.code === '23505' && err.constraint === 'genesis_projects_active_name') {
    return { status: 'project_name_taken' };
  }
  return fallback;
}

export async function createProjectTx(pool, { workspaceId, actorId, project }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    if (project.idempotencyKey) {
      const existing = await client.query(
        'SELECT * FROM genesis_projects WHERE workspace_id = $1 AND idempotency_key = $2',
        [workspaceId, project.idempotencyKey],
      );
      if (existing.rowCount) {
        await rollback(client);
        return { status: 'replay', project: existing.rows[0] };
      }
    }
    const res = await client.query(
      `INSERT INTO genesis_projects
         (workspace_id, name, objective, idempotency_key, correlation_id, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [workspaceId, project.name, project.objective, project.idempotencyKey, project.correlationId, actorId],
    );
    await client.query('COMMIT');
    return { status: 'created', project: res.rows[0] };
  } catch (err) {
    await rollback(client);
    if (err && err.code === '23505' && project.idempotencyKey) {
      const existing = await pool.query(
        'SELECT * FROM genesis_projects WHERE workspace_id = $1 AND idempotency_key = $2',
        [workspaceId, project.idempotencyKey],
      );
      if (existing.rowCount) return { status: 'replay', project: existing.rows[0] };
    }
    const failure = failureFromError(err);
    if (failure) return failure;
    throw err;
  } finally {
    client.release();
  }
}

export async function updateProjectTx(pool, { workspaceId, projectId, actorId, name, objective }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
    const found = await client.query(
      'SELECT * FROM genesis_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, projectId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'project_not_found' };
    }
    if (!['DRAFT', 'CONFIGURED'].includes(found.rows[0].status)) {
      await rollback(client);
      return { status: 'project_not_editable' };
    }
    const res = await client.query(
      `UPDATE genesis_projects
       SET name = COALESCE($3, name), objective = COALESCE($4, objective)
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [workspaceId, projectId, name, objective],
    );
    await client.query('COMMIT');
    return { status: 'ok', project: res.rows[0] };
  } catch (err) {
    await rollback(client);
    const failure = failureFromError(err);
    if (failure) return failure;
    throw err;
  } finally {
    client.release();
  }
}

export async function configureProjectTx(pool, { workspaceId, projectId, actorId, stack, constraints }) {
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
    if (!['DRAFT', 'CONFIGURED'].includes(found.rows[0].status)) {
      await rollback(client);
      return { status: 'project_not_configurable' };
    }
    const res = await client.query(
      `UPDATE genesis_projects
       SET stack = $3::jsonb, constraints = $4::jsonb, status = 'CONFIGURED',
           configured_at = COALESCE(configured_at, now())
       WHERE workspace_id = $1 AND id = $2
       RETURNING *`,
      [workspaceId, projectId, JSON.stringify(stack), JSON.stringify(constraints)],
    );
    await client.query('COMMIT');
    return { status: 'ok', project: res.rows[0] };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}
