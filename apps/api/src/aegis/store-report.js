// Read queries for the deterministic aggregate investigation report (AEG-10).
// Evidence content is never selected.

const EVIDENCE_METADATA_COLUMNS = `id, workspace_id, investigation_id, filename, kind, source,
  collected_at, ingested_at, sha256, size_bytes, uploaded_by_user_id, correlation_id, created_at`;

export function createReportReads(pool) {
  return {
    async getInvestigationReportData({ workspaceId, investigationId }) {
      const invRes = await pool.query(
        'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND id = $2',
        [workspaceId, investigationId],
      );
      if (!invRes.rowCount) return null;
      const [evidenceRes, workflowsRes, tasksRes, analysesRes] = await Promise.all([
        pool.query(
          `SELECT ${EVIDENCE_METADATA_COLUMNS} FROM aegis_evidence
           WHERE workspace_id = $1 AND investigation_id = $2
           ORDER BY ingested_at DESC, id DESC LIMIT 100`,
          [workspaceId, investigationId],
        ),
        pool.query(
          `SELECT id, title, status, correlation_id, started_at, finished_at, created_at
           FROM workflows
           WHERE workspace_id = $1 AND investigation_id = $2 AND division = 'aegis'
           ORDER BY created_at DESC, id DESC LIMIT 50`,
          [workspaceId, investigationId],
        ),
        pool.query(
          `SELECT t.workflow_id, t.task_key, t.position, t.title, t.status, t.result_summary,
                  a.role AS agent_role, a.slug AS agent_slug, r.result
           FROM workflow_tasks t
           JOIN workflows w ON w.id = t.workflow_id AND w.workspace_id = t.workspace_id
           LEFT JOIN agents a ON a.id = t.agent_id AND a.workspace_id = t.workspace_id
           LEFT JOIN agent_runs r ON r.id = t.run_id AND r.workspace_id = t.workspace_id
           WHERE w.workspace_id = $1 AND w.investigation_id = $2 AND w.division = 'aegis'
           ORDER BY w.created_at DESC, w.id, t.position, t.id LIMIT 200`,
          [workspaceId, investigationId],
        ),
        pool.query(
          `SELECT id, evidence_id, format, line_count, truncated, result_sha256, created_at,
                  jsonb_array_length(COALESCE(result->'indicators', '[]'::jsonb))::int AS indicator_count,
                  result->'details'->'levels' AS levels
           FROM aegis_evidence_analyses
           WHERE workspace_id = $1 AND investigation_id = $2
           ORDER BY created_at DESC, id DESC LIMIT 100`,
          [workspaceId, investigationId],
        ),
      ]);
      return {
        investigation: invRes.rows[0],
        evidence: evidenceRes.rows,
        workflows: workflowsRes.rows,
        tasks: tasksRes.rows,
        analyses: analysesRes.rows,
      };
    },
  };
}
