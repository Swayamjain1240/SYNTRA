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

export function publicProjectDetail(project, workflows) {
  return {
    ...publicProject(project),
    workflows: workflows.map(publicProjectWorkflow),
  };
}
