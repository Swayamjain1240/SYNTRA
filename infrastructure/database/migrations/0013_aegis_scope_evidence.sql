-- SYNTRA AEG-02 — AEGIS authorization, scope and evidence ingestion.
-- Scope holds authorized assets, a required time range and exclusions. Authorization records the
-- authorizing actor, authority and optional reference, and can be revoked. Scope changes clear
-- authorization. Evidence holds untrusted uploaded bytes with provenance, size and SHA-256 hash.
-- Scope is locked once the investigation is ACTIVE; archived investigations are read-only.

ALTER TABLE aegis_investigations
  ADD COLUMN scope_assets jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(scope_assets) = 'array' AND jsonb_array_length(scope_assets) <= 20),
  ADD COLUMN scope_time_from timestamptz,
  ADD COLUMN scope_time_to timestamptz,
  ADD COLUMN scope_exclusions jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(scope_exclusions) = 'array' AND jsonb_array_length(scope_exclusions) <= 20),
  ADD COLUMN scope_defined_at timestamptz,
  ADD COLUMN scope_defined_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN authorization_authority text
    CHECK (authorization_authority IS NULL OR char_length(authorization_authority) BETWEEN 1 AND 200),
  ADD COLUMN authorization_reference text
    CHECK (authorization_reference IS NULL OR char_length(authorization_reference) BETWEEN 1 AND 200),
  ADD COLUMN authorized_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN authorized_at timestamptz,
  ADD CONSTRAINT aegis_investigations_scope_time_check
    CHECK (scope_time_from IS NULL OR scope_time_to IS NULL OR scope_time_from < scope_time_to),
  ADD CONSTRAINT aegis_investigations_scope_state_check
    CHECK (
      (scope_defined_at IS NULL AND scope_time_from IS NULL AND scope_time_to IS NULL)
      OR (scope_defined_at IS NOT NULL AND scope_time_from IS NOT NULL AND scope_time_to IS NOT NULL)
    ),
  ADD CONSTRAINT aegis_investigations_authorization_state_check
    CHECK (
      (authorized_at IS NULL AND authorization_authority IS NULL AND authorization_reference IS NULL)
      OR (authorized_at IS NOT NULL AND authorization_authority IS NOT NULL)
    );

CREATE TABLE aegis_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  investigation_id uuid NOT NULL,
  filename text NOT NULL CHECK (char_length(filename) BETWEEN 1 AND 200),
  kind text NOT NULL CHECK (kind IN ('log', 'telemetry', 'file', 'context', 'other')),
  source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 300),
  collected_at timestamptz NOT NULL,
  ingested_at timestamptz NOT NULL DEFAULT now(),
  sha256 text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 12288),
  content bytea NOT NULL CHECK (octet_length(content) = size_bytes),
  uploaded_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, id),
  FOREIGN KEY (workspace_id, investigation_id)
    REFERENCES aegis_investigations (workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX aegis_evidence_investigation_sha256
  ON aegis_evidence (workspace_id, investigation_id, sha256);
CREATE INDEX aegis_evidence_investigation_ingested_idx
  ON aegis_evidence (workspace_id, investigation_id, ingested_at DESC, id DESC);

-- Uploaded evidence is untrusted and immutable. Rows leave only through cascade delete.
CREATE FUNCTION guard_aegis_evidence_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'aegis evidence is immutable';
END;
$$;

CREATE TRIGGER aegis_evidence_immutable
  BEFORE UPDATE ON aegis_evidence
  FOR EACH ROW EXECUTE FUNCTION guard_aegis_evidence_update();
