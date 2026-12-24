import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createAuthService, AuthError, normalizeEmail } from '../src/auth/service.js';
import { createTokenService, hashToken, TokenError } from '../src/auth/tokens.js';

const PASSWORD = 'correct-horse-battery';
const TOKENS = createTokenService({
  accessSecret: 'test-access-secret-0123456789abcdef0123456789abcdef',
  refreshSecret: 'test-refresh-secret-0123456789abcdef0123456789abcdef',
});

function createFakeStore() {
  const users = new Map();
  const sessions = new Map();
  const audits = [];
  return {
    users,
    sessions,
    audits,
    async insertUser({ email, displayName, passwordHash }) {
      if ([...users.values()].some((u) => u.email === email)) {
        const err = new Error('duplicate key');
        err.code = '23505';
        throw err;
      }
      const row = {
        id: randomUUID(),
        email,
        display_name: displayName,
        status: 'active',
        password_hash: passwordHash,
        email_verified_at: null,
        last_login_at: null,
        failed_login_count: 0,
        locked_until: null,
        created_at: new Date().toISOString(),
      };
      users.set(row.id, row);
      return row;
    },
    async findUserByEmail(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async findUserById(id) {
      return users.get(id) ?? null;
    },
    async recordLoginFailure(userId, { maxAttempts, lockMinutes }) {
      const user = users.get(userId);
      user.failed_login_count += 1;
      if (user.failed_login_count >= maxAttempts) {
        user.locked_until = new Date(Date.now() + lockMinutes * 60_000).toISOString();
      }
      return {
        failed_login_count: user.failed_login_count,
        locked_until: user.locked_until,
      };
    },
    async recordLoginSuccess(userId) {
      const user = users.get(userId);
      user.failed_login_count = 0;
      user.locked_until = null;
      user.last_login_at = new Date().toISOString();
    },
    async insertSession(session) {
      sessions.set(session.id, { ...session, revoked: false });
    },
    async rotateSession({ sessionId, presentedHash, now, newSession }) {
      const old = sessions.get(sessionId);
      if (!old) return { status: 'invalid' };
      if (old.revoked || old.refreshTokenHash !== presentedHash) {
        for (const s of sessions.values()) if (s.familyId === old.familyId) s.revoked = true;
        return { status: 'reuse', userId: old.userId };
      }
      if (new Date(old.expiresAt).getTime() <= now.getTime()) {
        old.revoked = true;
        return { status: 'expired', userId: old.userId };
      }
      old.revoked = true;
      sessions.set(newSession.id, { ...newSession, userId: old.userId, familyId: old.familyId, revoked: false });
      return { status: 'rotated', userId: old.userId, familyId: old.familyId };
    },
    async revokeSession({ sessionId, presentedHash }) {
      const session = sessions.get(sessionId);
      if (!session || session.revoked || session.refreshTokenHash !== presentedHash) return null;
      session.revoked = true;
      return session.userId;
    },
    async revokeFamily(familyId) {
      for (const s of sessions.values()) if (s.familyId === familyId) s.revoked = true;
    },
    async revokeAllUserSessions(userId) {
      let n = 0;
      for (const s of sessions.values()) {
        if (s.userId === userId && !s.revoked) {
          s.revoked = true;
          n += 1;
        }
      }
      return n;
    },
    async audit(event) {
      audits.push(event);
    },
  };
}

function setup() {
  const store = createFakeStore();
  const service = createAuthService({ store, tokens: TOKENS });
  return { store, service };
}

async function expectAuthError(promise, code, status) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof AuthError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('normalizeEmail trims, lower-cases and rejects malformed values', () => {
  assert.equal(normalizeEmail('  User@Example.TEST '), 'user@example.test');
  for (const bad of ['', 'no-at', 'a@b', 'a b@c.d', null, 42, 'a'.repeat(320) + '@x.test']) {
    assert.equal(normalizeEmail(bad), null);
  }
});

test('register validates input, hashes the password and creates a session', async () => {
  const { store, service } = setup();
  const result = await service.register({
    email: ' User@Example.test ',
    password: PASSWORD,
    displayName: '  Test User  ',
  });
  assert.equal(result.status, 201);
  assert.equal(result.user.email, 'user@example.test');
  assert.equal(result.user.displayName, 'Test User');
  assert.equal(result.tokenType, 'Bearer');
  assert.equal(result.expiresIn, 900);
  assert.equal(result.refreshExpiresIn, 604800);
  assert.ok(result.accessToken);
  assert.ok(result.refreshToken);
  assert.equal(JSON.stringify(result).includes(PASSWORD), false);
  assert.equal('password_hash' in result.user, false);

  const row = await store.findUserByEmail('user@example.test');
  assert.match(row.password_hash, /^\$argon2id\$/);
  assert.equal(row.password_hash.includes(PASSWORD), false);
  assert.equal(store.sessions.size, 1);
  const session = [...store.sessions.values()][0];
  assert.equal(session.refreshTokenHash, hashToken(result.refreshToken));
  assert.notEqual(session.refreshTokenHash, result.refreshToken);

  await expectAuthError(service.register({ email: 'user@example.test', password: PASSWORD }), 'email_taken', 409);
  await expectAuthError(service.register({ email: 'bad', password: PASSWORD }), 'invalid_email', 400);
  await expectAuthError(service.register({ email: 'a@b.test', password: 'short' }), 'password_too_short', 400);
  await expectAuthError(
    service.register({ email: 'a@b.test', password: PASSWORD, displayName: 'x'.repeat(121) }),
    'invalid_display_name',
    400,
  );
});

test('login gives the same error for unknown email and wrong password', async () => {
  const { store, service } = setup();
  await service.register({ email: 'user@example.test', password: PASSWORD });

  await expectAuthError(service.login({ email: 'nobody@example.test', password: PASSWORD }), 'invalid_credentials', 401);
  await expectAuthError(service.login({ email: 'user@example.test', password: 'wrong-password-xyz' }), 'invalid_credentials', 401);
  const user = await store.findUserByEmail('user@example.test');
  assert.equal(user.failed_login_count, 1);

  const ok = await service.login({ email: 'USER@example.test', password: PASSWORD });
  assert.equal(ok.status, 200);
  assert.equal(ok.user.email, 'user@example.test');
  assert.equal(store.sessions.size, 2);
  assert.equal((await store.findUserByEmail('user@example.test')).failed_login_count, 0);
});

test('login locks the account after five failures and rejects a disabled account', async () => {
  const { store, service } = setup();
  await service.register({ email: 'lock@example.test', password: PASSWORD });
  for (let i = 0; i < 4; i += 1) {
    await expectAuthError(service.login({ email: 'lock@example.test', password: 'wrong-password-xyz' }), 'invalid_credentials', 401);
  }
  await expectAuthError(service.login({ email: 'lock@example.test', password: 'wrong-password-xyz' }), 'account_locked', 429);
  await expectAuthError(service.login({ email: 'lock@example.test', password: PASSWORD }), 'account_locked', 429);
  const deniedAudit = store.audits.filter((a) => a.action === 'auth.login' && a.outcome === 'denied');
  assert.equal(deniedAudit.length, 5);
  assert.equal(deniedAudit[0].metadata.reason, 'invalid_credentials');

  await service.register({ email: 'off@example.test', password: PASSWORD });
  const off = await store.findUserByEmail('off@example.test');
  off.status = 'disabled';
  await expectAuthError(service.login({ email: 'off@example.test', password: PASSWORD }), 'account_disabled', 403);
  await expectAuthError(service.authenticate(await TOKENS.signAccessToken(off.id)), 'unauthorized', 401);
});

test('refresh rotates the token and revokes the whole family on reuse', async () => {
  const { store, service } = setup();
  const registered = await service.register({ email: 'user@example.test', password: PASSWORD });

  const rotated = await service.refresh({ refreshToken: registered.refreshToken });
  assert.equal(rotated.status, 200);
  assert.notEqual(rotated.refreshToken, registered.refreshToken);
  assert.equal(store.sessions.size, 2);
  const voter = await service.authenticate(rotated.accessToken);
  assert.equal(voter.email, 'user@example.test');

  await expectAuthError(service.refresh({ refreshToken: registered.refreshToken }), 'invalid_token', 401);
  assert.ok([...store.sessions.values()].every((s) => s.revoked), 'family must be revoked after reuse');
  await expectAuthError(service.refresh({ refreshToken: rotated.refreshToken }), 'invalid_token', 401);
  const reuseAudit = store.audits.find((a) => a.action === 'auth.refresh' && a.outcome === 'denied');
  assert.equal(reuseAudit.metadata.reason, 'token_reuse');

  await expectAuthError(service.refresh({ refreshToken: '' }), 'refresh_required', 401);
  await expectAuthError(service.refresh({ refreshToken: 'not-a-token' }), 'invalid_token', 401);
});

test('logout revokes one session; logoutAll revokes every active session', async () => {
  const { store, service } = setup();
  const a = await service.register({ email: 'user@example.test', password: PASSWORD });
  const b = await service.login({ email: 'user@example.test', password: PASSWORD });

  assert.equal((await service.logout({ refreshToken: a.refreshToken })).status, 204);
  await expectAuthError(service.refresh({ refreshToken: a.refreshToken }), 'invalid_token', 401);
  assert.equal((await service.refresh({ refreshToken: b.refreshToken })).status, 200);

  const active = [...store.sessions.values()].filter((s) => !s.revoked);
  assert.equal(active.length, 1);
  const result = await service.logoutAll(active[0].userId);
  assert.equal(result.revoked, 1);
  assert.equal([...store.sessions.values()].some((s) => !s.revoked), false);
});

test('authenticate rejects missing, invalid and expired tokens', async () => {
  const { service } = setup();
  const registered = await service.register({ email: 'user@example.test', password: PASSWORD });
  await expectAuthError(service.authenticate(null), 'unauthorized', 401);
  await expectAuthError(service.authenticate('garbage'), 'unauthorized', 401);
  await expectAuthError(service.authenticate(registered.refreshToken), 'unauthorized', 401, TokenError);
  assert.equal((await service.authenticate(registered.accessToken)).email, 'user@example.test');
});
