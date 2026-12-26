import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ProjectError } from '../src/genesis/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const ROSTER = {
  roles: ['product_manager', 'business_analyst'],
  created: ['product-manager', 'business-analyst'],
  existing: [],
  agents: [{ id: 'agent-1', slug: 'product-manager' }],
};

function fakeAuth() {
  return {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return USER;
    },
  };
}

function fakeService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async installRoster(...args) {
      calls.push(['installRoster', ...args]);
      return { status: 'created', roster: ROSTER };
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

test('genesis roster route needs a service and auth', async () => {
  const path = `/api/workspaces/${WS}/genesis/roster/install`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('genesis roster route forwards the roles and maps created/existing status', async () => {
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  const path = `/api/workspaces/${WS}/genesis/roster/install`;
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    const created = await fetch(base + path, {
      method: 'POST',
      headers,
      body: JSON.stringify({ roles: ['product_manager'] }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { roster: ROSTER });
    assert.deepEqual(service.calls[0], ['installRoster', USER.id, WS, { roles: ['product_manager'] }]);
  });

  const existing = fakeService({
    async installRoster(...args) {
      this.calls.push(['installRoster', ...args]);
      return { status: 'existing', roster: { ...ROSTER, created: [], existing: ROSTER.created } };
    },
  });
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: existing }), async (base) => {
    const res = await fetch(base + path, { method: 'POST', headers, body: '{}' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.roster.created, []);
    assert.deepEqual(existing.calls[0], ['installRoster', USER.id, WS, {}]);
  });
});

test('genesis roster route maps project errors to their status codes', async () => {
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  const path = `/api/workspaces/${WS}/genesis/roster/install`;
  for (const [code, status] of [
    ['invalid_roles', 400],
    ['forbidden', 403],
    ['workspace_not_found', 404],
  ]) {
    const service = fakeService({
      async installRoster() {
        throw new ProjectError(code, status);
      },
    });
    await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
      const res = await fetch(base + path, { method: 'POST', headers, body: '{}' });
      assert.equal(res.status, status);
      assert.deepEqual(await res.json(), { error: code });
    });
  }
});
