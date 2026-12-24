-- SYNTRA CORE-06 — agent registry and versioned permission profiles.
-- Workspace-scoped agents; every version is immutable history. Never edit earlier migrations.

CREATE TABLE agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  role text NOT NULL CHECK (char_length(role) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  lifecycle_state text NOT NULL DEFAULT 'draft'
    CHECK (lifecycle_state IN ('draft', 'active', 'disabled', 'retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug),
  UNIQUE (workspace_id, id)
);

CREATE INDEX agents_workspace_division_idx ON agents (workspace_id, division, lifecycle_state);
CREATE INDEX agents_workspace_created_idx ON agents (workspace_id, created_at, id);

CREATE TRIGGER agents_set_updated_at
  BEFORE UPDATE ON agents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Composite foreign key keeps version rows inside the same workspace as their agent.
CREATE TABLE agent_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  agent_id uuid NOT NULL,
  version text NOT NULL
    CHECK (version ~ '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$'),
  contract_version text NOT NULL DEFAULT '1.0' CHECK (contract_version ~ '^[0-9]+\.[0-9]+$'),
  capabilities jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(capabilities) = 'array'),
  model_policy jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(model_policy) = 'object'),
  tool_permissions jsonb NOT NULL DEFAULT '{"allow":[],"deny":[]}'::jsonb
    CHECK (jsonb_typeof(tool_permissions) = 'object'),
  changelog text NOT NULL DEFAULT '' CHECK (char_length(changelog) <= 1000),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (workspace_id, agent_id) REFERENCES agents (workspace_id, id) ON DELETE CASCADE,
  UNIQUE (agent_id, version)
);

CREATE INDEX agent_versions_workspace_agent_idx
  ON agent_versions (workspace_id, agent_id, created_at DESC);

CREATE FUNCTION prevent_agent_version_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'agent_versions rows are immutable';
END;
$$;

CREATE TRIGGER agent_versions_no_update
  BEFORE UPDATE ON agent_versions
  FOR EACH ROW EXECUTE FUNCTION prevent_agent_version_mutation();
