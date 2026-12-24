// PostgreSQL persistence for the durable background job queue (CORE-07).
// Claims use FOR UPDATE SKIP LOCKED and a lease. Rows keep their attempt count.

export function createJobStore(pool) {
  return {
    async enqueue({
      workspaceId = null,
      queue = 'core',
      jobType,
      payload = {},
      maxAttempts = 3,
      idempotencyKey = null,
      correlationId,
      runAt = null,
    }) {
      const res = await pool.query(
        `INSERT INTO background_jobs
           (workspace_id, queue, job_type, payload, max_attempts, idempotency_key,
            correlation_id, run_at)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, COALESCE($8::timestamptz, now()))
         RETURNING *`,
        [
          workspaceId,
          queue,
          jobType,
          JSON.stringify(payload),
          maxAttempts,
          idempotencyKey,
          correlationId,
          runAt,
        ],
      );
      return res.rows[0];
    },

    async claimNext({ queue = 'core', workerId, leaseMs = 60000 } = {}) {
      const res = await pool.query(
        `WITH next AS (
           SELECT id FROM background_jobs
           WHERE status = 'pending' AND queue = $1 AND run_at <= now()
           ORDER BY run_at, id
           FOR UPDATE SKIP LOCKED
           LIMIT 1
         )
         UPDATE background_jobs j
         SET status = 'running',
             attempts = j.attempts + 1,
             lease_owner = $2,
             lease_expires_at = now() + ($3::int * interval '1 millisecond'),
             last_error_code = NULL
         FROM next
         WHERE j.id = next.id
         RETURNING j.*`,
        [queue, workerId, leaseMs],
      );
      return res.rows[0] ?? null;
    },

    async complete(jobId) {
      await pool.query(
        `UPDATE background_jobs
         SET status = 'succeeded', lease_owner = NULL, lease_expires_at = NULL,
             finished_at = now()
         WHERE id = $1 AND status = 'running'`,
        [jobId],
      );
    },

    async releaseForRetry({ jobId, errorCode, delayMs }) {
      await pool.query(
        `UPDATE background_jobs
         SET status = 'pending', lease_owner = NULL, lease_expires_at = NULL,
             last_error_code = $2, run_at = now() + ($3::int * interval '1 millisecond')
         WHERE id = $1 AND status = 'running'`,
        [jobId, errorCode, delayMs],
      );
    },

    async deadLetter({ jobId, errorCode }) {
      await pool.query(
        `UPDATE background_jobs
         SET status = 'dead_letter', lease_owner = NULL, lease_expires_at = NULL,
             last_error_code = $2, finished_at = now()
         WHERE id = $1 AND status = 'running'`,
        [jobId, errorCode],
      );
    },

    async cancelForRun({ workspaceId, runId }) {
      await pool.query(
        `UPDATE background_jobs
         SET status = 'cancelled', lease_owner = NULL, lease_expires_at = NULL,
             finished_at = now()
         WHERE workspace_id = $1 AND job_type = 'agent.run'
           AND payload->>'runId' = $2 AND status IN ('pending', 'running')`,
        [workspaceId, runId],
      );
    },

    async reapStale() {
      const res = await pool.query(
        `UPDATE background_jobs
         SET status = CASE WHEN attempts >= max_attempts THEN 'dead_letter' ELSE 'pending' END,
             run_at = CASE WHEN attempts >= max_attempts THEN run_at ELSE now() END,
             finished_at = CASE WHEN attempts >= max_attempts THEN now() ELSE NULL END,
             last_error_code = 'lease_expired',
             lease_owner = NULL,
             lease_expires_at = NULL
         WHERE status = 'running' AND lease_owner IS NOT NULL
           AND lease_expires_at IS NOT NULL AND lease_expires_at < now()
         RETURNING *`,
      );
      return res.rows;
    },

    async getById(jobId) {
      const res = await pool.query('SELECT * FROM background_jobs WHERE id = $1', [jobId]);
      return res.rows[0] ?? null;
    },
  };
}
