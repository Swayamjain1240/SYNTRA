-- SYNTRA CORE-04 — authentication and session management.
-- Extends the users table from 0001. Never edit 0001; migrations are forward-only.

ALTER TABLE users
  ADD COLUMN password_hash text CHECK (password_hash IS NULL OR char_length(password_hash) <= 255),
  ADD COLUMN password_changed_at timestamptz,
  ADD COLUMN email_verified_at timestamptz,
  ADD COLUMN last_login_at timestamptz,
  ADD COLUMN failed_login_count integer NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0),
  ADD COLUMN locked_until timestamptz;

-- One row per refresh token. A family is one login chain: the first session plus
-- every session created by rotating its refresh token. Reuse of an old token
-- revokes the whole family.
CREATE TABLE sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id uuid NOT NULL,
  refresh_token_hash text NOT NULL UNIQUE CHECK (refresh_token_hash ~ '^[0-9a-f]{64}$'),
  rotated_from_session_id uuid REFERENCES sessions(id) ON DELETE SET NULL,
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);

CREATE INDEX sessions_user_created_idx ON sessions (user_id, created_at DESC);
CREATE INDEX sessions_family_idx ON sessions (family_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
