-- SYNTRA CORE-09 — workflows, dependency graph, approvals, checkpoints and scoped memory.
-- Workflow/task/approval states follow PDF 03 §8.
-- All durable state lives in PostgreSQL; checkpoints are append-only.

CREATE TABLE workflows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  objective text NOT NULL CHECK (char_length(objective) BETWEEN 1 AND 4000),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'PLANNED', 'AWAITING_APPROVAL', 'RUNNING',
                      'VERIFYING', 'COMPLETED', 'PAUSED', 'FAILED', 'CANCELLED')),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 120),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  max_parallel_tasks integer NOT NULL DEFAULT 4 CHECK (max_parallel_tasks BETWEEN 1 AND 20),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 120),
  error_message text CHECK (error_message IS NULL OR char_length(error_message) <= 2000),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX workflows_idempotency_key
  ON workflows (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX workflows_workspace_created_idx
  ON workflows (workspace_id, created_at DESC, id DESC);
CREATE INDEX workflows_workspace_status_idx ON workflows (workspace_id, status);

CREATE TRIGGER workflows_set_updated_at
  BEFORE UPDATE ON workflows
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE workflow_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  task_key text NOT NULL CHECK (task_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  objective text NOT NULL CHECK (char_length(objective) BETWEEN 1 AND 4000),
  capability text CHECK (capability IS NULL OR capability ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  agent_id uuid NOT NULL,
  max_attempts integer NOT NULL DEFAULT 2 CHECK (max_attempts BETWEEN 1 AND 10),
  attempt_count integer NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'READY', 'RUNNING', 'SUCCEEDED',
                      'RETRY_WAIT', 'BLOCKED', 'FAILED', 'CANCELLED')),
  run_id uuid,
  result_summary text CHECK (result_summary IS NULL OR char_length(result_summary) <= 4000),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 120),
  error_message text CHECK (error_message IS NULL OR char_length(error_message) <= 2000),
  ready_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workflow_id, task_key),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES workflows (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, agent_id)
    REFERENCES agents (workspace_id, id) ON DELETE RESTRICT
);

CREATE INDEX workflow_tasks_workflow_position_idx
  ON workflow_tasks (workspace_id, workflow_id, position, id);
CREATE INDEX workflow_tasks_workspace_status_idx ON workflow_tasks (workspace_id, status);
CREATE INDEX workflow_tasks_run_idx ON workflow_tasks (run_id) WHERE run_id IS NOT NULL;

CREATE TRIGGER workflow_tasks_set_updated_at
  BEFORE UPDATE ON workflow_tasks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE workflow_task_dependencies (
  workspace_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  task_id uuid NOT NULL,
  depends_on_task_id uuid NOT NULL,
  PRIMARY KEY (task_id, depends_on_task_id),
  CHECK (task_id <> depends_on_task_id),
  FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES workflows (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, task_id)
    REFERENCES workflow_tasks (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, depends_on_task_id)
    REFERENCES workflow_tasks (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX workflow_task_dependencies_workflow_idx
  ON workflow_task_dependencies (workspace_id, workflow_id);
CREATE INDEX workflow_task_dependencies_depends_on_idx
  ON workflow_task_dependencies (depends_on_task_id);

CREATE TABLE workflow_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  gate text NOT NULL DEFAULT 'plan' CHECK (char_length(gate) BETWEEN 1 AND 80),
  scope jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(scope) = 'object'),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  requested_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES workflows (workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX workflow_approvals_pending_gate
  ON workflow_approvals (workflow_id, gate) WHERE status = 'PENDING';
CREATE INDEX workflow_approvals_workflow_idx
  ON workflow_approvals (workspace_id, workflow_id, created_at, id);

CREATE FUNCTION prevent_workflow_approval_redecision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'workflow approval decision is final';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER workflow_approvals_final
  BEFORE UPDATE OR DELETE ON workflow_approvals
  FOR EACH ROW EXECUTE FUNCTION prevent_workflow_approval_redecision();

CREATE TABLE workflow_checkpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  workflow_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence >= 1),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  state jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(state) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workflow_id, sequence),
  FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES workflows (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX workflow_checkpoints_workflow_idx
  ON workflow_checkpoints (workspace_id, workflow_id, sequence DESC);

CREATE FUNCTION prevent_workflow_checkpoint_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'workflow_checkpoints is append-only';
END;
$$;

CREATE TRIGGER workflow_checkpoints_no_update
  BEFORE UPDATE OR DELETE ON workflow_checkpoints
  FOR EACH ROW EXECUTE FUNCTION prevent_workflow_checkpoint_mutation();

CREATE TABLE memory_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  workflow_id uuid,
  key text NOT NULL CHECK (key ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  kind text NOT NULL DEFAULT 'fact'
    CHECK (kind IN ('fact', 'note', 'summary', 'reference')),
  content text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 8000),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES workflows (workspace_id, id) ON DELETE CASCADE,
  UNIQUE NULLS NOT DISTINCT (workspace_id, division, workflow_id, key)
);

CREATE INDEX memory_records_scope_created_idx
  ON memory_records (workspace_id, division, created_at DESC, id DESC);
CREATE INDEX memory_records_workflow_idx
  ON memory_records (workspace_id, workflow_id, created_at DESC)
  WHERE workflow_id IS NOT NULL;
CREATE INDEX memory_records_expires_idx
  ON memory_records (workspace_id, expires_at) WHERE expires_at IS NOT NULL;
