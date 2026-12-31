import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import {
  createHttpGuard,
  parseAllowedOrigins,
  DEFAULT_ALLOWED_ORIGINS,
} from '../src/security/http-guard.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };

async function withServer(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('parseAllowedOrigins uses env values or the localhost defaults', () => {
  assert.deepEqual(parseAllowedOrigins(''), [...DEFAULT_ALLOWED_ORIGINS]);
  assert.deepEqual(
    parseAllowedOrigins('https://app.example.test/, http://localhost:5173'),
    ['https://app.example.test', 'http://localhost:5173'],
  );
  assert.ok(DEFAULT_ALLOWED_ORIGINS.includes('http://localhost:5173'));
  assert.ok(DEFAULT_ALLOWED_ORIGINS.includes('http://127.0.0.1:5173'));
});

test('state-changing requests with a foreign Origin are rejected; allowed or absent Origin passes', async () => {
  const guard = createHttpGuard({
    allowedOrigins: ['http://localhost:5173'],
    rateLimit: { windowMs: 60000, max: 100 },
    authRateLimit: { windowMs: 60000, max: 100 },
  });
  const app = createApp(CONFIG, { httpGuard: guard });
  await withServer(app, async (base) => {
    const blocked = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://evil.example' },
      body: '{}',
    });
    assert.equal(blocked.status, 403);
    assert.deepEqual(await blocked.json(), { error: 'invalid_origin' });

    const blockedPut = await fetch(`${base}/health`, {
      method: 'PUT',
      headers: { origin: 'http://evil.example' },
    });
    assert.equal(blockedPut.status, 403);

    const allowed = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://LOCALHOST:5173/' },
      body: '{}',
    });
    assert.equal(allowed.status, 404);

    const noOrigin = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(noOrigin.status, 404);

    const safeGet = await fetch(`${base}/health`, {
      headers: { origin: 'http://evil.example' },
    });
    assert.equal(safeGet.status, 200);
  });
});

test('per-IP rate limits return 429 and separate auth from other API traffic', async () => {
  let current = 1_000_000;
  const guard = createHttpGuard({
    rateLimit: { windowMs: 60000, max: 2 },
    authRateLimit: { windowMs: 60000, max: 1 },
    now: () => current,
  });
  const app = createApp(CONFIG, { httpGuard: guard });
  await withServer(app, async (base) => {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal((await fetch(`${base}/health`)).status, 200);
    const limited = await fetch(`${base}/health`);
    assert.equal(limited.status, 429);
    assert.deepEqual(await limited.json(), { error: 'rate_limited' });
    assert.equal(limited.headers.get('retry-after'), '60');

    // The auth bucket is separate and has its own limit.
    const authOk = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(authOk.status, 404);
    const authLimited = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    assert.equal(authLimited.status, 429);
    assert.deepEqual(await authLimited.json(), { error: 'rate_limited' });

    // After the window passes, requests are allowed again.
    current += 60001;
    assert.equal((await fetch(`${base}/health`)).status, 200);
    assert.equal(
      (await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })).status,
      404,
    );
  });
});
