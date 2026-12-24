// Integration test for authentication (CORE-04).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:auth
// Uses a scratch database (syntra_auth_test), created and dropped by this test.
// The local syntra database is not changed.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, readConfig, getSecret } from '@syntra/shared-config';
import { createPool, resolveDatabaseUrl, runMigrations } from '@syntra/database';
import { createApp } from '../../apps/api/src/app.js';
import { createAuthService } from '../../apps/api/src/auth/service.js';
import { createStore } from '../../apps/api/src/auth/store.js';
import { createTokenService, hashToken } from '../../apps/api/src/auth/tokens.js';

const SCRATCH_DB = 'syntra_auth_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;

before(async () => {
  loadEnv();
  const localUrl = new URL(resolveDatabaseUrl(process.env, { target: 'local' }));
  const adminUrl = new URL(localUrl);
  adminUrl.pathname = '/postgres';
  adminPool = createPool({ env: { DATABASE_URL_LOCAL: adminUrl.toString() } });
  await adminPool.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
  await adminPool.query(`CREATE DATABASE ${SCRATCH_DB}`);

  const testUrl = new URL(localUrl);
  testUrl.pathname = `/${SCRATCH_DB}`;
  pool = createPool({ env: { DATABASE_URL_LOCAL: testUrl.toString() } });
  await runMigrations(pool, { dir: MIGRATIONS_DIR });

  const config = readConfig(process.env);
  const tokens = createTokenService({
    accessSecret: getSecret(process.env, 'JWT_ACCESS_SECRET'),
    refreshSecret: getSecret(process.env, 'JWT_REFRESH_SECRET'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  });
  const store = createStore(pool);
  const authService = createAuthService({ store, tokens });
  const app = createApp(config, { authService });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  if (adminPool) {
    await adminPool.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    await adminPool.end();
  }
});

async function post(path, body, { token, cookie } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  return fetch(baseUrl + path, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function refreshCookie(res) {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith('syntra_refresh='));
  return raw ? raw.split(';')[0] : null;
}

function refreshValue(res) {
  const pair = refreshCookie(res);
  return pair ? pair.slice('syntra_refresh='.length) : null;
}

test('register, /me, duplicate email and stored hashes', async () => {
  const res = await post('/api/auth/register', {
    email: ' C04-Register@Example.test ',
    password: PASSWORD,
    displayName: 'Register User',
  });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.user.email, 'c04-register@example.test');
  assert.equal(body.user.displayName, 'Register User');
  assert.equal(body.user.emailVerified, false);
  assert.equal(body.tokenType, 'Bearer');
  assert.ok(body.accessToken);
  assert.equal('refreshToken' in body, false);
  assert.equal(JSON.stringify(body).includes(PASSWORD), false);
  assert.equal(JSON.stringify(body).includes('password_hash'), false);

  const raw = res.headers.getSetCookie().find((c) => c.startsWith('syntra_refresh='));
  assert.ok(raw, 'refresh cookie must be set');
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.match(raw, /Path=\/api\/auth/);
  assert.equal(/;\s*Secure/i.test(raw), false, 'local COOKIE_SECURE=false');

  const cookie = refreshCookie(res);
  const token = refreshValue(res);
  assert.ok(cookie && token);

  const me = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: `Bearer ${body.accessToken}` },
  });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.email, 'c04-register@example.test');

  const noAuth = await fetch(`${baseUrl}/api/auth/me`);
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  const tampered = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: `Bearer ${body.accessToken.slice(0, -2)}xx` },
  });
  assert.equal(tampered.status, 401);

  const dup = await post('/api/auth/register', {
    email: 'C04-REGISTER@example.test',
    password: PASSWORD,
  });
  assert.equal(dup.status, 409);
  assert.deepEqual(await dup.json(), { error: 'email_taken' });

  const weak = await post('/api/auth/register', { email: 'c04-weak@example.test', password: 'short' });
  assert.equal(weak.status, 400);
  assert.deepEqual(await weak.json(), { error: 'password_too_short' });

  const dbUser = await pool.query(
    'SELECT id, password_hash FROM users WHERE email = $1',
    ['c04-register@example.test'],
  );
  assert.match(dbUser.rows[0].password_hash, /^\$argon2id\$/);
  assert.equal(dbUser.rows[0].password_hash.includes(PASSWORD), false);

  const session = await pool.query(
    'SELECT refresh_token_hash, expires_at > created_at AS valid_window FROM sessions WHERE user_id = $1',
    [dbUser.rows[0].id],
  );
  assert.equal(session.rowCount, 1);
  assert.match(session.rows[0].refresh_token_hash, /^[0-9a-f]{64}$/);
  assert.equal(session.rows[0].refresh_token_hash, hashToken(token));
  assert.equal(session.rows[0].valid_window, true);
});

