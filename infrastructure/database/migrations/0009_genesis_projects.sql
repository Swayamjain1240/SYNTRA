-- SYNTRA GEN-01 — GENESIS foundation: project management.
-- A GENESIS project belongs to one workspace and holds an objective, stack preferences,
-- constraints and a lifecycle: DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED.
-- A GENESIS workflow can attach to one ACTIVE project; archived projects are read-only.

CREATE TABLE genesis_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  objective text NOT NULL CHECK (char_length(objective) BETWEEN 1 AND 4000),
  stack jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(stack) = 'array'),
  constraints jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(constraints) = 'array'),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED')),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  idempotency_key text CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 1 AND 120),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  configured_at timestamptz,
  archived_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE UNIQUE INDEX genesis_projects_idempotency_key
  ON genesis_projects (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX genesis_projects_active_name
  ON genesis_projects (workspace_id, lower(name)) WHERE status <> 'ARCHIVED';
CREATE INDEX genesis_projects_workspace_created_idx
  ON genesis_projects (workspace_id, created_at DESC, id DESC);
CREATE INDEX genesis_projects_workspace_status_idx ON genesis_projects (workspace_id, status);

CREATE TRIGGER genesis_projects_set_updated_at
  BEFORE UPDATE ON genesis_projects
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Project boundary for GENESIS work: a workflow may reference one project in its workspace.
-- AEGIS workflows cannot attach to a GENESIS project. Deleting a project only clears the link.
ALTER TABLE workflows ADD COLUMN project_id uuid;

ALTER TABLE workflows
  ADD CONSTRAINT workflows_genesis_project_fk
  FOREIGN KEY (workspace_id, project_id)
  REFERENCES genesis_projects (workspace_id, id)
  ON DELETE SET NULL (project_id);

ALTER TABLE workflows
  ADD CONSTRAINT workflows_project_genesis_only
  CHECK (project_id IS NULL OR division = 'genesis');

CREATE INDEX workflows_workspace_project_idx
  ON workflows (workspace_id, project_id) WHERE project_id IS NOT NULL;
