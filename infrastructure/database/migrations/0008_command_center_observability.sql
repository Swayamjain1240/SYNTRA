-- SYNTRA CORE-10 — Command Center, observability indexes and in-app notifications.
-- Command requests coordinate division workflows and an explicit, approved AEGIS handoff.
-- Notifications are workspace- and user-scoped records with an optional dedupe key.

CREATE TABLE command_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  objective text NOT NULL CHECK (char_length(objective) BETWEEN 1 AND 4000),
  classification jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(classification) = 'object'),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'AWAITING_APPROVAL', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')),
  handoff jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(handoff) = 'object'),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 120),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 120),
  error_message text CHECK (error_message IS NULL OR char_length(error_message) <= 2000),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX command_requests_idempotency_key
  ON command_requests (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX command_requests_workspace_created_idx
  ON command_requests (workspace_id, created_at DESC, id DESC);
CREATE INDEX command_requests_workspace_status_idx ON command_requests (workspace_id, status);

CREATE TRIGGER command_requests_set_updated_at
  BEFORE UPDATE ON command_requests
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE command_workflows (
  workspace_id uuid NOT NULL,
  command_id uuid NOT NULL,
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  workflow_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (command_id, division),
  UNIQUE (workspace_id, workflow_id),
  FOREIGN KEY (workspace_id, command_id)
    REFERENCES command_requests (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, workflow_id)
    REFERENCES workflows (workspace_id, id) ON DELETE CASCADE
);

CREATE INDEX command_workflows_workspace_workflow_idx
  ON command_workflows (workspace_id, workflow_id);

CREATE TABLE command_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  command_id uuid NOT NULL,
  gate text NOT NULL CHECK (gate IN ('command_plan', 'aegis_handoff')),
  scope jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(scope) = 'object'),
  status text NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  requested_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  decision_note text CHECK (decision_note IS NULL OR char_length(decision_note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  FOREIGN KEY (workspace_id, command_id)
    REFERENCES command_requests (workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX command_approvals_pending_gate
  ON command_approvals (command_id, gate) WHERE status = 'PENDING';
CREATE INDEX command_approvals_command_idx
  ON command_approvals (workspace_id, command_id, created_at, id);

CREATE FUNCTION prevent_command_approval_redecision() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR OLD.status <> 'PENDING' THEN
    RAISE EXCEPTION 'command approval decision is final';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER command_approvals_final
  BEFORE UPDATE OR DELETE ON command_approvals
  FOR EACH ROW EXECUTE FUNCTION prevent_command_approval_redecision();

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind ~ '^[a-z][a-z0-9_.]{1,79}$'),
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 1000),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object'),
  dedupe_key text CHECK (dedupe_key IS NULL OR char_length(dedupe_key) BETWEEN 1 AND 200),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX notifications_dedupe_key
  ON notifications (workspace_id, user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX notifications_inbox_idx
  ON notifications (workspace_id, user_id, created_at DESC, id DESC);
CREATE INDEX notifications_unread_idx
  ON notifications (workspace_id, user_id) WHERE read_at IS NULL;

-- Correlation lookups for NFR-05 traces and audit filters for the observability API.
CREATE INDEX workflows_workspace_correlation_idx ON workflows (workspace_id, correlation_id);
CREATE INDEX agent_runs_workspace_correlation_idx ON agent_runs (workspace_id, correlation_id);
CREATE INDEX background_jobs_workspace_correlation_idx ON background_jobs (workspace_id, correlation_id);
CREATE INDEX llm_usage_workspace_correlation_idx ON llm_usage (workspace_id, correlation_id);
CREATE INDEX audit_events_workspace_action_idx ON audit_events (workspace_id, action, created_at DESC);
CREATE INDEX audit_events_workspace_division_idx ON audit_events (workspace_id, division, created_at DESC);
