import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { UsageError } from '../src/usage/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS_ID = '22222222-2222-4222-8222-222222222222';

function fakeAuth() {
  return {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return USER;
    },
  };
}

function fakeUsageService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async getUsage(actorId, workspaceId, filters) {
      calls.push({ actorId, workspaceId, filters });
      return {
        summary: { requests: 1 },
        quota: { workspace: { limit: 500, used: 1, remaining: 499, status: 'ok' } },
        byModel: [],
        byWorkflow: [],
        recent: [],
        filters: { workflowId: null, provider: null, limit: 50 },
      };
    },
  };
  return Object.assign(base, overrides);
}

async function withServer(app, fn) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('usage route is absent without a service, needs auth and returns usage', async () => {
  const path = `/api/workspaces/${WS_ID}/usage`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    const res = await fetch(base + path);
    assert.equal(res.status, 404);
  });

  const service = fakeUsageService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), usageService: service }), async (base) => {
    const noAuth = await fetch(base + path);
    assert.equal(noAuth.status, 401);
    assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);

    const res = await fetch(`${base}${path}?provider=bansos&limit=5`, {
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.usage.summary.requests, 1);
    assert.deepEqual(service.calls[0], {
      actorId: USER.id,
      workspaceId: WS_ID,
      filters: { workflowId: undefined, provider: 'bansos', limit: '5' },
    });
  });
});

test('usage route maps UsageError codes and hides unexpected errors', async () => {
  const errors = [
    [new UsageError('workspace_not_found', 404), 404, 'workspace_not_found'],
    [new UsageError('forbidden', 403), 403, 'forbidden'],
    [new UsageError('invalid_limit', 400), 400, 'invalid_limit'],
    [new Error('postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeUsageService({
    async getUsage() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), usageService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS_ID}/usage`, {
          headers: { authorization: 'Bearer good-token' },
        });
        assert.equal(res.status, status);
        const text = await res.text();
        assert.deepEqual(JSON.parse(text), { error: code });
        assert.equal(text.includes('secret-value'), false);
      }
    });
  } finally {
    console.error = original;
  }
});
