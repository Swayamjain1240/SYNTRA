// Command Center public response shapes for command rows and details (CORE-10).

export function publicCommand(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    title: row.title,
    objective: row.objective,
    classification: row.classification ?? {},
    status: row.status,
    handoff: row.handoff ?? {},
    correlationId: row.correlation_id,
    idempotencyKey: row.idempotency_key,
    error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    updatedAt: row.updated_at,
  };
}

function publicApproval(row) {
  return {
    id: row.id,
    gate: row.gate,
    status: row.status,
    scope: row.scope ?? {},
    requestedByUserId: row.requested_by_user_id,
    decidedByUserId: row.decided_by_user_id,
    decisionNote: row.decision_note,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

export function publicCommandDetail(detail) {
  return {
    ...publicCommand(detail.command),
    approvals: detail.approvals.map(publicApproval),
    workflows: detail.workflows.map((row) => ({
      id: row.id,
      division: row.division,
      title: row.title,
      status: row.status,
      correlationId: row.correlation_id,
      error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
      createdAt: row.created_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
    })),
    results: detail.tasks
      .filter((task) => task.status === 'SUCCEEDED' && typeof task.result_summary === 'string' && task.result_summary.length > 0)
      .map((task) => ({
        workflowId: task.workflow_id,
        division: task.division,
        taskKey: task.task_key,
        title: task.title,
        summary: task.result_summary,
      })),
  };
}
