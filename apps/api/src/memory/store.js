// PostgreSQL persistence for scoped workspace memory (CORE-09).
// All reads filter by workspace, division and optional workflow scope; expired rows are hidden.

export function createMemoryStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getWorkflowScope(workspaceId, workflowId) {
      const res = await pool.query(
        'SELECT id, division FROM workflows WHERE workspace_id = $1 AND id = $2',
        [workspaceId, workflowId],
      );
      return res.rows[0] ?? null;
    },

    async insert(row) {
      const res = await pool.query(
        `INSERT INTO memory_records
           (workspace_id, division, workflow_id, key, kind, content, metadata,
            created_by_user_id, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
         RETURNING *`,
        [
          row.workspaceId,
          row.division,
          row.workflowId,
          row.key,
          row.kind,
          row.content,
          JSON.stringify(row.metadata),
          row.createdByUserId,
          row.expiresAt,
        ],
      );
      return res.rows[0];
    },

    async list({ workspaceId, division, workflowId = null, kind = null, q = null, limit = 50 }) {
      const res = await pool.query(
        `SELECT * FROM memory_records
         WHERE workspace_id = $1 AND division = $2
           AND (expires_at IS NULL OR expires_at > now())
           AND (($3::uuid IS NULL AND workflow_id IS NULL)
                OR ($3::uuid IS NOT NULL AND (workflow_id = $3 OR workflow_id IS NULL)))
           AND ($4::text IS NULL OR kind = $4)
           AND ($5::text IS NULL OR key ILIKE '%' || $5 || '%' OR content ILIKE '%' || $5 || '%')
         ORDER BY created_at DESC, id DESC
         LIMIT $6`,
        [workspaceId, division, workflowId, kind, q, limit],
      );
      return res.rows;
    },

    async listActive({ workspaceId, division, workflowId, limit = 5 }) {
      const res = await pool.query(
        `SELECT id, key, content FROM memory_records
         WHERE workspace_id = $1 AND division = $2
           AND (expires_at IS NULL OR expires_at > now())
           AND (workflow_id = $3 OR workflow_id IS NULL)
         ORDER BY created_at DESC, id DESC
         LIMIT $4`,
        [workspaceId, division, workflowId, limit],
      );
      return res.rows;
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
