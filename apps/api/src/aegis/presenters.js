// AEGIS investigation, scope, authorization and evidence public response shapes (AEG-01, AEG-02).

function publicScope(row) {
  if (!row.scope_defined_at) return null;
  return {
    assets: Array.isArray(row.scope_assets) ? row.scope_assets : [],
    timeRange: { from: row.scope_time_from ?? null, to: row.scope_time_to ?? null },
    exclusions: Array.isArray(row.scope_exclusions) ? row.scope_exclusions : [],
    definedAt: row.scope_defined_at,
    definedByUserId: row.scope_defined_by_user_id ?? null,
  };
}

function publicAuthorization(row) {
  if (!row.authorized_at) return null;
  return {
    authority: row.authorization_authority ?? null,
    reference: row.authorization_reference ?? null,
    grantedByUserId: row.authorized_by_user_id ?? null,
    grantedAt: row.authorized_at,
  };
}

export function publicInvestigation(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    objective: row.objective,
    incidentType: row.incident_type ?? null,
    status: row.status,
    correlationId: row.correlation_id,
    idempotencyKey: row.idempotency_key,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    configuredAt: row.configured_at,
    archivedAt: row.archived_at,
    updatedAt: row.updated_at,
    scope: publicScope(row),
    authorization: publicAuthorization(row),
  };
}

export function publicInvestigationWorkflow(row) {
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

export function publicEvidence(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    investigationId: row.investigation_id,
    filename: row.filename,
    kind: row.kind,
    source: row.source,
    collectedAt: row.collected_at,
    ingestedAt: row.ingested_at,
    sha256: row.sha256,
    sizeBytes: row.size_bytes,
    uploadedByUserId: row.uploaded_by_user_id ?? null,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
  };
}

export function publicEvidenceAnalysis(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    investigationId: row.investigation_id,
    evidenceId: row.evidence_id,
    format: row.format,
    evidenceSha256: row.evidence_sha256,
    resultSha256: row.result_sha256,
    result: row.result,
    lineCount: row.line_count,
    truncated: row.truncated,
    createdByUserId: row.created_by_user_id ?? null,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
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

export function publicInvestigationDetail(investigation, workflows, evidence = [], readiness = null) {
  return {
    ...publicInvestigation(investigation),
    workflows: workflows.map(publicInvestigationWorkflow),
    evidence: evidence.map(publicEvidence),
    ...(readiness ? { readiness } : {}),
  };
}