test('login: wrong password, lockout after five failures, disabled account', async () => {
  await post('/api/auth/register', { email: 'c04-login@example.test', password: PASSWORD });
  for (let i = 0; i < 4; i += 1) {
    const res = await post('/api/auth/login', {
      email: 'c04-login@example.test',
      password: 'wrong-password-xyz',
    });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'invalid_credentials' });
  }
  const fifth = await post('/api/auth/login', {
    email: 'c04-login@example.test',
    password: 'wrong-password-xyz',
  });
  assert.equal(fifth.status, 429);
  assert.deepEqual(await fifth.json(), { error: 'account_locked' });
  assert.ok(Number(fifth.headers.get('retry-after')) > 0);

  const lockedCorrect = await post('/api/auth/login', {
    email: 'c04-login@example.test',
    password: PASSWORD,
  });
  assert.equal(lockedCorrect.status, 429);

  const lockedRow = await pool.query('SELECT locked_until FROM users WHERE email = $1', [
    'c04-login@example.test',
  ]);
  assert.ok(new Date(lockedRow.rows[0].locked_until).getTime() > Date.now());

  // Unlock for the next step, then confirm a correct login works.
  await pool.query(
    "UPDATE users SET locked_until = NULL, failed_login_count = 0 WHERE email = 'c04-login@example.test'",
  );
  const ok = await post('/api/auth/login', {
    email: 'C04-LOGIN@example.test',
    password: PASSWORD,
  });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.equal(body.user.email, 'c04-login@example.test');
  assert.ok(refreshCookie(ok));
  assert.ok(body.accessToken);

  const unknown = await post('/api/auth/login', {
    email: 'c04-nobody@example.test',
    password: PASSWORD,
  });
  assert.equal(unknown.status, 401);
  assert.deepEqual(await unknown.json(), { error: 'invalid_credentials' });

  const disabledReg = await post('/api/auth/register', {
    email: 'c04-disabled@example.test',
    password: PASSWORD,
  });
  assert.equal(disabledReg.status, 201);
  const disabledUser = await pool.query('SELECT id FROM users WHERE email = $1', [
    'c04-disabled@example.test',
  ]);
  await pool.query("UPDATE users SET status = 'disabled' WHERE id = $1", [disabledUser.rows[0].id]);
  const disabledLogin = await post('/api/auth/login', {
    email: 'c04-disabled@example.test',
    password: PASSWORD,
  });
  assert.equal(disabledLogin.status, 403);
  assert.deepEqual(await disabledLogin.json(), { error: 'account_disabled' });

  const disabledMe = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: `Bearer ${(await disabledReg.json()).accessToken}` },
  });
  assert.equal(disabledMe.status, 401, 'disabled user access token must stop working');
});

