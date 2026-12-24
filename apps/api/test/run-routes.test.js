import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { RunError } from '../src/runs/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS_ID = '22222222-2222-4222-8222-222222222222';
const AGENT_ID = '33333333-3333-4333-8333-333333333333';
const RUN_ID = '44444444-4444-4444-8444-444444444444';
const RUN = {
  id: RUN_ID,
  workspaceId: WS_ID,
  agentId: AGENT_ID,
  status: 'CREATED',
  task: {},
  result: null,
  error: null,
};

function fakeAuth(overrides = {}) {
  return {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return USER;
    },
    ...overrides,
  };
}

function fakeRunService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async listRuns(actorId, workspaceId, agentId, filters) {
      calls.push(['listRuns', actorId, workspaceId, agentId, filters]);
      return [RUN];
    },
    async createRun(actorId, workspaceId, agentId, input) {
      calls.push(['createRun', actorId, workspaceId, agentId, input]);
      return { status: 'created', run: RUN };
    },
    async getRun(actorId, workspaceId, agentId, runId) {
      calls.push(['getRun', actorId, workspaceId, agentId, runId]);
      return RUN;
    },
    async cancelRun(actorId, workspaceId, agentId, runId) {
      calls.push(['cancelRun', actorId, workspaceId, agentId, runId]);
      return { ...RUN, status: 'CANCELLED' };
    },
  };
  return Object.assign(base, overrides);
}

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

test('run routes need a bearer token and are absent without a service', async () => {
  const basePath = `/api/workspaces/${WS_ID}/agents/${AGENT_ID}/runs`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    const res = await fetch(base + basePath);
    assert.equal(res.status, 404);
  });

  const service = fakeRunService();
  const app = createApp(CONFIG, { authService: fakeAuth(), runService: service });
  await withServer(app, async (base) => {
    const none = await fetch(base + basePath);
    assert.equal(none.status, 401);
    assert.deepEqual(await none.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('run routes pass parameters and return 201 or 200 on replay', async () => {
  const service = fakeRunService();
  const app = createApp(CONFIG, { authService: fakeAuth(), runService: service });
  await withServer(app, async (base) => {
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
    const basePath = `/api/workspaces/${WS_ID}/agents/${AGENT_ID}/runs`;

    const listed = await fetch(`${base}${basePath}?status=CREATED`, { headers });
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).runs[0].id, RUN_ID);
    assert.deepEqual(service.calls[0], ['listRuns', USER.id, WS_ID, AGENT_ID, { status: 'CREATED' }]);

    const body = { task: { taskId: 'x' }, idempotencyKey: 'key-1' };
    const created = await fetch(base + basePath, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).run.id, RUN_ID);
    assert.deepEqual(service.calls[1], ['createRun', USER.id, WS_ID, AGENT_ID, body]);

    const detail = await fetch(`${base}${basePath}/${RUN_ID}`, { headers });
    assert.equal(detail.status, 200);
    assert.deepEqual(service.calls[2], ['getRun', USER.id, WS_ID, AGENT_ID, RUN_ID]);

    const cancelled = await fetch(`${base}${basePath}/${RUN_ID}/cancel`, {
      method: 'POST',
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).run.status, 'CANCELLED');
    assert.deepEqual(service.calls[3], ['cancelRun', USER.id, WS_ID, AGENT_ID, RUN_ID]);
  });

  const replay = fakeRunService({
    async createRun() {
      return { status: 'replay', run: RUN };
    },
  });
  await withServer(createApp(CONFIG, { authService: fakeAuth(), runService: replay }), async (base) => {
    const res = await fetch(`${base}/api/workspaces/${WS_ID}/agents/${AGENT_ID}/runs`, {
      method: 'POST',
      headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' },
      body: JSON.stringify({ task: {} }),
    });
    assert.equal(res.status, 200);
  });
});

test('RunError maps to stable codes; unexpected errors hide details', async () => {
  const failing = fakeRunService({
    async createRun() {
      throw new RunError('invalid_agent_task', 400);
    },
    async getRun() {
      throw new RunError('run_not_found', 404);
    },
    async cancelRun() {
      throw new RunError('run_not_cancellable', 409);
    },
    async listRuns() {
      throw new Error('connect postgresql://user:secret-value@localhost/db');
    },
  });
  const app = createApp(CONFIG, { authService: fakeAuth(), runService: failing });
  await withServer(app, async (base) => {
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
    const basePath = `/api/workspaces/${WS_ID}/agents/${AGENT_ID}/runs`;
    const cases = [
      ['POST', basePath, {}, 400, 'invalid_agent_task'],
      ['GET', `${basePath}/${RUN_ID}`, undefined, 404, 'run_not_found'],
      ['POST', `${basePath}/${RUN_ID}/cancel`, undefined, 409, 'run_not_cancellable'],
    ];
    for (const [method, path, body, status, code] of cases) {
      const res = await fetch(base + path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      assert.equal(res.status, status, `${method} ${path}`);
      assert.deepEqual(await res.json(), { error: code });
    }

    const original = console.error;
    console.error = () => {};
    try {
      const res = await fetch(base + basePath, { headers });
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), { error: 'internal_error' });
      assert.equal(text.includes('secret-value'), false);
    } finally {
      console.error = original;
    }
  });
});
