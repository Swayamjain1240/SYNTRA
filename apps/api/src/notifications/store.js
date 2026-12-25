// PostgreSQL persistence for in-app notifications (CORE-10).

export function createNotificationStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async listMembers(workspaceId) {
      const res = await pool.query(
        'SELECT user_id, role FROM workspace_members WHERE workspace_id = $1',
        [workspaceId],
      );
      return res.rows;
    },

    async insert(row) {
      const res = await pool.query(
        `INSERT INTO notifications
           (workspace_id, user_id, kind, severity, title, body, payload, dedupe_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (workspace_id, user_id, dedupe_key) WHERE dedupe_key IS NOT NULL
         DO NOTHING
         RETURNING *`,
        [
          row.workspaceId,
          row.userId,
          row.kind,
          row.severity,
          row.title,
          row.body,
          JSON.stringify(row.payload),
          row.dedupeKey,
        ],
      );
      return res.rows[0] ?? null;
    },

    async list({ workspaceId, userId, status = null, limit = 50 }) {
      const res = await pool.query(
        `SELECT * FROM notifications
         WHERE workspace_id = $1 AND user_id = $2
           AND ($3::text IS NULL
             OR ($3 = 'unread' AND read_at IS NULL)
             OR ($3 = 'read' AND read_at IS NOT NULL))
         ORDER BY created_at DESC, id DESC
         LIMIT $4`,
        [workspaceId, userId, status, limit],
      );
      return res.rows;
    },

    async unreadCount({ workspaceId, userId }) {
      const res = await pool.query(
        `SELECT count(*)::int AS n FROM notifications
         WHERE workspace_id = $1 AND user_id = $2 AND read_at IS NULL`,
        [workspaceId, userId],
      );
      return res.rows[0].n;
    },

    async getForUser({ workspaceId, userId, notificationId }) {
      const res = await pool.query(
        'SELECT * FROM notifications WHERE workspace_id = $1 AND user_id = $2 AND id = $3',
        [workspaceId, userId, notificationId],
      );
      return res.rows[0] ?? null;
    },

    async markRead({ workspaceId, userId, notificationId }) {
      const res = await pool.query(
        `UPDATE notifications
         SET read_at = COALESCE(read_at, now())
         WHERE workspace_id = $1 AND user_id = $2 AND id = $3
         RETURNING *`,
        [workspaceId, userId, notificationId],
      );
      return res.rows[0] ?? null;
    },

    async markAllRead({ workspaceId, userId }) {
      const res = await pool.query(
        `UPDATE notifications
         SET read_at = now()
         WHERE workspace_id = $1 AND user_id = $2 AND read_at IS NULL`,
        [workspaceId, userId],
      );
      return res.rowCount;
    },

    async getWorkflowRecipient({ workspaceId = null, workflowId }) {
      const res = await pool.query(
        `SELECT id, workspace_id, division, created_by_user_id
         FROM workflows
         WHERE id = $2 AND ($1::uuid IS NULL OR workspace_id = $1)`,
        [workspaceId, workflowId],
      );
      return res.rows[0] ?? null;
    },
  };
}
