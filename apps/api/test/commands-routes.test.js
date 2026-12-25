import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { CommandError } from '../src/commands/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const CMD = '33333333-3333-4333-8333-333333333333';
const APPROVAL = '44444444-4444-4444-8444-444444444444';
const COMMAND = { id: CMD, workspaceId: WS, status: 'DRAFT', approvals: [], workflows: [], results: [] };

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
    async createCommand(...args) { calls.push(['createCommand', ...args]); return { status: 'created', command: COMMAND }; },
    async listCommands(...args) { calls.push(['listCommands', ...args]); return [COMMAND]; },
    async getCommand(...args) { calls.push(['getCommand', ...args]); return COMMAND; },
    async planCommand(...args) { calls.push(['planCommand', ...args]); return COMMAND; },
    async decideApproval(...args) { calls.push(['decideApproval', ...args]); return COMMAND; },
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

test('command routes are absent without a service and need auth', async () => {
  const basePath = `/api/workspaces/${WS}/commands`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + basePath)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), commandService: service }), async (base) => {
    const res = await fetch(base + basePath);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('command routes forward parameters and statuses', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  await withServer(createApp(CONFIG, { authService: fakeAuth(), commandService: service }), async (base) => {
    const basePath = `/api/workspaces/${WS}/commands`;
    const created = await fetch(base + basePath, { method: 'POST', headers, body: JSON.stringify({ title: 'T' }) });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).command.id, CMD);
    assert.deepEqual(service.calls[0], ['createCommand', USER.id, WS, { title: 'T' }]);

    const listed = await fetch(`${base}${basePath}?status=DRAFT`, { headers });
    assert.equal(listed.status, 200);
    assert.deepEqual(service.calls[1], ['listCommands', USER.id, WS, { status: 'DRAFT' }]);

    assert.equal((await fetch(`${base}${basePath}/${CMD}`, { headers })).status, 200);
    assert.deepEqual(service.calls[2], ['getCommand', USER.id, WS, CMD]);

    const plan = await fetch(`${base}${basePath}/${CMD}/plan`, {
      method: 'POST', headers, body: JSON.stringify({ handoff: { target: 't', scope: 's' } }),
    });
    assert.equal(plan.status, 200);
    assert.deepEqual(service.calls[3], ['planCommand', USER.id, WS, CMD, { handoff: { target: 't', scope: 's' } }]);

    const decision = await fetch(`${base}${basePath}/${CMD}/approvals/${APPROVAL}/decision`, {
      method: 'POST', headers, body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(decision.status, 200);
    assert.deepEqual(service.calls[4], ['decideApproval', USER.id, WS, CMD, APPROVAL, { decision: 'approved' }]);
  });

  const replay = fakeService({
    async createCommand() {
      return { status: 'replay', command: COMMAND };
    },
  });
  await withServer(createApp(CONFIG, { authService: fakeAuth(), commandService: replay }), async (base) => {
    const res = await fetch(`${base}/api/workspaces/${WS}/commands`, {
      method: 'POST', headers, body: JSON.stringify({}),
    });
    assert.equal(res.status, 200);
  });
});

test('CommandError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new CommandError('invalid_handoff', 400), 400, 'invalid_handoff'],
    [new CommandError('forbidden', 403), 403, 'forbidden'],
    [new CommandError('command_not_found', 404), 404, 'command_not_found'],
    [new CommandError('command_not_plannable', 409), 409, 'command_not_plannable'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async planCommand() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), commandService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS}/commands/${CMD}/plan`, {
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
