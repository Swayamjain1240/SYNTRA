-- SYNTRA CORE-07 — agent run records and durable background jobs.
-- Run states follow PDF 03 §8: CREATED -> ACTIVE -> terminal state.
-- Jobs are leased, retried with a bounded attempt count and dead-lettered.
-- Forward-only; never edit earlier migrations.

ALTER TABLE agent_versions
  ADD CONSTRAINT agent_versions_workspace_agent_id_key UNIQUE (workspace_id, agent_id, id);

CREATE TABLE agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  agent_id uuid NOT NULL,
  agent_version_id uuid NOT NULL,
  task_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  contract_version text NOT NULL DEFAULT '1.0' CHECK (contract_version ~ '^[0-9]+\.[0-9]+$'),
  status text NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED', 'ACTIVE', 'SUCCEEDED', 'FAILED', 'TIMED_OUT', 'CANCELLED')),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 120),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  task jsonb NOT NULL CHECK (jsonb_typeof(task) = 'object'),
  result jsonb CHECK (result IS NULL OR jsonb_typeof(result) = 'object'),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 120),
  error_message text CHECK (error_message IS NULL OR char_length(error_message) <= 2000),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, agent_id, agent_version_id)
    REFERENCES agent_versions (workspace_id, agent_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX agent_runs_idempotency_key
  ON agent_runs (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX agent_runs_workspace_agent_created_idx
  ON agent_runs (workspace_id, agent_id, created_at DESC, id DESC);
CREATE INDEX agent_runs_workspace_status_idx ON agent_runs (workspace_id, status);

CREATE TRIGGER agent_runs_set_updated_at
  BEFORE UPDATE ON agent_runs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE background_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  queue text NOT NULL DEFAULT 'core' CHECK (queue IN ('core', 'genesis', 'aegis')),
  job_type text NOT NULL CHECK (char_length(job_type) BETWEEN 1 AND 80),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'succeeded', 'failed', 'cancelled', 'dead_letter')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  run_at timestamptz NOT NULL DEFAULT now(),
  lease_owner text CHECK (lease_owner IS NULL OR char_length(lease_owner) <= 120),
  lease_expires_at timestamptz,
  last_error_code text CHECK (last_error_code IS NULL OR char_length(last_error_code) BETWEEN 1 AND 120),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 120),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE UNIQUE INDEX background_jobs_idempotency_key
  ON background_jobs (queue, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX background_jobs_claim_idx ON background_jobs (queue, status, run_at, id);
CREATE INDEX background_jobs_lease_idx
  ON background_jobs (status, lease_expires_at) WHERE status = 'running';

CREATE TRIGGER background_jobs_set_updated_at
  BEFORE UPDATE ON background_jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
