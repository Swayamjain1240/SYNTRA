// PostgreSQL persistence for users, sessions and audit events used by authentication.
// Only hashes of refresh tokens are stored. No plaintext secret is kept here.

const PUBLIC_USER_COLUMNS =
  'id, email, display_name, status, email_verified_at, last_login_at, created_at';

export function createStore(pool) {
  return {
    async findUserByEmail(email) {
      const res = await pool.query(
        `SELECT id, email, display_name, status, password_hash, email_verified_at,
                last_login_at, failed_login_count, locked_until, created_at
         FROM users WHERE email = $1`,
        [email],
      );
      return res.rows[0] ?? null;
    },

    async findUserById(id) {
      const res = await pool.query(
        `SELECT ${PUBLIC_USER_COLUMNS} FROM users WHERE id = $1`,
        [id],
      );
      return res.rows[0] ?? null;
    },

    async insertUser({ email, displayName, passwordHash }) {
      const res = await pool.query(
        `INSERT INTO users (email, display_name, password_hash, password_changed_at)
         VALUES ($1, $2, $3, now())
         RETURNING ${PUBLIC_USER_COLUMNS}`,
        [email, displayName, passwordHash],
      );
      return res.rows[0];
    },

    async recordLoginFailure(userId, { maxAttempts, lockMinutes }) {
      const res = await pool.query(
        `UPDATE users
         SET failed_login_count = failed_login_count + 1,
             locked_until = CASE WHEN failed_login_count + 1 >= $2
               THEN now() + make_interval(mins => $3) ELSE locked_until END
         WHERE id = $1
         RETURNING failed_login_count, locked_until`,
        [userId, maxAttempts, lockMinutes],
      );
      return res.rows[0] ?? null;
    },

    async insertAuthToken({ userId, purpose, tokenHash, expiresAt }) {
      await pool.query(
        `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [userId, purpose, tokenHash, expiresAt],
      );
    },

    async consumeAuthToken({ tokenHash, purpose }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const res = await client.query(
          `UPDATE auth_tokens SET used_at = now()
           WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
           RETURNING user_id`,
          [tokenHash, purpose],
        );
        if (!res.rowCount) {
          await client.query('ROLLBACK');
          return null;
        }
        await client.query('COMMIT');
        return res.rows[0].user_id;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async markEmailVerified(userId) {
      const res = await pool.query(
        `UPDATE users SET email_verified_at = COALESCE(email_verified_at, now())
         WHERE id = $1 RETURNING ${PUBLIC_USER_COLUMNS}`,
        [userId],
      );
      return res.rows[0] ?? null;
    },

    async updatePassword(userId, passwordHash) {
      await pool.query(
        `UPDATE users SET password_hash = $2, password_changed_at = now(),
           failed_login_count = 0, locked_until = NULL WHERE id = $1`,
        [userId, passwordHash],
      );
    },

    async updateDisplayName(userId, displayName) {
      const res = await pool.query(
        `UPDATE users SET display_name = $2 WHERE id = $1
         RETURNING ${PUBLIC_USER_COLUMNS}`,
        [userId, displayName],
      );
      return res.rows[0] ?? null;
    },

    async getPreferences(userId) {
      const res = await pool.query(
        'SELECT compact, updated_at FROM user_preferences WHERE user_id = $1',
        [userId],
      );
      return res.rows[0] ?? { compact: false, updated_at: null };
    },

    async setPreferences(userId, { compact }) {
      const res = await pool.query(
        `INSERT INTO user_preferences (user_id, compact)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET compact = EXCLUDED.compact
         RETURNING compact, updated_at`,
        [userId, compact],
      );
      return res.rows[0];
    },

    async recordLoginSuccess(userId) {
      await pool.query(
        `UPDATE users
         SET failed_login_count = 0, locked_until = NULL, last_login_at = now()
         WHERE id = $1`,
        [userId],
      );
    },

    async insertSession({
      id,
      userId,
      familyId,
      refreshTokenHash,
      userAgent,
      expiresAt,
      rotatedFromSessionId = null,
    }) {
      await pool.query(
        `INSERT INTO sessions
           (id, user_id, family_id, refresh_token_hash, rotated_from_session_id, user_agent, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, userId, familyId, refreshTokenHash, rotatedFromSessionId, userAgent, expiresAt],
      );
    },

    /**
     * Rotate a refresh token inside one transaction.
     * Returns { status: 'rotated' } on success, or 'reuse' / 'expired' / 'invalid'.
     * Reuse or a hash mismatch revokes every active session in the family.
     */
    async rotateSession({ sessionId, presentedHash, now, newSession }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const res = await client.query(
          `SELECT id, user_id, family_id, refresh_token_hash, expires_at, revoked_at
           FROM sessions WHERE id = $1 FOR UPDATE`,
          [sessionId],
        );
        const session = res.rows[0];
        if (!session) {
          await client.query('ROLLBACK');
          return { status: 'invalid' };
        }

        const reuse = session.refresh_token_hash !== presentedHash || session.revoked_at !== null;
        if (reuse) {
          await client.query(
            `UPDATE sessions SET revoked_at = now()
             WHERE family_id = $1 AND revoked_at IS NULL`,
            [session.family_id],
          );
          await client.query('COMMIT');
          return { status: 'reuse', userId: session.user_id };
        }

        if (new Date(session.expires_at).getTime() <= now.getTime()) {
          await client.query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [sessionId]);
          await client.query('COMMIT');
          return { status: 'expired', userId: session.user_id };
        }

        await client.query(
          'UPDATE sessions SET revoked_at = now(), last_used_at = now() WHERE id = $1',
          [sessionId],
        );
        await client.query(
          `INSERT INTO sessions
             (id, user_id, family_id, refresh_token_hash, rotated_from_session_id, user_agent, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            newSession.id,
            session.user_id,
            session.family_id,
            newSession.refreshTokenHash,
            sessionId,
            newSession.userAgent,
            newSession.expiresAt,
          ],
        );
        await client.query('COMMIT');
        return {
          status: 'rotated',
          userId: session.user_id,
          familyId: session.family_id,
          session: { id: newSession.id, expiresAt: newSession.expiresAt },
        };
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async revokeSession({ sessionId, presentedHash }) {
      const res = await pool.query(
        `UPDATE sessions SET revoked_at = now()
         WHERE id = $1 AND refresh_token_hash = $2 AND revoked_at IS NULL
         RETURNING user_id`,
        [sessionId, presentedHash],
      );
      return res.rows[0]?.user_id ?? null;
    },

    async revokeFamily(familyId) {
      await pool.query(
        'UPDATE sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
        [familyId],
      );
    },

    async revokeAllForUser(userId) {
      return this.revokeAllUserSessions(userId);
    },

    async revokeAllUserSessions(userId) {
      const res = await pool.query(
        `UPDATE sessions SET revoked_at = now()
         WHERE user_id = $1 AND revoked_at IS NULL`,
        [userId],
      );
      return res.rowCount;
    },

    async audit({
      actorUserId = null,
      workspaceId = null,
      action,
      outcome = 'ok',
      division = 'core',
      metadata = {},
    }) {
      await pool.query(
        `INSERT INTO audit_events (workspace_id, actor_user_id, action, outcome, division, metadata)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
        [workspaceId, actorUserId, action, outcome, division, JSON.stringify(metadata)],
      );
    },
  };
}
