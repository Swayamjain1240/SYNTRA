-- SYNTRA GEN-04 — GENESIS architecture and data model design proposals.
-- Each row is one version of one proposal kind (architecture or database) for a project,
-- derived from the current APPROVED requirements version. Review decisions are final,
-- one APPROVED version exists per project and kind, and history stays readable.

ALTER TABLE genesis_requirements
  ADD CONSTRAINT genesis_requirements_project_id_key UNIQUE (workspace_id, project_id, id);

CREATE TABLE genesis_designs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  requirement_id uuid NOT NULL,
  requirement_version integer NOT NULL CHECK (requirement_version BETWEEN 1 AND 100000),
  kind text NOT NULL CHECK (kind IN ('architecture', 'database')),
  version integer NOT NULL CHECK (version BETWEEN 1 AND 100000),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED')),
  analysis_mode text NOT NULL DEFAULT 'deterministic'
    CHECK (analysis_mode IN ('deterministic', 'llm')),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 4000),
  proposal jsonb NOT NULL CHECK (jsonb_typeof(proposal) = 'object'),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  reviewed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, project_id, kind, version),
  CHECK ((proposal->>'role') = CASE kind
    WHEN 'architecture' THEN 'system_architect'
    ELSE 'database_architect' END),
  CHECK ((proposal->>'mode') = analysis_mode),
  CHECK ((status = 'DRAFT' AND submitted_at IS NULL) OR (status <> 'DRAFT' AND submitted_at IS NOT NULL)),
  CHECK (status NOT IN ('APPROVED', 'REJECTED', 'SUPERSEDED')
    OR (reviewed_at IS NOT NULL AND reviewed_by_user_id IS NOT NULL)),
  CHECK (status NOT IN ('DRAFT', 'IN_REVIEW')
    OR (reviewed_at IS NULL AND reviewed_by_user_id IS NULL AND review_note IS NULL)),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES genesis_projects (workspace_id, id) ON DELETE CASCADE,
  FOREIGN KEY (workspace_id, project_id, requirement_id)
    REFERENCES genesis_requirements (workspace_id, project_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX genesis_designs_one_approved
  ON genesis_designs (workspace_id, project_id, kind) WHERE status = 'APPROVED';
CREATE INDEX genesis_designs_project_kind_version_idx
  ON genesis_designs (workspace_id, project_id, kind, version DESC);
CREATE INDEX genesis_designs_project_status_idx
  ON genesis_designs (workspace_id, project_id, status);

CREATE TRIGGER genesis_designs_set_updated_at
  BEFORE UPDATE ON genesis_designs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Integrity guard: identity and content are fixed after DRAFT, status follows the
-- DRAFT -> IN_REVIEW -> APPROVED | REJECTED flow, and an APPROVED row can only become SUPERSEDED.
CREATE FUNCTION guard_genesis_design_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.requirement_id IS DISTINCT FROM OLD.requirement_id
     OR NEW.requirement_version IS DISTINCT FROM OLD.requirement_version
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.analysis_mode IS DISTINCT FROM OLD.analysis_mode
     OR NEW.correlation_id IS DISTINCT FROM OLD.correlation_id
     OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'genesis design identity is immutable';
  END IF;

  IF OLD.status <> 'DRAFT' THEN
    IF NEW.summary IS DISTINCT FROM OLD.summary
       OR NEW.proposal IS DISTINCT FROM OLD.proposal THEN
      RAISE EXCEPTION 'genesis design content is immutable after draft';
    END IF;
  END IF;

  IF OLD.status = 'APPROVED' THEN
    IF NEW.status <> 'SUPERSEDED' THEN
      RAISE EXCEPTION 'genesis design decision is final';
    END IF;
    IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
       OR NEW.reviewed_by_user_id IS DISTINCT FROM OLD.reviewed_by_user_id
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
      RAISE EXCEPTION 'genesis design review is final';
    END IF;
  ELSIF OLD.status = 'IN_REVIEW' THEN
    IF NEW.status NOT IN ('APPROVED', 'REJECTED') THEN
      RAISE EXCEPTION 'genesis design status transition is not allowed';
    END IF;
  ELSIF OLD.status = 'DRAFT' THEN
    IF NEW.status NOT IN ('DRAFT', 'IN_REVIEW') THEN
      RAISE EXCEPTION 'genesis design status transition is not allowed';
    END IF;
  ELSE
    RAISE EXCEPTION 'genesis design decision is final';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER genesis_designs_guard
  BEFORE UPDATE ON genesis_designs
  FOR EACH ROW EXECUTE FUNCTION guard_genesis_design_update();
