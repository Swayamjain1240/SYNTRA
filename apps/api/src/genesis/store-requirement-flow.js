// Transactional DRAFT edit, submit and revise operations for GENESIS requirements (GEN-03).

import {
  checkRequirementActor,
  nextRequirementVersion,
  rollbackRequirement,
} from './store-requirements.js';

// Lock the project and one requirement row. Writes are blocked on archived projects.
async function lockRequirement(client, { workspaceId, projectId, requirementId }) {
  const project = await client.query(
    'SELECT status FROM genesis_projects WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
    [workspaceId, projectId],
  );
  if (!project.rowCount) return { status: 'project_not_found' };
  if (project.rows[0].status === 'ARCHIVED') return { status: 'project_archived' };
  const requirement = await client.query(
    `SELECT * FROM genesis_requirements
     WHERE workspace_id = $1 AND project_id = $2 AND id = $3 FOR UPDATE`,
    [workspaceId, projectId, requirementId],
  );
  if (!requirement.rowCount) return { status: 'requirement_not_found' };
  return { row: requirement.rows[0] };
}

export async function updateRequirementDraftTx(
  pool,
  { workspaceId, projectId, requirementId, actorId, content },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkRequirementActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollbackRequirement(client);
      return { status: actor.status };
    }
    const locked = await lockRequirement(client, { workspaceId, projectId, requirementId });
    if (locked.status) {
      await rollbackRequirement(client);
      return { status: locked.status };
    }
    if (locked.row.status !== 'DRAFT') {
      await rollbackRequirement(client);
      return { status: 'requirement_not_editable' };
    }
    const res = await client.query(
      `UPDATE genesis_requirements
       SET summary = $4, functional_requirements = $5::jsonb, non_functional_requirements = $6::jsonb,
           constraints = $7::jsonb, assumptions = $8::jsonb, unresolved_questions = $9::jsonb
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3
       RETURNING *`,
      [
        workspaceId,
        projectId,
        requirementId,
        content.summary,
        JSON.stringify(content.functionalRequirements),
        JSON.stringify(content.nonFunctionalRequirements),
        JSON.stringify(content.constraints),
        JSON.stringify(content.assumptions),
        JSON.stringify(content.unresolvedQuestions),
      ],
    );
    await client.query('COMMIT');
    return { status: 'ok', requirement: res.rows[0] };
  } catch (err) {
    await rollbackRequirement(client);
    throw err;
  } finally {
    client.release();
  }
}

export async function submitRequirementTx(pool, { workspaceId, projectId, requirementId, actorId }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkRequirementActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollbackRequirement(client);
      return { status: actor.status };
    }
    const locked = await lockRequirement(client, { workspaceId, projectId, requirementId });
    if (locked.status) {
      await rollbackRequirement(client);
      return { status: locked.status };
    }
    if (locked.row.status !== 'DRAFT') {
      await rollbackRequirement(client);
      return { status: 'requirement_not_submittable' };
    }
    const res = await client.query(
      `UPDATE genesis_requirements SET status = 'IN_REVIEW', submitted_at = now()
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3
       RETURNING *`,
      [workspaceId, projectId, requirementId],
    );
    await client.query('COMMIT');
    return { status: 'ok', requirement: res.rows[0] };
  } catch (err) {
    await rollbackRequirement(client);
    throw err;
  } finally {
    client.release();
  }
}

// Copy an APPROVED or REJECTED version into the next DRAFT version for revision.
export async function reviseRequirementTx(
  pool,
  { workspaceId, projectId, requirementId, actorId, correlationId },
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkRequirementActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollbackRequirement(client);
      return { status: actor.status };
    }
    const locked = await lockRequirement(client, { workspaceId, projectId, requirementId });
    if (locked.status) {
      await rollbackRequirement(client);
      return { status: locked.status };
    }
    const source = locked.row;
    if (!['APPROVED', 'REJECTED'].includes(source.status)) {
      await rollbackRequirement(client);
      return { status: 'requirement_not_revisable' };
    }
    const version = await nextRequirementVersion(client, workspaceId, projectId);
    const res = await client.query(
      `INSERT INTO genesis_requirements
         (workspace_id, project_id, version, analysis_mode, derived_from_version, summary,
          product_brief, functional_requirements, non_functional_requirements, constraints,
          assumptions, unresolved_questions, correlation_id, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12::jsonb, $13, $14)
       RETURNING *`,
      [
        workspaceId,
        projectId,
        version,
        source.analysis_mode,
        source.version,
        source.summary,
        source.product_brief === null ? null : JSON.stringify(source.product_brief),
        JSON.stringify(source.functional_requirements),
        JSON.stringify(source.non_functional_requirements),
        JSON.stringify(source.constraints),
        JSON.stringify(source.assumptions),
        JSON.stringify(source.unresolved_questions),
        correlationId,
        actorId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'ok', requirement: res.rows[0] };
  } catch (err) {
    await rollbackRequirement(client);
    if (err && err.code === '23505') return { status: 'requirement_version_conflict' };
    throw err;
  } finally {
    client.release();
  }
}
