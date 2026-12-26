// Read queries and audit writes for the GENESIS project store (GEN-01).

export function createProjectReads(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getProject({ workspaceId, projectId }) {
      const res = await pool.query(
        'SELECT * FROM genesis_projects WHERE workspace_id = $1 AND id = $2',
        [workspaceId, projectId],
      );
      return res.rows[0] ?? null;
    },

    async listProjects({ workspaceId, status = null }) {
      const res = await pool.query(
        `SELECT * FROM genesis_projects
         WHERE workspace_id = $1 AND ($2::text IS NULL OR status = $2)
         ORDER BY created_at DESC, id DESC LIMIT 100`,
        [workspaceId, status],
      );
      return res.rows;
    },

    async getProjectDetail({ workspaceId, projectId }) {
      const project = await this.getProject({ workspaceId, projectId });
      if (!project) return null;
      const workflows = await pool.query(
        `SELECT id, title, status, correlation_id, created_at, started_at, finished_at
         FROM workflows
         WHERE workspace_id = $1 AND project_id = $2
         ORDER BY created_at DESC, id DESC LIMIT 50`,
        [workspaceId, projectId],
      );
      return { project, workflows: workflows.rows };
    },

    async getAgentBySlug({ workspaceId, slug }) {
      const res = await pool.query(
        `SELECT a.*, v.version, v.capabilities
         FROM agents a
         LEFT JOIN LATERAL (
           SELECT version, capabilities FROM agent_versions
           WHERE workspace_id = a.workspace_id AND agent_id = a.id
           ORDER BY created_at DESC, id DESC LIMIT 1
         ) v ON true
         WHERE a.workspace_id = $1 AND a.slug = $2`,
        [workspaceId, slug],
      );
      return res.rows[0] ?? null;
    },

    async audit({
      actorUserId = null,
      workspaceId = null,
      action,
      resourceType = 'project',
      resourceId = null,
      outcome = 'ok',
      division = 'genesis',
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
