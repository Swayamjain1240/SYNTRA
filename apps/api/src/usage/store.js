// PostgreSQL persistence for the LLM usage ledger (CORE-08).
// Usage rows are append-only; only insert and read queries exist here.

export function createUsageStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async insert(row) {
      const res = await pool.query(
        `INSERT INTO llm_usage
           (workspace_id, workflow_id, task_id, run_id, agent_id, correlation_id,
            provider, model, prompt_version, model_version, fallback_used, fallback_provider,
            task_class, status, prompt_tokens, completion_tokens,
            total_tokens, tokens_estimated, latency_ms, estimated_cost_usd,
            cost_estimated, attempts, request_id, error_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16,
                 $17, $18, $19, $20, $21, $22, $23, $24)
         RETURNING *`,
        [
          row.workspaceId,
          row.workflowId,
          row.taskId,
          row.runId,
          row.agentId,
          row.correlationId,
          row.provider,
          row.model,
          row.promptVersion,
          row.modelVersion,
          row.fallbackUsed,
          row.fallbackProvider,
          row.taskClass,
          row.status,
          row.promptTokens,
          row.completionTokens,
          row.totalTokens,
          row.tokensEstimated,
          row.latencyMs,
          row.estimatedCostUsd,
          row.costEstimated,
          row.attempts,
          row.requestId,
          row.errorCode,
        ],
      );
      return res.rows[0];
    },

    async list({ workspaceId, workflowId = null, provider = null, limit = 50 }) {
      const res = await pool.query(
        `SELECT * FROM llm_usage
         WHERE workspace_id = $1
           AND ($2::uuid IS NULL OR workflow_id = $2)
           AND ($3::text IS NULL OR provider = $3)
         ORDER BY created_at DESC, id DESC
         LIMIT $4`,
        [workspaceId, workflowId, provider, limit],
      );
      return res.rows;
    },

    async getTotals({ workspaceId, workflowId = null, provider = null }) {
      const res = await pool.query(
        `SELECT count(*)::int AS requests,
                count(*) FILTER (WHERE status = 'ok')::int AS ok_requests,
                count(*) FILTER (WHERE status = 'failed')::int AS failed_requests,
                count(*) FILTER (WHERE status = 'denied')::int AS denied_requests,
                COALESCE(SUM(prompt_tokens), 0)::int AS prompt_tokens,
                COALESCE(SUM(completion_tokens), 0)::int AS completion_tokens,
                COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
                COALESCE(SUM(latency_ms), 0)::int AS total_latency_ms,
                COALESCE(SUM(estimated_cost_usd), 0)::float8 AS estimated_cost_usd
         FROM llm_usage
         WHERE workspace_id = $1
           AND ($2::uuid IS NULL OR workflow_id = $2)
           AND ($3::text IS NULL OR provider = $3)`,
        [workspaceId, workflowId, provider],
      );
      return res.rows[0];
    },

    async getByModel({ workspaceId, workflowId = null, provider = null }) {
      const res = await pool.query(
        `SELECT provider, model, count(*)::int AS requests,
                COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
                COALESCE(SUM(estimated_cost_usd), 0)::float8 AS estimated_cost_usd
         FROM llm_usage
         WHERE workspace_id = $1
           AND ($2::uuid IS NULL OR workflow_id = $2)
           AND ($3::text IS NULL OR provider = $3)
         GROUP BY provider, model
         ORDER BY requests DESC, provider, model
         LIMIT 50`,
        [workspaceId, workflowId, provider],
      );
      return res.rows;
    },

    async getByWorkflow({ workspaceId, workflowId = null, provider = null }) {
      const res = await pool.query(
        `SELECT workflow_id, count(*)::int AS requests,
                COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
                COALESCE(SUM(estimated_cost_usd), 0)::float8 AS estimated_cost_usd
         FROM llm_usage
         WHERE workspace_id = $1
           AND ($2::uuid IS NULL OR workflow_id = $2)
           AND ($3::text IS NULL OR provider = $3)
         GROUP BY workflow_id
         ORDER BY requests DESC, workflow_id
         LIMIT 50`,
        [workspaceId, workflowId, provider],
      );
      return res.rows;
    },

    async getWorkflowCost({ workspaceId, workflowId }) {
      const res = await pool.query(
        `SELECT COALESCE(SUM(estimated_cost_usd), 0)::float8 AS used_usd
         FROM llm_usage
         WHERE workspace_id = $1 AND workflow_id = $2`,
        [workspaceId, workflowId],
      );
      return Number(res.rows[0]?.used_usd ?? 0);
    },

    async countToday({ workspaceId, workflowId = null }) {
      const res = await pool.query(
        `SELECT count(*)::int AS n
         FROM llm_usage
         WHERE workspace_id = $1
           AND status IN ('ok', 'failed')
           AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
           AND ($2::uuid IS NULL OR workflow_id = $2)`,
        [workspaceId, workflowId],
      );
      return res.rows[0].n;
    },
  };
}
