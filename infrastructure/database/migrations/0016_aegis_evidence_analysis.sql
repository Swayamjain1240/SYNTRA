-- SYNTRA AEG-11 — AEGIS evidence parsing and sandbox baseline.
-- Analyses hold bounded deterministic parser output for one immutable evidence item.
-- Originals are never changed. Analysis rows are immutable and hold no raw evidence bytes.

ALTER TABLE aegis_evidence
  ADD CONSTRAINT aegis_evidence_analysis_ref
  UNIQUE (workspace_id, investigation_id, id);

CREATE TABLE aegis_evidence_analyses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  investigation_id uuid NOT NULL,
  evidence_id uuid NOT NULL,
  format text NOT NULL CHECK (format IN ('json', 'log', 'text')),
  evidence_sha256 text NOT NULL CHECK (evidence_sha256 ~ '^[0-9a-f]{64}$'),
  result_sha256 text NOT NULL CHECK (result_sha256 ~ '^[0-9a-f]{64}$'),
  result jsonb NOT NULL CHECK (
    jsonb_typeof(result) = 'object'
    AND octet_length(result::text) <= 12288
  ),
  line_count integer NOT NULL CHECK (line_count BETWEEN 0 AND 100000),
  truncated boolean NOT NULL DEFAULT false,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, investigation_id)
    REFERENCES aegis_investigations (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, investigation_id, evidence_id)
    REFERENCES aegis_evidence (workspace_id, investigation_id, id) ON DELETE CASCADE
);

CREATE INDEX aegis_evidence_analyses_evidence_idx
  ON aegis_evidence_analyses (workspace_id, investigation_id, evidence_id, created_at DESC, id DESC);

-- Analysis rows are immutable. Rows leave only through cascade delete.
CREATE FUNCTION guard_aegis_evidence_analyses_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'aegis evidence analyses are immutable';
END;
$$;

CREATE TRIGGER aegis_evidence_analyses_immutable
  BEFORE UPDATE ON aegis_evidence_analyses
  FOR EACH ROW EXECUTE FUNCTION guard_aegis_evidence_analyses_update();
