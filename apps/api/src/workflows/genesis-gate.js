// GEN-10: GENESIS planning gate and approved requirement/design context loader.
// Project workflows plan and start only when the requirement and both designs are APPROVED.

export const REQUIRED_DESIGN_KINDS = Object.freeze(['architecture', 'database']);

function designByKind(designs) {
  const map = new Map();
  for (const design of Array.isArray(designs) ? designs : []) {
    if (design && design.status === 'APPROVED' && typeof design.kind === 'string') {
      map.set(design.kind, design);
    }
  }
  return map;
}

export function evaluateGenesisGate({ project = null, requirement = null, designs = [] } = {}) {
  if (!project) return 'project_not_found';
  if (project.status !== 'ACTIVE') return 'project_not_active';
  if (!requirement || requirement.status !== 'APPROVED') return 'requirement_not_approved';
  const byKind = designByKind(designs);
  for (const kind of REQUIRED_DESIGN_KINDS) {
    if (!byKind.has(kind)) return 'design_not_approved';
  }
  return null;
}

export function gateVersions({ requirement = null, designs = [] } = {}) {
  const byKind = designByKind(designs);
  return {
    requirementVersion: requirement?.version ?? null,
    architectureVersion: byKind.get('architecture')?.version ?? null,
    databaseVersion: byKind.get('database')?.version ?? null,
  };
}

export async function loadApprovedGenesis({ db, workspaceId, projectId }) {
  const projectRes = await db.query(
    `SELECT id, name, objective, status, stack, constraints FROM genesis_projects
     WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, projectId],
  );
  const project = projectRes.rows[0] ?? null;
  if (!project) return { project: null, requirement: null, designs: [] };
  const requirementRes = await db.query(
    `SELECT id, version, status, summary, functional_requirements, non_functional_requirements,
            constraints, assumptions, unresolved_questions
     FROM genesis_requirements
     WHERE workspace_id = $1 AND project_id = $2 AND status = 'APPROVED'`,
    [workspaceId, projectId],
  );
  const designsRes = await db.query(
    `SELECT id, kind, version, status, summary, proposal FROM genesis_designs
     WHERE workspace_id = $1 AND project_id = $2 AND status = 'APPROVED'
     ORDER BY kind, version DESC LIMIT 2`,
    [workspaceId, projectId],
  );
  return {
    project,
    requirement: requirementRes.rows[0] ?? null,
    designs: designsRes.rows,
  };
}
