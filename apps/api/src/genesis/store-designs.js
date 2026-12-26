// Read queries and transactional create for GENESIS design proposals (GEN-04).
// Design rows are always scoped by workspace and project (NFR-08).

import { checkRequirementActor, rollbackRequirement } from './store-requirements.js';

export const DESIGN_COLUMNS = `id, workspace_id, project_id, requirement_id, requirement_version,
  kind, version, status, analysis_mode, summary, proposal, correlation_id,
  created_by_user_id, created_at, updated_at, submitted_at,
  reviewed_by_user_id, reviewed_at, review_note`;

export function createDesignReads(pool) {
  return {
    async listDesigns({ workspaceId, projectId, kind = null, status = null }) {
      const res = await pool.query(
        `SELECT ${DESIGN_COLUMNS} FROM genesis_designs
         WHERE workspace_id = $1 AND project_id = $2
           AND ($3::text IS NULL OR kind = $3)
           AND ($4::text IS NULL OR status = $4)
         ORDER BY version DESC LIMIT 100`,
        [workspaceId, projectId, kind, status],
      );
      return res.rows;
    },

    async getDesign({ workspaceId, projectId, designId }) {
      const res = await pool.query(
        `SELECT ${DESIGN_COLUMNS} FROM genesis_designs
         WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
        [workspaceId, projectId, designId],
      );
      return res.rows[0] ?? null;
    },

    async getApprovedDesigns({ workspaceId, projectId, kind = null }) {
      const res = await pool.query(
        `SELECT ${DESIGN_COLUMNS} FROM genesis_designs
         WHERE workspace_id = $1 AND project_id = $2 AND status = 'APPROVED'
           AND ($3::text IS NULL OR kind = $3)
         ORDER BY kind, version DESC LIMIT 2`,
        [workspaceId, projectId, kind],
      );
      return res.rows;
    },
  };
}

// Create a new DRAFT version for one kind. It must link the project's current APPROVED requirement.
export async function createDesignTx(
  pool,
  { workspaceId, projectId, actorId, correlationId, kind, requirementId, analysisMode, summary, proposal },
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
    const requirement = await client.query(
      `SELECT id, version FROM genesis_requirements
       WHERE workspace_id = $1 AND project_id = $2 AND id = $3 AND status = 'APPROVED'`,
      [workspaceId, projectId, requirementId],
    );
    if (!requirement.rowCount) {
      await rollbackRequirement(client);
      return { status: 'requirement_not_approved' };
    }
    const versionRes = await client.query(
      `SELECT COALESCE(MAX(version), 0) + 1 AS next FROM genesis_designs
       WHERE workspace_id = $1 AND project_id = $2 AND kind = $3`,
      [workspaceId, projectId, kind],
    );
    const version = Number(versionRes.rows[0].next);
    const res = await client.query(
      `INSERT INTO genesis_designs
         (workspace_id, project_id, requirement_id, requirement_version, kind, version,
          analysis_mode, summary, proposal, correlation_id, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
       RETURNING *`,
      [
        workspaceId,
        projectId,
        requirementId,
        requirement.rows[0].version,
        kind,
        version,
        analysisMode,
        summary,
        JSON.stringify(proposal),
        correlationId,
        actorId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'ok', design: res.rows[0] };
  } catch (err) {
    await rollbackRequirement(client);
    if (err && err.code === '23505') return { status: 'design_version_conflict' };
    throw err;
  } finally {
    client.release();
  }
}
