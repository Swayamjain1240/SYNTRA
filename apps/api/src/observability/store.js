// Read-only PostgreSQL queries for workspace observability, audit and correlation traces (CORE-10).

export function createObservabilityStore(pool) {
  return {
    async getMembership(workspaceId, userId) {
      const res = await pool.query(
        'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
        [workspaceId, userId],
      );
      return res.rows[0]?.role ?? null;
    },

    async getOverview({ workspaceId, divisions }) {
      const [workflowCounts, recentWorkflows, workflowDuration, taskCounts, runCounts,
        recentFailures, jobCounts, staleLeases, workflowApprovals, commandApprovals,
        commandCounts, recentAudit] = await Promise.all([
        pool.query(
          `SELECT status, count(*)::int AS n FROM workflows
           WHERE workspace_id = $1 AND division = ANY($2::text[]) GROUP BY status`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT id, division, title, status, correlation_id, error_code, created_at, finished_at
           FROM workflows
           WHERE workspace_id = $1 AND division = ANY($2::text[])
           ORDER BY created_at DESC, id DESC LIMIT 10`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT count(*)::int AS completed,
                  COALESCE(AVG(EXTRACT(EPOCH FROM (finished_at - created_at)) * 1000), 0)::int AS avg_duration_ms
           FROM workflows
           WHERE workspace_id = $1 AND division = ANY($2::text[])
             AND status = 'COMPLETED' AND finished_at IS NOT NULL`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT status, count(*)::int AS n,
                  count(*) FILTER (WHERE attempt_count > 1)::int AS retried
           FROM workflow_tasks WHERE workspace_id = $1 GROUP BY status`,
          [workspaceId],
        ),
        pool.query(
          `SELECT status, count(*)::int AS n FROM agent_runs
           WHERE workspace_id = $1 AND division = ANY($2::text[]) GROUP BY status`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT id, workflow_id, agent_id, division, status, error_code, created_at
           FROM agent_runs
           WHERE workspace_id = $1 AND division = ANY($2::text[])
             AND status IN ('FAILED', 'TIMED_OUT')
           ORDER BY created_at DESC, id DESC LIMIT 5`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT queue, status, count(*)::int AS n FROM background_jobs
           WHERE workspace_id = $1 AND queue = ANY($2::text[])
           GROUP BY queue, status`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT count(*)::int AS n FROM background_jobs
           WHERE workspace_id = $1 AND queue = ANY($2::text[]) AND status = 'running'
             AND lease_expires_at IS NOT NULL AND lease_expires_at < now()`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT a.id, a.gate, a.workflow_id, w.division, w.title, a.created_at
           FROM workflow_approvals a
           JOIN workflows w ON w.workspace_id = a.workspace_id AND w.id = a.workflow_id
           WHERE a.workspace_id = $1 AND a.status = 'PENDING' AND w.division = ANY($2::text[])
           ORDER BY a.created_at, a.id LIMIT 20`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT ca.id, ca.gate, ca.command_id, cr.title, cr.classification->'divisions' AS divisions,
                  ca.created_at
           FROM command_approvals ca
           JOIN command_requests cr ON cr.workspace_id = ca.workspace_id AND cr.id = ca.command_id
           WHERE ca.workspace_id = $1 AND ca.status = 'PENDING'
             AND (cr.classification->'divisions') <@ to_jsonb($2::text[])
           ORDER BY ca.created_at, ca.id LIMIT 20`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT status, count(*)::int AS n FROM command_requests
           WHERE workspace_id = $1 AND (classification->'divisions') <@ to_jsonb($2::text[])
           GROUP BY status`,
          [workspaceId, divisions],
        ),
        pool.query(
          `SELECT id, action, resource_type, resource_id, division, outcome, created_at
           FROM audit_events
           WHERE workspace_id = $1
             AND (division IS NULL OR division = 'core' OR division = ANY($2::text[]))
           ORDER BY created_at DESC, id DESC LIMIT 10`,
          [workspaceId, divisions],
        ),
      ]);
      return {
        workflowCounts: workflowCounts.rows,
        recentWorkflows: recentWorkflows.rows,
        workflowDuration: workflowDuration.rows[0],
        taskCounts: taskCounts.rows,
        runCounts: runCounts.rows,
        recentFailures: recentFailures.rows,
        jobCounts: jobCounts.rows,
        staleLeases: staleLeases.rows[0].n,
        workflowApprovals: workflowApprovals.rows,
        commandApprovals: commandApprovals.rows,
        commandCounts: commandCounts.rows,
        recentAudit: recentAudit.rows,
      };
    },

    async listAudit({
      workspaceId,
      divisions,
      action = null,
      outcome = null,
      division = null,
      resourceType = null,
      limit = 50,
    }) {
      const res = await pool.query(
        `SELECT id, workspace_id, actor_user_id, action, resource_type, resource_id,
                division, outcome, metadata, created_at
         FROM audit_events
         WHERE workspace_id = $1
           AND (division IS NULL OR division = 'core' OR division = ANY($2::text[]))
           AND ($3::text IS NULL OR action = $3)
           AND ($4::text IS NULL OR outcome = $4)
           AND ($5::text IS NULL OR division = $5)
           AND ($6::text IS NULL OR resource_type = $6)
         ORDER BY created_at DESC, id DESC
         LIMIT $7`,
        [workspaceId, divisions, action, outcome, division, resourceType, limit],
      );
      return res.rows;
    },

    async getTrace({ workspaceId, correlationId, divisions }) {
      const workflows = await pool.query(
        `SELECT id, division, title, status, correlation_id, error_code, created_at, started_at, finished_at
         FROM workflows
         WHERE workspace_id = $1 AND correlation_id = $2 AND division = ANY($3::text[])
         ORDER BY created_at, id`,
        [workspaceId, correlationId, divisions],
      );
      const workflowIds = workflows.rows.map((row) => row.id);
      let tasks = { rows: [] };
      let runs = { rows: [] };
      let usage = { rows: [] };
      if (workflowIds.length) {
        [tasks, runs, usage] = await Promise.all([
          pool.query(
            `SELECT id, workflow_id, task_key, title, status, attempt_count, run_id,
                    error_code, started_at, finished_at
             FROM workflow_tasks
             WHERE workspace_id = $1 AND workflow_id = ANY($2::uuid[])
             ORDER BY workflow_id, position, id`,
            [workspaceId, workflowIds],
          ),
          pool.query(
            `SELECT id, workflow_id, task_id, agent_id, division, status, error_code,
                    started_at, finished_at, created_at
             FROM agent_runs
             WHERE workspace_id = $1 AND workflow_id = ANY($2::uuid[])
             ORDER BY created_at, id`,
            [workspaceId, workflowIds],
          ),
          pool.query(
            `SELECT workflow_id, task_id, run_id, provider, model, task_class, status,
                    prompt_tokens, completion_tokens, total_tokens, latency_ms,
                    estimated_cost_usd, attempts, error_code, created_at
             FROM llm_usage
             WHERE workspace_id = $1 AND workflow_id = ANY($2::uuid[])
             ORDER BY created_at, id`,
            [workspaceId, workflowIds],
          ),
        ]);
      }
      const jobs = await pool.query(
        `SELECT id, queue, job_type, status, attempts, max_attempts, last_error_code,
                correlation_id, created_at, finished_at
         FROM background_jobs
         WHERE workspace_id = $1 AND correlation_id = $2 AND queue = ANY($3::text[])
         ORDER BY created_at, id LIMIT 100`,
        [workspaceId, correlationId, divisions],
      );
      return {
        workflows: workflows.rows,
        tasks: tasks.rows,
        runs: runs.rows,
        usage: usage.rows,
        jobs: jobs.rows,
      };
    },
  };
}
