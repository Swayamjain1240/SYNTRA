// Read queries and transactional helpers for GENESIS requirements (GEN-03).
// Requirement rows are always scoped by workspace and project (NFR-08).

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';
import { DIVISION } from './context.js';

export const REQUIREMENT_COLUMNS = `id, workspace_id, project_id, version, status, analysis_mode,
  derived_from_version, summary, product_brief, functional_requirements,
  non_functional_requirements, constraints, assumptions, unresolved_questions,
  correlation_id, created_by_user_id, created_at, updated_at, submitted_at,
  reviewed_by_user_id, reviewed_at, review_note`;

export async function rollbackRequirement(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

// Lock the workspace row and re-check membership, project permission and GENESIS division.
export async function checkRequirementActor(client, workspaceId, actorId) {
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

export async function nextRequirementVersion(client, workspaceId, projectId) {
  const res = await client.query(
    'SELECT COALESCE(MAX(version), 0) + 1 AS next FROM genesis_requirements WHERE workspace_id = $1 AND project_id = $2',
    [workspaceId, projectId],
  );
  return Number(res.rows[0].next);
}

export function createRequirementReads(pool) {
  return {
    async listRequirements({ workspaceId, projectId, status = null }) {
      const res = await pool.query(
        `SELECT ${REQUIREMENT_COLUMNS} FROM genesis_requirements
         WHERE workspace_id = $1 AND project_id = $2 AND ($3::text IS NULL OR status = $3)
         ORDER BY version DESC LIMIT 100`,
        [workspaceId, projectId, status],
      );
      return res.rows;
    },

    async getRequirement({ workspaceId, projectId, requirementId }) {
      const res = await pool.query(
        `SELECT ${REQUIREMENT_COLUMNS} FROM genesis_requirements
         WHERE workspace_id = $1 AND project_id = $2 AND id = $3`,
        [workspaceId, projectId, requirementId],
      );
      return res.rows[0] ?? null;
    },

    async getApprovedRequirement({ workspaceId, projectId }) {
      const res = await pool.query(
        `SELECT ${REQUIREMENT_COLUMNS} FROM genesis_requirements
         WHERE workspace_id = $1 AND project_id = $2 AND status = 'APPROVED'`,
        [workspaceId, projectId],
      );
      return res.rows[0] ?? null;
    },
  };
}

// Create a new DRAFT version from analyzed content. A project lock serializes version numbers.
export async function createRequirementTx(
  pool,
  { workspaceId, projectId, actorId, correlationId, content, productBrief },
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
    const version = await nextRequirementVersion(client, workspaceId, projectId);
    const res = await client.query(
      `INSERT INTO genesis_requirements
         (workspace_id, project_id, version, analysis_mode, summary, product_brief,
          functional_requirements, non_functional_requirements, constraints,
          assumptions, unresolved_questions, correlation_id, created_by_user_id)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, $12, $13)
       RETURNING *`,
      [
        workspaceId,
        projectId,
        version,
        content.analysisMode,
        content.summary,
        productBrief === null ? null : JSON.stringify(productBrief),
        JSON.stringify(content.functionalRequirements),
        JSON.stringify(content.nonFunctionalRequirements),
        JSON.stringify(content.constraints),
        JSON.stringify(content.assumptions),
        JSON.stringify(content.unresolvedQuestions),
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
