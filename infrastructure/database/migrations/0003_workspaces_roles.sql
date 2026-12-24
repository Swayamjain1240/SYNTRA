-- SYNTRA CORE-05 — workspace roles and membership metadata.
-- Builds on workspaces and workspace_members from 0001. Forward-only; never edit 0001.
-- Role set follows SRS §5: owner, admin, developer, security_analyst, viewer.

ALTER TABLE workspace_members
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- The old placeholder role 'member' maps to 'developer' before the check changes.
UPDATE workspace_members SET role = 'developer' WHERE role = 'member';

ALTER TABLE workspace_members DROP CONSTRAINT workspace_members_role_check;

ALTER TABLE workspace_members
  ADD CONSTRAINT workspace_members_role_check
  CHECK (role IN ('owner', 'admin', 'developer', 'security_analyst', 'viewer'));

CREATE TRIGGER workspace_members_set_updated_at
  BEFORE UPDATE ON workspace_members
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE INDEX workspace_members_workspace_role_idx ON workspace_members (workspace_id, role);
