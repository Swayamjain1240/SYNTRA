-- SYNTRA GEN-03 — GENESIS requirements analysis, review, approval and versioning.
-- Each row is one version of a project's requirements. Content is editable only in DRAFT.
-- Review decisions are final, one APPROVED version exists per project, and history stays readable.

CREATE TABLE genesis_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  version integer NOT NULL CHECK (version BETWEEN 1 AND 100000),
  status text NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'SUPERSEDED')),
  analysis_mode text NOT NULL DEFAULT 'deterministic'
    CHECK (analysis_mode IN ('deterministic', 'llm')),
  derived_from_version integer CHECK (derived_from_version IS NULL OR derived_from_version BETWEEN 1 AND 99999),
  summary text NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 4000),
  product_brief jsonb CHECK (product_brief IS NULL OR jsonb_typeof(product_brief) = 'object'),
  functional_requirements jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(functional_requirements) = 'array'),
  non_functional_requirements jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(non_functional_requirements) = 'array'),
  constraints jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(constraints) = 'array'),
  assumptions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(assumptions) = 'array'),
  unresolved_questions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(unresolved_questions) = 'array'),
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  reviewed_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text CHECK (review_note IS NULL OR char_length(review_note) <= 1000),
  UNIQUE (workspace_id, id),
  UNIQUE (workspace_id, project_id, version),
  CHECK (derived_from_version IS NULL OR derived_from_version < version),
  CHECK ((status = 'DRAFT' AND submitted_at IS NULL) OR (status <> 'DRAFT' AND submitted_at IS NOT NULL)),
  CHECK (status NOT IN ('APPROVED', 'REJECTED', 'SUPERSEDED')
    OR (reviewed_at IS NOT NULL AND reviewed_by_user_id IS NOT NULL)),
  CHECK (status NOT IN ('DRAFT', 'IN_REVIEW')
    OR (reviewed_at IS NULL AND reviewed_by_user_id IS NULL AND review_note IS NULL)),
  FOREIGN KEY (workspace_id, project_id)
    REFERENCES genesis_projects (workspace_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX genesis_requirements_one_approved
  ON genesis_requirements (workspace_id, project_id) WHERE status = 'APPROVED';
CREATE INDEX genesis_requirements_project_version_idx
  ON genesis_requirements (workspace_id, project_id, version DESC);
CREATE INDEX genesis_requirements_project_status_idx
  ON genesis_requirements (workspace_id, project_id, status);

CREATE TRIGGER genesis_requirements_set_updated_at
  BEFORE UPDATE ON genesis_requirements
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Integrity guard: identity and content are fixed after DRAFT, status follows the
-- DRAFT -> IN_REVIEW -> APPROVED | REJECTED flow, and an APPROVED row can only become SUPERSEDED.
CREATE FUNCTION guard_genesis_requirement_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
     OR NEW.project_id IS DISTINCT FROM OLD.project_id
     OR NEW.version IS DISTINCT FROM OLD.version
     OR NEW.analysis_mode IS DISTINCT FROM OLD.analysis_mode
     OR NEW.derived_from_version IS DISTINCT FROM OLD.derived_from_version
     OR NEW.correlation_id IS DISTINCT FROM OLD.correlation_id
     OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'genesis requirement identity is immutable';
  END IF;

  IF OLD.status <> 'DRAFT' THEN
    IF NEW.summary IS DISTINCT FROM OLD.summary
       OR NEW.product_brief IS DISTINCT FROM OLD.product_brief
       OR NEW.functional_requirements IS DISTINCT FROM OLD.functional_requirements
       OR NEW.non_functional_requirements IS DISTINCT FROM OLD.non_functional_requirements
       OR NEW.constraints IS DISTINCT FROM OLD.constraints
       OR NEW.assumptions IS DISTINCT FROM OLD.assumptions
       OR NEW.unresolved_questions IS DISTINCT FROM OLD.unresolved_questions THEN
      RAISE EXCEPTION 'genesis requirement content is immutable after draft';
    END IF;
  END IF;

  IF OLD.status = 'APPROVED' THEN
    IF NEW.status <> 'SUPERSEDED' THEN
      RAISE EXCEPTION 'genesis requirement decision is final';
    END IF;
    IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at
       OR NEW.reviewed_by_user_id IS DISTINCT FROM OLD.reviewed_by_user_id
       OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at
       OR NEW.review_note IS DISTINCT FROM OLD.review_note THEN
      RAISE EXCEPTION 'genesis requirement review is final';
    END IF;
  ELSIF OLD.status = 'IN_REVIEW' THEN
    IF NEW.status NOT IN ('APPROVED', 'REJECTED') THEN
      RAISE EXCEPTION 'genesis requirement status transition is not allowed';
    END IF;
  ELSIF OLD.status = 'DRAFT' THEN
    IF NEW.status NOT IN ('DRAFT', 'IN_REVIEW') THEN
      RAISE EXCEPTION 'genesis requirement status transition is not allowed';
    END IF;
  ELSE
    RAISE EXCEPTION 'genesis requirement decision is final';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER genesis_requirements_guard
  BEFORE UPDATE ON genesis_requirements
  FOR EACH ROW EXECUTE FUNCTION guard_genesis_requirement_update();
