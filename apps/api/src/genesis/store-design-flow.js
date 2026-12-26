// Transactional submit and review decisions for GENESIS design proposals (GEN-04).
// IN_REVIEW -> APPROVED supersedes the previous approved version of the same kind in one transaction.

import { checkRequirementActor, rollbackRequirement } from './store-requirements.js';

// Lock the project and one design row. Writes are blocked on archived projects.
async function lockDesign(client, { workspaceId, projectId, designId }) {
  const project = await client.query(
    'SELECT status FROM genesis_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
    [workspaceId, projectId],
  );
  if (!project.rowCount) return { status: 'project_not_found' };
  if (project.rows[0].status === 'ARCHIVED') return { status: 'project_archived' };
  const design = await client.query(
    `SELECT * FROM genesis_designs
     WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`,
    [workspaceId, projectId, designId],
  );
  if (!design.rowCount) return { status: 'design_not_found' };
  return { row: design.rows[0] };
}

export async function submitDesignTx(pool, { workspaceId, projectId, designId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkRequirementActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollbackRequirement(client);
      return { status: actor.status };
    }
    const locked = await lockDesign(client, { workspaceId, projectId, designId });
    if (locked.status) {
      await rollbackRequirement(client);
      return { status: locked.status };
    }
    if (locked.row.status !== 'DRAFT') {
      await rollbackRequirement(client);
      return { status: 'design_not_submittable' };
    }
    const res = await client.query(
      `UPDATE genesis_designs SET status = 'IN_REVIEW', submitted_at = now()
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3
       RETURNING *`,
      [workspaceId, projectId, designId],
    );
    await client.query('COMMIT');
    return { status: 'ok', design: res.rows[0] };
  } catch (err) {
    await rollbackRequirement(client);
    throw err;
  } finally {
    client.release();
  }
}

export async function reviewDesignTx(
  pool,
  { workspaceId, projectId, designId, actorId, decision, note },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkRequirementActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollbackRequirement(client);
      return { status: actor.status };
    }
    const locked = await lockDesign(client, { workspaceId, projectId, designId });
    if (locked.status) {
      await rollbackRequirement(client);
      return { status: locked.status };
    }
    if (locked.row.status !== 'IN_REVIEW') {
      await rollbackRequirement(client);
      return { status: 'design_not_reviewable' };
    }
    const nextStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
    const supersededVersions = [];
    if (nextStatus === 'APPROVED') {
      const superseded = await client.query(
        `UPDATE genesis_designs SET status = 'SUPERSEDED'
         WHERE workspace_id = $1 AND project_id = $2 AND kind = $3 AND status = 'APPROVED' AND id <> $4
         RETURNING version`,
        [workspaceId, projectId, locked.row.kind, designId],
      );
      for (const row of superseded.rows) supersededVersions.push(row.version);
    }
    const res = await client.query(
      `UPDATE genesis_designs
       SET status = $4, reviewed_by_user_id = $5, reviewed_at = now(), review_note = $6
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3
       RETURNING *`,
      [workspaceId, projectId, designId, nextStatus, actorId, note],
    );
    await client.query('COMMIT');
    return {
      status: 'ok',
      design: res.rows[0],
      supersededVersions: supersededVersions.sort((a, b) => a - b),
    };
  } catch (err) {
    await rollbackRequirement(client);
    if (err && err.code === '23505') return { status: 'design_version_conflict' };
    throw err;
  } finally {
    client.release();
  }
}
