// GENESIS project public response shapes (GEN-01).

export function publicProject(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    objective: row.objective,
    stack: Array.isArray(row.stack) ? row.stack : [],
    constraints: Array.isArray(row.constraints) ? row.constraints : [],
    status: row.status,
    correlationId: row.correlation_id,
    idempotencyKey: row.idempotency_key,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    configuredAt: row.configured_at,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
  };
}

export function publicProjectWorkflow(row) {
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

export function publicRosterAgent(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    slug: row.slug,
    name: row.name,
    division: row.division,
    role: row.role,
    lifecycleState: row.lifecycle_state,
    version: row.version ?? null,
    capabilities: Array.isArray(row.capabilities) ? row.capabilities : [],
    createdAt: row.created_at,
  };
}

export function publicRequirement(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    version: row.version,
    status: row.status,
    analysisMode: row.analysis_mode,
    derivedFromVersion: row.derived_from_version ?? null,
    summary: row.summary,
    productBrief: row.product_brief ?? null,
    functionalRequirements: Array.isArray(row.functional_requirements) ? row.functional_requirements : [],
    nonFunctionalRequirements: Array.isArray(row.non_functional_requirements)
      ? row.non_functional_requirements
      : [],
    constraints: Array.isArray(row.constraints) ? row.constraints : [],
    assumptions: Array.isArray(row.assumptions) ? row.assumptions : [],
    unresolvedQuestions: Array.isArray(row.unresolved_questions) ? row.unresolved_questions : [],
    correlationId: row.correlation_id,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
    reviewedByUserId: row.reviewed_by_user_id,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
  };
}

export function publicDesign(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    requirementId: row.requirement_id,
    requirementVersion: row.requirement_version,
    kind: row.kind,
    version: row.version,
    status: row.status,
    analysisMode: row.analysis_mode,
    summary: row.summary,
    proposal: row.proposal,
    correlationId: row.correlation_id,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
    reviewedByUserId: row.reviewed_by_user_id,
    reviewedAt: row.reviewed_at,
    reviewNote: row.review_note,
  };
}

export function publicProjectDetail(project, workflows) {
  return {
    ...publicProject(project),
    workflows: workflows.map(publicProjectWorkflow),
  };
}
