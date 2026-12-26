// Transactional review decision for GENESIS requirements (GEN-03).
// IN_REVIEW -> APPROVED supersedes the previous approved version in the same transaction.

import { checkRequirementActor, rollbackRequirement } from './store-requirements.js';

export async function reviewRequirementTx(
  pool,
  { workspaceId, projectId, requirementId, actorId, decision, note },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkRequirementActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollbackRequirement(client);
      return { status: actor.status };
    }
    const project = await client.query(
      'SELECT status FROM genesis_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, projectId],
    );
    if (!project.rowCount) {
      await rollbackRequirement(client);
      return { status: 'project_not_found' };
    }
    if (project.rows[0].status === 'ARCHIVED') {
      await rollbackRequirement(client);
      return { status: 'project_archived' };
    }
    const current = await client.query(
      `SELECT * FROM genesis_requirements
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`,
      [workspaceId, projectId, requirementId],
    );
    if (!current.rowCount) {
      await rollbackRequirement(client);
      return { status: 'requirement_not_found' };
    }
    if (current.rows[0].status !== 'IN_REVIEW') {
      await rollbackRequirement(client);
      return { status: 'requirement_not_reviewable' };
    }
    const nextStatus = decision === 'approved' ? 'APPROVED' : 'REJECTED';
    const supersededVersions = [];
    if (nextStatus === 'APPROVED') {
      const superseded = await client.query(
        `UPDATE genesis_requirements SET status = 'SUPERSEDED'
         WHERE workspace_id = $1 AND project_id = $2 AND status = 'APPROVED' AND id <> $3
         RETURNING version`,
        [workspaceId, projectId, requirementId],
      );
      for (const row of superseded.rows) supersededVersions.push(row.version);
    }
    const res = await client.query(
      `UPDATE genesis_requirements
       SET status = $4, reviewed_by_user_id = $5, reviewed_at = now(), review_note = $6
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3
       RETURNING *`,
      [workspaceId, projectId, requirementId, nextStatus, actorId, note],
    );
    await client.query('COMMIT');
    return {
      status: 'ok',
      requirement: res.rows[0],
      supersededVersions: supersededVersions.sort((a, b) => a - b),
    };
  } catch (err) {
    await rollbackRequirement(client);
    if (err && err.code === '23505') return { status: 'requirement_version_conflict' };
    throw err;
  } finally {
    client.release();
  }
}
