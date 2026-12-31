import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ToolError } from '../src/tools/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS_ID = '22222222-2222-4222-8222-222222222222';
const TOOL_ID = '33333333-3333-4333-8333-333333333333';
const EXEC_ID = '44444444-4444-4444-8444-444444444444';
const AGENT_ID = '55555555-5555-4555-8555-555555555555';
const TOOL = {
  id: TOOL_ID,
  name: 'core.text.keywords',
  description: 'Extract keywords',
  division: 'genesis',
  handler: 'core.text.keywords',
  requiresApproval: false,
  limits: { maxInputBytes: 1024, maxOutputBytes: 1024, timeoutMs: 500 },
  lifecycleState: 'active',
  createdAt: '2026-12-31T00:00:00.000Z',
  updatedAt: '2026-12-31T00:00:00.000Z',
};
const EXECUTION = {
  id: EXEC_ID,
  toolId: TOOL_ID,
  toolName: 'core.text.keywords',
  division: 'genesis',
  status: 'SUCCEEDED',
  agentId: AGENT_ID,
  correlationId: 'corr-1',
  output: { keywords: ['alpha'] },
  createdAt: '2026-12-31T00:00:00.000Z',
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

function fakeToolService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async listTools(actorId, workspaceId, filters) {
      calls.push(['listTools', actorId, workspaceId, filters]);
      return [TOOL];
    },
    async registerTool(actorId, workspaceId, input) {
      calls.push(['registerTool', actorId, workspaceId, input]);
      return TOOL;
    },
    async getTool(actorId, workspaceId, toolId) {
      calls.push(['getTool', actorId, workspaceId, toolId]);
      return TOOL;
    },
    async setToolStatus(actorId, workspaceId, toolId, input) {
      calls.push(['setToolStatus', actorId, workspaceId, toolId, input]);
      return TOOL;
    },
    async executeTool(actorId, workspaceId, toolId, input) {
      calls.push(['executeTool', actorId, workspaceId, toolId, input]);
      return EXECUTION;
    },
    async listExecutions(actorId, workspaceId, filters) {
      calls.push(['listExecutions', actorId, workspaceId, filters]);
      return [EXECUTION];
    },
    async getExecution(actorId, workspaceId, executionId) {
      calls.push(['getExecution', actorId, workspaceId, executionId]);
      return EXECUTION;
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

const basePath = `/api/workspaces/${WS_ID}/tools`;

test('tool routes need a bearer token and are absent without a service', async () => {
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    const res = await fetch(`${base}${basePath}`);
    assert.equal(res.status, 404);
  });

  const service = fakeToolService();
  const app = createApp(CONFIG, { authService: fakeAuth(), toolService: service });
  await withServer(app, async (base) => {
    const none = await fetch(`${base}${basePath}`);
    assert.equal(none.status, 401);
    assert.deepEqual(await none.json(), { error: 'unauthorized' });

    const bad = await fetch(`${base}${basePath}`, {
      headers: { authorization: 'Bearer wrong-token' },
    });
    assert.equal(bad.status, 401);
    assert.equal(service.calls.length, 0);
  });
});

test('tool routes pass workspace, ids, filters and bodies to the service', async () => {
  const service = fakeToolService();
  const app = createApp(CONFIG, { authService: fakeAuth(), toolService: service });
  await withServer(app, async (base) => {
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };

    const listed = await fetch(`${base}${basePath}?division=genesis&lifecycleState=active`, { headers });
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).tools[0].id, TOOL_ID);
    assert.deepEqual(service.calls[0], [
      'listTools',
      USER.id,
      WS_ID,
      { division: 'genesis', lifecycleState: 'active' },
    ]);

    const body = {
      name: 'core.text.keywords',
      division: 'genesis',
      handler: 'core.text.keywords',
    };
    const created = await fetch(`${base}${basePath}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).tool.id, TOOL_ID);
    assert.deepEqual(service.calls[1], ['registerTool', USER.id, WS_ID, body]);

    const executions = await fetch(
      `${base}${basePath}/executions?toolId=${TOOL_ID}&status=SUCCEEDED&limit=10`,
      { headers },
    );
    assert.equal(executions.status, 200);
    assert.equal((await executions.json()).executions[0].id, EXEC_ID);
    assert.deepEqual(service.calls[2], [
      'listExecutions',
      USER.id,
      WS_ID,
      { toolId: TOOL_ID, status: 'SUCCEEDED', limit: '10' },
    ]);

    const execution = await fetch(`${base}${basePath}/executions/${EXEC_ID}`, { headers });
    assert.equal(execution.status, 200);
    assert.equal((await execution.json()).execution.id, EXEC_ID);
    assert.deepEqual(service.calls[3], ['getExecution', USER.id, WS_ID, EXEC_ID]);

    const detail = await fetch(`${base}${basePath}/${TOOL_ID}`, { headers });
    assert.equal(detail.status, 200);
    assert.equal((await detail.json()).tool.id, TOOL_ID);
    assert.deepEqual(service.calls[4], ['getTool', USER.id, WS_ID, TOOL_ID]);

    const patched = await fetch(`${base}${basePath}/${TOOL_ID}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ lifecycleState: 'active' }),
    });
    assert.equal(patched.status, 200);
    assert.deepEqual(service.calls[5], [
      'setToolStatus',
      USER.id,
      WS_ID,
      TOOL_ID,
      { lifecycleState: 'active' },
    ]);

    const executeBody = { agentId: AGENT_ID, input: { text: 'alpha beta' }, correlationId: 'corr-1' };
    const executed = await fetch(`${base}${basePath}/${TOOL_ID}/execute`, {
      method: 'POST',
      headers,
      body: JSON.stringify(executeBody),
    });
    assert.equal(executed.status, 200);
    assert.equal((await executed.json()).execution.id, EXEC_ID);
    assert.deepEqual(service.calls[6], ['executeTool', USER.id, WS_ID, TOOL_ID, executeBody]);
  });
});

test('tool errors map to stable codes and hide internal details', async () => {
  const errors = [
    [new ToolError('invalid_name', 400), 400, 'invalid_name'],
    [new ToolError('invalid_handler', 400), 400, 'invalid_handler'],
    [new ToolError('tool_not_allowlisted', 403), 403, 'tool_not_allowlisted'],
    [new ToolError('tool_not_active', 409), 409, 'tool_not_active'],
    [new ToolError('input_too_large', 413), 413, 'input_too_large'],
    [new ToolError('tool_timeout', 504), 504, 'tool_timeout'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeToolService({
    async executeTool() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(
      createApp(CONFIG, { authService: fakeAuth(), toolService: service }),
      async (base) => {
        for (const [, status, code] of errors) {
          const res = await fetch(`${base}${basePath}/${TOOL_ID}/execute`, {
            method: 'POST',
            headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' },
            body: '{}',
          });
          assert.equal(res.status, status);
          const body = await res.json();
          assert.deepEqual(body, { error: code });
          assert.equal(JSON.stringify(body).includes('secret-value'), false);
        }
      },
    );
  } finally {
    console.error = original;
  }
});
