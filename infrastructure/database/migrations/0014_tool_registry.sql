-- SYNTRA CORE-11 — tool registry and controlled tool execution broker.
-- Tools are workspace- and division-scoped; definitions follow lifecycle states.
-- Tool executions are append-only records of every allowed, failed or denied call.
-- Forward-only; never edit earlier migrations.

CREATE TABLE tools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (name ~ '^[a-z0-9][a-z0-9._:-]{0,119}$'),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  handler text NOT NULL CHECK (handler ~ '^[a-z0-9][a-z0-9._:-]{0,119}$'),
  requires_approval boolean NOT NULL DEFAULT false,
  max_input_bytes integer NOT NULL DEFAULT 4096
    CHECK (max_input_bytes BETWEEN 1 AND 16384),
  max_output_bytes integer NOT NULL DEFAULT 4096
    CHECK (max_output_bytes BETWEEN 1 AND 16384),
  timeout_ms integer NOT NULL DEFAULT 1000
    CHECK (timeout_ms BETWEEN 1 AND 5000),
  lifecycle_state text NOT NULL DEFAULT 'draft'
    CHECK (lifecycle_state IN ('draft', 'active', 'disabled', 'retired')),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, name),
  UNIQUE (workspace_id, id)
);

CREATE INDEX tools_workspace_division_idx ON tools (workspace_id, division, lifecycle_state);
CREATE INDEX tools_workspace_created_idx ON tools (workspace_id, created_at, id);

CREATE TRIGGER tools_set_updated_at
  BEFORE UPDATE ON tools
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Execution rows keep the tool name and division snapshot.
-- Agent references are snapshots without delete cascade so denied calls for unknown
-- agents can still be recorded, and history survives later agent changes.
CREATE TABLE tool_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  tool_id uuid NOT NULL,
  tool_name text NOT NULL CHECK (char_length(tool_name) BETWEEN 1 AND 120),
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  agent_id uuid NOT NULL,
  agent_version_id uuid,
  actor_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  workflow_id uuid,
  task_id uuid,
  run_id uuid,
  approval_id uuid,
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  status text NOT NULL
    CHECK (status IN ('SUCCEEDED', 'FAILED', 'TIMED_OUT', 'DENIED')),
  input_bytes integer NOT NULL DEFAULT 0 CHECK (input_bytes >= 0),
  input_keys jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(input_keys) = 'array'),
  output jsonb,
  output_bytes integer CHECK (output_bytes IS NULL OR output_bytes >= 0),
  duration_ms integer NOT NULL DEFAULT 0 CHECK (duration_ms >= 0),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, tool_id) REFERENCES tools (workspace_id, id) ON DELETE RESTRICT
);

CREATE INDEX tool_executions_workspace_created_idx
  ON tool_executions (workspace_id, created_at DESC, id DESC);
CREATE INDEX tool_executions_workspace_tool_idx
  ON tool_executions (workspace_id, tool_id, created_at DESC, id DESC);
CREATE INDEX tool_executions_workspace_agent_idx
  ON tool_executions (workspace_id, agent_id, created_at DESC);
CREATE INDEX tool_executions_workspace_workflow_idx
  ON tool_executions (workspace_id, workflow_id) WHERE workflow_id IS NOT NULL;

CREATE FUNCTION prevent_tool_execution_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'tool_executions rows are append-only';
END;
$$;

CREATE TRIGGER tool_executions_no_update
  BEFORE UPDATE OR DELETE ON tool_executions
  FOR EACH ROW EXECUTE FUNCTION prevent_tool_execution_mutation();
