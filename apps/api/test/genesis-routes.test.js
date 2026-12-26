import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ProjectError } from '../src/genesis/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const PRJ = '33333333-3333-4333-8333-333333333333';
const PROJECT = {
  id: PRJ,
  workspaceId: WS,
  name: 'Shop API',
  status: 'DRAFT',
  stack: [],
  constraints: [],
  workflows: [],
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
    async createProject(...args) { calls.push(['createProject', ...args]); return { status: 'created', project: PROJECT }; },
    async listProjects(...args) { calls.push(['listProjects', ...args]); return [PROJECT]; },
    async getProject(...args) { calls.push(['getProject', ...args]); return PROJECT; },
    async updateProject(...args) { calls.push(['updateProject', ...args]); return PROJECT; },
    async configureProject(...args) { calls.push(['configureProject', ...args]); return PROJECT; },
    async activateProject(...args) { calls.push(['activateProject', ...args]); return PROJECT; },
    async archiveProject(...args) { calls.push(['archiveProject', ...args]); return PROJECT; },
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

test('genesis project routes are absent without a service and need auth', async () => {
  const basePath = `/api/workspaces/${WS}/genesis/projects`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + basePath)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    const res = await fetch(base + basePath);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('genesis project routes forward parameters and replay status', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    const basePath = `/api/workspaces/${WS}/genesis/projects`;
    const created = await fetch(base + basePath, {
      method: 'POST', headers, body: JSON.stringify({ name: 'Shop API', objective: 'Build it.' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).project.id, PRJ);
    assert.deepEqual(service.calls[0], ['createProject', USER.id, WS, { name: 'Shop API', objective: 'Build it.' }]);

    const listed = await fetch(`${base}${basePath}?status=DRAFT`, { headers });
    assert.equal(listed.status, 200);
    assert.deepEqual(service.calls[1], ['listProjects', USER.id, WS, { status: 'DRAFT' }]);

    assert.equal((await fetch(`${base}${basePath}/${PRJ}`, { headers })).status, 200);
    assert.deepEqual(service.calls[2], ['getProject', USER.id, WS, PRJ]);

    const patched = await fetch(`${base}${basePath}/${PRJ}`, {
      method: 'PATCH', headers, body: JSON.stringify({ name: 'New' }),
    });
    assert.equal(patched.status, 200);
    assert.deepEqual(service.calls[3], ['updateProject', USER.id, WS, PRJ, { name: 'New' }]);

    const configured = await fetch(`${base}${basePath}/${PRJ}/configuration`, {
      method: 'PUT', headers, body: JSON.stringify({ stack: ['Node.js'] }),
    });
    assert.equal(configured.status, 200);
    assert.deepEqual(service.calls[4], ['configureProject', USER.id, WS, PRJ, { stack: ['Node.js'] }]);

    const activated = await fetch(`${base}${basePath}/${PRJ}/activate`, { method: 'POST', headers });
    assert.equal(activated.status, 200);
    assert.deepEqual(service.calls[5], ['activateProject', USER.id, WS, PRJ]);

    const archived = await fetch(`${base}${basePath}/${PRJ}/archive`, { method: 'POST', headers });
    assert.equal(archived.status, 200);
    assert.deepEqual(service.calls[6], ['archiveProject', USER.id, WS, PRJ]);
  });

  const replay = fakeService({
    async createProject() {
      return { status: 'replay', project: PROJECT };
    },
  });
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: replay }), async (base) => {
    const res = await fetch(`${base}/api/workspaces/${WS}/genesis/projects`, {
      method: 'POST', headers, body: JSON.stringify({}),
    });
    assert.equal(res.status, 200);
  });
});

test('ProjectError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new ProjectError('invalid_stack', 400), 400, 'invalid_stack'],
    [new ProjectError('forbidden', 403), 403, 'forbidden'],
    [new ProjectError('project_not_found', 404), 404, 'project_not_found'],
    [new ProjectError('project_not_active', 409), 409, 'project_not_active'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async configureProject() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS}/genesis/projects/${PRJ}/configuration`, {
          method: 'PUT',
          headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' },
          body: '{}',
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
