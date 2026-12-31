-- SYNTRA CORE-12 — workspace artifact service (FR-14).
-- Artifacts are immutable bounded content with provenance and a SHA-256 hash.
-- Content is stored in PostgreSQL bytea for this baseline; object storage is a later step.
-- Forward-only; never edit earlier migrations.

CREATE TABLE artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  division text NOT NULL CHECK (division IN ('genesis', 'aegis')),
  kind text NOT NULL CHECK (kind IN ('code', 'report', 'document', 'evidence_ref', 'other')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  filename text NOT NULL CHECK (char_length(filename) BETWEEN 1 AND 200),
  media_type text NOT NULL DEFAULT 'text/plain'
    CHECK (media_type ~ '^[a-z0-9][a-z0-9.+-]{0,99}/[a-z0-9][a-z0-9.+-]{0,99}$'),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 12288),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  content bytea NOT NULL CHECK (octet_length(content) = size_bytes),
  workflow_id uuid,
  task_id uuid,
  agent_id uuid,
  run_id uuid,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id)
);

CREATE INDEX artifacts_workspace_division_created_idx
  ON artifacts (workspace_id, division, created_at DESC, id DESC);
CREATE INDEX artifacts_workspace_kind_idx
  ON artifacts (workspace_id, kind, created_at DESC, id DESC);
CREATE INDEX artifacts_workspace_workflow_idx
  ON artifacts (workspace_id, workflow_id) WHERE workflow_id IS NOT NULL;

-- Artifact content and metadata are immutable. Rows leave only through workspace cascade.
CREATE FUNCTION prevent_artifact_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'artifacts are immutable';
END;
$$;

CREATE TRIGGER artifacts_no_update
  BEFORE UPDATE ON artifacts
  FOR EACH ROW EXECUTE FUNCTION prevent_artifact_update();
