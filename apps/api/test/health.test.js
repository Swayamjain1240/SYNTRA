import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };

async function withServer(fn) {
  const server = createApp(CONFIG);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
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

test('unknown route returns 404 JSON', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/nope`);
    assert.equal(res.status, 404);
    assert.deepEqual(await res.json(), { error: 'not_found' });
  });
});
