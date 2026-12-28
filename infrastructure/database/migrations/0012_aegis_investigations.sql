-- SYNTRA AEG-01 — AEGIS foundation: investigation management.
-- An AEGIS investigation belongs to one workspace and holds an objective, an incident type,
-- an owner (creator) and a lifecycle: DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED.
-- An AEGIS workflow can attach to one ACTIVE investigation; archived investigations are read-only.
-- Authorization, scope and evidence ingestion arrive in AEG-02.

CREATE TABLE aegis_investigations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  objective text NOT NULL CHECK (char_length(objective) BETWEEN 1 AND 4000),
  incident_type text CHECK (incident_type IS NULL OR incident_type IN
    ('incident', 'forensic', 'threat_intel', 'vulnerability', 'identity', 'malware', 'compliance', 'other')),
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

CREATE UNIQUE INDEX aegis_investigations_idempotency_key
  ON aegis_investigations (workspace_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE UNIQUE INDEX aegis_investigations_active_name
  ON aegis_investigations (workspace_id, lower(name)) WHERE status <> 'ARCHIVED';
CREATE INDEX aegis_investigations_workspace_created_idx
  ON aegis_investigations (workspace_id, created_at DESC, id DESC);
CREATE INDEX aegis_investigations_workspace_status_idx
  ON aegis_investigations (workspace_id, status);

CREATE TRIGGER aegis_investigations_set_updated_at
  BEFORE UPDATE ON aegis_investigations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Investigation boundary for AEGIS work: a workflow may reference one investigation in its workspace.
-- GENESIS workflows cannot attach to an AEGIS investigation. Deleting an investigation only clears the link.
ALTER TABLE workflows ADD COLUMN investigation_id uuid;

ALTER TABLE workflows
  ADD CONSTRAINT workflows_aegis_investigation_fk
  FOREIGN KEY (workspace_id, investigation_id)
  REFERENCES aegis_investigations (workspace_id, id)
  ON DELETE SET NULL (investigation_id);

ALTER TABLE workflows
  ADD CONSTRAINT workflows_investigation_aegis_only
  CHECK (investigation_id IS NULL OR division = 'aegis');

CREATE INDEX workflows_workspace_investigation_idx
  ON workflows (workspace_id, investigation_id) WHERE investigation_id IS NOT NULL;
