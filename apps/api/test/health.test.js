import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };

async function withServer(fn) {
  const app = createApp(CONFIG);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('GET /health returns ok and no secrets', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    const body = await res.json();
    assert.deepEqual(body, { status: 'ok', app: 'SYNTRA', env: 'local' });
  });
});

test('GET / returns a simple message', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
  });
});

test('unknown route returns 404 JSON and auth routes are absent without a service', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found' });
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST' });
    assert.equal(login.status, 404);
  });
});

test('malformed JSON and oversized bodies get JSON errors without stack traces', async () => {
  await withServer(async (base) => {
    const bad = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"email":',
    });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'invalid_json' });

    const large = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@b.test', password: 'x'.repeat(40 * 1024) }),
    });
    assert.equal(large.status, 413);
    assert.deepEqual(await large.json(), { error: 'payload_too_large' });
  });
});