test('refresh rotates the token; reuse of an old token revokes the family', async () => {
  const registered = await post('/api/auth/register', {
    email: 'c04-rotate@example.test',
    password: PASSWORD,
  });
  assert.equal(registered.status, 201);
  const cookie1 = refreshCookie(registered);
  const token1 = refreshValue(registered);

  const refreshed = await post('/api/auth/refresh', undefined, { cookie: cookie1 });
  assert.equal(refreshed.status, 200);
  const refreshedBody = await refreshed.json();
  assert.ok(refreshedBody.accessToken);
  assert.equal('refreshToken' in refreshedBody, false);
  const cookie2 = refreshCookie(refreshed);
  const token2 = refreshValue(refreshed);
  assert.ok(cookie2 && token2);
  assert.notEqual(token1, token2);

  const me = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { authorization: `Bearer ${refreshedBody.accessToken}` },
  });
  assert.equal(me.status, 200);

  const reuse = await post('/api/auth/refresh', undefined, { cookie: cookie1 });
  assert.equal(reuse.status, 401);
  assert.deepEqual(await reuse.json(), { error: 'invalid_token' });

  const afterReuse = await post('/api/auth/refresh', undefined, { cookie: cookie2 });
  assert.equal(afterReuse.status, 401, 'whole family must be revoked after token reuse');

  const userRow = await pool.query('SELECT id FROM users WHERE email = $1', ['c04-rotate@example.test']);
  const sessions = await pool.query(
    'SELECT revoked_at, rotated_from_session_id FROM sessions WHERE user_id = $1 ORDER BY created_at',
    [userRow.rows[0].id],
  );
  assert.equal(sessions.rowCount, 2);
  assert.ok(sessions.rows.every((s) => s.revoked_at !== null));
  assert.ok(sessions.rows[1].rotated_from_session_id !== null);

  const noCookie = await post('/api/auth/refresh', undefined, {});
  assert.equal(noCookie.status, 401);
  assert.deepEqual(await noCookie.json(), { error: 'refresh_required' });
});

test('logout revokes one session; logout-all revokes all sessions', async () => {
  const registered = await post('/api/auth/register', {
    email: 'c04-logout@example.test',
    password: PASSWORD,
  });
  const cookieA = refreshCookie(registered);
  const logout = await post('/api/auth/logout', undefined, { cookie: cookieA });
  assert.equal(logout.status, 204);
  const cleared = logout.headers.getSetCookie().find((c) => c.startsWith('syntra_refresh='));
  assert.ok(cleared);
  assert.match(cleared, /Expires=Thu, 01 Jan 1970/);

  const afterLogout = await post('/api/auth/refresh', undefined, { cookie: cookieA });
  assert.equal(afterLogout.status, 401);

  const loginB = await post('/api/auth/login', { email: 'c04-logout@example.test', password: PASSWORD });
  const loginC = await post('/api/auth/login', { email: 'c04-logout@example.test', password: PASSWORD });
  assert.equal(loginB.status, 200);
  assert.equal(loginC.status, 200);
  const cookieB = refreshCookie(loginB);
  const accessC = (await loginC.json()).accessToken;

  const all = await post('/api/auth/logout-all', undefined, { token: accessC });
  assert.equal(all.status, 204);
  const afterAll = await post('/api/auth/refresh', undefined, { cookie: cookieB });
  assert.equal(afterAll.status, 401);
});

test('audit trail records auth events without emails or secrets', async () => {
  const rows = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata
     FROM audit_events WHERE action LIKE 'auth.%' ORDER BY id`,
  );
  const actions = new Set(rows.rows.map((r) => `${r.action}:${r.outcome}`));
  for (const expected of [
    'auth.register:ok',
    'auth.login:ok',
    'auth.login:denied',
    'auth.refresh:denied',
    'auth.logout:ok',
    'auth.logout_all:ok',
  ]) {
    assert.ok(actions.has(expected), `missing audit event ${expected}`);
  }
  assert.ok(rows.rows.every((r) => r.division === 'core'));
  const reuse = rows.rows.find((r) => r.action === 'auth.refresh' && r.outcome === 'denied');
  assert.equal(JSON.parse(reuse.metadata).reason, 'token_reuse');
  const allMeta = rows.rows.map((r) => r.metadata).join(' ');
  assert.equal(allMeta.includes('@example.test'), false, 'audit metadata must not contain emails');
  assert.equal(/password|argon2|bearer|eyJ/.test(allMeta), false, 'audit metadata must not contain secrets');
});
