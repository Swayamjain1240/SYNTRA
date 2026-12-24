import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';

const CONFIG = {
  app: { name: 'SYNTRA', env: 'local' },
  security: { cookieSecure: false, cookieSameSite: 'lax', cookieDomain: 'localhost' },
};

const USER = {
  id: 'user-1',
  email: 'user@example.test',
  displayName: 'Test User',
  status: 'active',
  emailVerified: false,
  lastLoginAt: null,
  createdAt: '2026-12-23T00:00:00.000Z',
};

function fakeService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async register(input) {
      calls.push(['register', input]);
      return {
        status: 201,
        user: USER,
        accessToken: 'access-token-value',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'refresh-token-secret',
        refreshExpiresIn: 604800,
      };
    },
    async login(input) {
      calls.push(['login', input]);
      return {
        status: 200,
        user: USER,
        accessToken: 'access-token-value',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'refresh-token-secret',
        refreshExpiresIn: 604800,
      };
    },
    async refresh(input) {
      calls.push(['refresh', input]);
      return {
        status: 200,
        user: USER,
        accessToken: 'new-access-token',
        tokenType: 'Bearer',
        expiresIn: 900,
        refreshToken: 'new-refresh-token',
        refreshExpiresIn: 604800,
      };
    },
    async logout(input) {
      calls.push(['logout', input]);
      return { status: 204 };
    },
    async logoutAll(userId) {
      calls.push(['logoutAll', userId]);
      return { status: 204, revoked: 1 };
    },
    async authenticate(token) {
      calls.push(['authenticate', token]);
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return USER;
    },
  };
  return Object.assign(base, overrides);
}

async function withServer(service, fn) {
  const app = createApp(CONFIG, { authService: service });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('register sets an HttpOnly refresh cookie and keeps secrets out of the body', async () => {
  const service = fakeService();
  await withServer(service, async (base) => {
    const res = await fetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.test', password: 'correct-horse-battery' }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.accessToken, 'access-token-value');
    assert.equal('refreshToken' in body, false);
    assert.equal(JSON.stringify(body).includes('refresh-token-secret'), false);
    assert.equal(JSON.stringify(body).includes('password'), false);

    const rawCookie = res.headers.getSetCookie().find((c) => c.startsWith('syntra_refresh='));
    assert.ok(rawCookie, 'refresh cookie must be set');
    assert.match(rawCookie, /HttpOnly/i);
    assert.match(rawCookie, /SameSite=Lax/i);
    assert.match(rawCookie, /Path=\/api\/auth/);
    assert.match(rawCookie, /Max-Age=604800/);
    assert.equal(/Domain=/i.test(rawCookie), false, 'localhost must not get a Domain attribute');
    assert.equal(service.calls[0][1].userAgent !== undefined, true);
  });
});

test('refresh reads the cookie, rotates it and logout clears it', async () => {
  const service = fakeService();
  await withServer(service, async (base) => {
    const refreshed = await fetch(`${base}/api/auth/refresh`, {
      method: 'POST',
      headers: { cookie: 'syntra_refresh=old-refresh-token' },
    });
    assert.equal(refreshed.status, 200);
    const setCookies = refreshed.headers.getSetCookie();
    assert.ok(setCookies.some((c) => c.includes('syntra_refresh=new-refresh-token')));
    assert.equal(service.calls[0][0], 'refresh');
    assert.equal(service.calls[0][1].refreshToken, 'old-refresh-token');

    const loggedOut = await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      headers: { cookie: 'syntra_refresh=new-refresh-token' },
    });
    assert.equal(loggedOut.status, 204);
    const cleared = loggedOut.headers.getSetCookie().find((c) => c.startsWith('syntra_refresh='));
    assert.ok(cleared);
    assert.match(cleared, /Expires=Thu, 01 Jan 1970/);
    assert.equal(service.calls[1][1].refreshToken, 'new-refresh-token');
  });
});

test('/me needs a bearer access token and /logout-all revokes sessions', async () => {
  const service = fakeService();
  await withServer(service, async (base) => {
    const noToken = await fetch(`${base}/api/auth/me`);
    assert.equal(noToken.status, 401);
    assert.deepEqual(await noToken.json(), { error: 'unauthorized' });

    const withToken = await fetch(`${base}/api/auth/me`, {
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(withToken.status, 200);
    const body = await withToken.json();
    assert.equal(body.user.email, 'user@example.test');

    const all = await fetch(`${base}/api/auth/logout-all`, {
      method: 'POST',
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(all.status, 204);
    assert.deepEqual(service.calls.find((c) => c[0] === 'logoutAll'), ['logoutAll', 'user-1']);
  });
});

test('AuthError maps to status, code and retry-after; other errors do not leak details', async () => {
  const locked = fakeService({
    async login() {
      throw new AuthError('account_locked', 429, { 'retry-after': '900' });
    },
  });
  await withServer(locked, async (base) => {
    const res = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.test', password: 'correct-horse-battery' }),
    });
    assert.equal(res.status, 429);
    assert.equal(res.headers.get('retry-after'), '900');
    assert.deepEqual(await res.json(), { error: 'account_locked' });
  });

  const broken = fakeService({
    async login() {
      throw new Error('connect ECONNREFUSED postgresql://secret-value@localhost/db');
    },
  });
  await withServer(broken, async (base) => {
    const originalError = console.error;
    console.error = () => {};
    try {
      const res = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'user@example.test', password: 'correct-horse-battery' }),
      });
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), { error: 'internal_error' });
      assert.equal(text.includes('secret-value'), false);
    } finally {
      console.error = originalError;
    }
  });
});

test('secure cookie flags follow config and a non-local domain is added', async () => {
  const service = fakeService();
  const app = createApp(
    { ...CONFIG, security: { cookieSecure: true, cookieSameSite: 'strict', cookieDomain: 'app.example.test' } },
    { authService: service },
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.test', password: 'correct-horse-battery' }),
    });
    const rawCookie = res.headers.getSetCookie().find((c) => c.startsWith('syntra_refresh='));
    assert.match(rawCookie, /Secure/);
    assert.match(rawCookie, /SameSite=Strict/);
    assert.match(rawCookie, /Domain=app\.example\.test/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
