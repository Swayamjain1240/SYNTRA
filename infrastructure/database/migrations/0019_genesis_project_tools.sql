-- SYNTRA P2-02 — project attribution for tool executions.
-- Project-scoped GENESIS tools record the project on each execution row.
-- The column is nullable for existing core and AEGIS tool executions.
-- Forward-only; never edit earlier migrations.

ALTER TABLE tool_executions ADD COLUMN project_id uuid;

ALTER TABLE tool_executions
  ADD CONSTRAINT tool_executions_genesis_project_fk
  FOREIGN KEY (workspace_id, project_id)
  REFERENCES genesis_projects (workspace_id, id)
  ON DELETE SET NULL (project_id);

ALTER TABLE tool_executions
  ADD CONSTRAINT tool_executions_project_genesis_only
  CHECK (project_id IS NULL OR division = 'genesis');

CREATE INDEX tool_executions_workspace_project_idx
  ON tool_executions (workspace_id, project_id) WHERE project_id IS NOT NULL;
