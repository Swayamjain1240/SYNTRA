// PostgreSQL persistence for the workspace artifact service (CORE-12).
// Every list query checks workspace membership. Artifact rows are immutable.

export function createArtifactStore(pool) {
  const METADATA_COLUMNS = `id, workspace_id, division, kind, title, filename, media_type,
    description, size_bytes, sha256, workflow_id, task_id, agent_id, run_id,
    created_by_user_id, correlation_id, created_at`;

  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async insertArtifact({ workspaceId, actorId, artifact }) {
      const res = await pool.query(
        `INSERT INTO artifacts
           (workspace_id, division, kind, title, filename, media_type, description,
            size_bytes, sha256, content, workflow_id, task_id, agent_id, run_id,
            created_by_user_id, correlation_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         RETURNING *`,
        [
          workspaceId,
          artifact.division,
          artifact.kind,
          artifact.title,
          artifact.filename,
          artifact.mediaType,
          artifact.description,
          artifact.sizeBytes,
          artifact.sha256,
          artifact.content,
          artifact.workflowId ?? null,
          artifact.taskId ?? null,
          artifact.agentId ?? null,
          artifact.runId ?? null,
          actorId,
          artifact.correlationId,
        ],
      );
      return res.rows[0];
    },

    async listArtifacts({ workspaceId, actorId, divisions, division = null, kind = null, limit = 50 }) {
      const res = await pool.query(
        `SELECT ${METADATA_COLUMNS} FROM artifacts a
         WHERE a.workspace_id = $1
           AND a.division = ANY($2::text[])
           AND ($3::text IS NULL OR a.division = $3)
           AND ($4::text IS NULL OR a.kind = $4)
           AND EXISTS (
             SELECT 1 FROM workspace_members m
             WHERE m.workspace_id = a.workspace_id AND m.user_id = $5
           )
         ORDER BY a.created_at DESC, a.id DESC
         LIMIT $6`,
        [workspaceId, divisions, division, kind, actorId, limit],
      );
      return res.rows;
    },

    async getArtifact({ workspaceId, artifactId }) {
      const res = await pool.query(
        'SELECT * FROM artifacts WHERE workspace_id = $1 AND id = $2',
        [workspaceId, artifactId],
      );
      return res.rows[0] ?? null;
    },

    async deleteArtifact({ workspaceId, artifactId }) {
      const res = await pool.query(
        'DELETE FROM artifacts WHERE workspace_id = $1 AND id = $2 RETURNING id',
        [workspaceId, artifactId],
      );
      return Boolean(res.rowCount);
    },

    async getWorkflow({ workspaceId, workflowId }) {
      const res = await pool.query(
        'SELECT id, division FROM workflows WHERE workspace_id = $1 AND id = $2',
        [workspaceId, workflowId],
      );
      return res.rows[0] ?? null;
    },

    async getTask({ workspaceId, taskId }) {
      const res = await pool.query(
        `SELECT t.id, t.workflow_id, t.agent_id, w.division
         FROM workflow_tasks t
         JOIN workflows w ON w.workspace_id = t.workspace_id AND w.id = t.workflow_id
         WHERE t.workspace_id = $1 AND t.id = $2`,
        [workspaceId, taskId],
      );
      return res.rows[0] ?? null;
    },

    async getAgent({ workspaceId, agentId }) {
      const res = await pool.query(
        'SELECT id, division FROM agents WHERE workspace_id = $1 AND id = $2',
        [workspaceId, agentId],
      );
      return res.rows[0] ?? null;
    },

    async getRun({ workspaceId, runId }) {
      const res = await pool.query(
        `SELECT id, workflow_id, task_id, agent_id, division
         FROM agent_runs WHERE workspace_id = $1 AND id = $2`,
        [workspaceId, runId],
      );
      return res.rows[0] ?? null;
    },

    async audit({
      actorUserId = null,
      workspaceId = null,
      action,
      resourceType = null,
      resourceId = null,
      outcome = 'ok',
      division = 'core',
      metadata = {},
    }) {
      await pool.query(
        `INSERT INTO audit_events
           (workspace_id, actor_user_id, action, resource_type, resource_id, outcome, division, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        [
          workspaceId,
          actorUserId,
          action,
          resourceType,
          resourceId,
          outcome,
          division,
          JSON.stringify(metadata),
        ],
      );
    },
  };
}
