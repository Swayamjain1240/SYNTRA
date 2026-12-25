import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { WorkflowError } from '../src/workflows/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const WF = '33333333-3333-4333-8333-333333333333';
const APPROVAL = '44444444-4444-4444-8444-444444444444';
const WORKFLOW = { id: WF, workspaceId: WS, status: 'DRAFT', tasks: [], approvals: [], checkpoints: [] };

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
    async createWorkflow(...args) { calls.push(['createWorkflow', ...args]); return { status: 'created', workflow: WORKFLOW }; },
    async listWorkflows(...args) { calls.push(['listWorkflows', ...args]); return [WORKFLOW]; },
    async getWorkflow(...args) { calls.push(['getWorkflow', ...args]); return WORKFLOW; },
    async planWorkflow(...args) { calls.push(['planWorkflow', ...args]); return WORKFLOW; },
    async startWorkflow(...args) { calls.push(['startWorkflow', ...args]); return WORKFLOW; },
    async decideApproval(...args) { calls.push(['decideApproval', ...args]); return WORKFLOW; },
    async pauseWorkflow(...args) { calls.push(['pauseWorkflow', ...args]); return WORKFLOW; },
    async resumeWorkflow(...args) { calls.push(['resumeWorkflow', ...args]); return WORKFLOW; },
    async cancelWorkflow(...args) { calls.push(['cancelWorkflow', ...args]); return WORKFLOW; },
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

test('workflow routes are absent without a service and need auth', async () => {
  const basePath = `/api/workspaces/${WS}/workflows`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + basePath)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), workflowService: service }), async (base) => {
    const res = await fetch(base + basePath);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('workflow routes forward parameters and statuses', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  await withServer(createApp(CONFIG, { authService: fakeAuth(), workflowService: service }), async (base) => {
    const basePath = `/api/workspaces/${WS}/workflows`;
    const created = await fetch(base + basePath, { method: 'POST', headers, body: JSON.stringify({ title: 'T' }) });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).workflow.id, WF);
    assert.deepEqual(service.calls[0], ['createWorkflow', USER.id, WS, { title: 'T' }]);

    const listed = await fetch(`${base}${basePath}?division=genesis&status=DRAFT`, { headers });
    assert.equal(listed.status, 200);
    assert.deepEqual(service.calls[1], ['listWorkflows', USER.id, WS, { division: 'genesis', status: 'DRAFT' }]);

    assert.equal((await fetch(`${base}${basePath}/${WF}`, { headers })).status, 200);
    assert.deepEqual(service.calls[2], ['getWorkflow', USER.id, WS, WF]);

    const plan = await fetch(`${base}${basePath}/${WF}/plan`, { method: 'POST', headers, body: JSON.stringify({ requireApproval: false }) });
    assert.equal(plan.status, 200);
    assert.deepEqual(service.calls[3], ['planWorkflow', USER.id, WS, WF, { requireApproval: false }]);

    const start = await fetch(`${base}${basePath}/${WF}/start`, { method: 'POST', headers });
    assert.equal(start.status, 200);
    assert.deepEqual(service.calls[4], ['startWorkflow', USER.id, WS, WF]);

    const decision = await fetch(`${base}${basePath}/${WF}/approvals/${APPROVAL}/decision`, {
      method: 'POST', headers, body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(decision.status, 200);
    assert.deepEqual(service.calls[5], ['decideApproval', USER.id, WS, WF, APPROVAL, { decision: 'approved' }]);

    for (const action of ['pause', 'resume', 'cancel']) {
      const res = await fetch(`${base}${basePath}/${WF}/${action}`, { method: 'POST', headers });
      assert.equal(res.status, 200);
    }
    assert.deepEqual(service.calls.slice(6).map((c) => c[0]), ['pauseWorkflow', 'resumeWorkflow', 'cancelWorkflow']);
  });

  const replay = fakeService({
    async createWorkflow() {
      return { status: 'replay', workflow: WORKFLOW };
    },
  });
  await withServer(createApp(CONFIG, { authService: fakeAuth(), workflowService: replay }), async (base) => {
    const res = await fetch(`${base}/api/workspaces/${WS}/workflows`, {
      method: 'POST', headers, body: JSON.stringify({}),
    });
    assert.equal(res.status, 200);
  });
});

test('WorkflowError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new WorkflowError('invalid_plan', 400), 400, 'invalid_plan'],
    [new WorkflowError('forbidden', 403), 403, 'forbidden'],
    [new WorkflowError('workflow_not_found', 404), 404, 'workflow_not_found'],
    [new WorkflowError('workflow_not_plannable', 409), 409, 'workflow_not_plannable'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async createWorkflow() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), workflowService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS}/workflows`, {
          method: 'POST',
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
