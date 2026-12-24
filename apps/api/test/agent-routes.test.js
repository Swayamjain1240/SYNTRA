import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { AgentError } from '../src/agents/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS_ID = '22222222-2222-4222-8222-222222222222';
const AGENT_ID = '33333333-3333-4333-8333-333333333333';
const AGENT = {
  id: AGENT_ID,
  name: 'Project Manager',
  slug: 'project-manager',
  division: 'genesis',
  role: 'Project Manager',
  description: '',
  lifecycleState: 'draft',
  currentVersion: { id: '44444444-4444-4444-8444-444444444444', version: '1.0.0' },
  versions: [],
  createdAt: '2026-12-24T00:00:00.000Z',
  updatedAt: '2026-12-24T00:00:00.000Z',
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

function fakeAgentService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async listAgents(actorId, workspaceId, filters) {
      calls.push(['listAgents', actorId, workspaceId, filters]);
      return [AGENT];
    },
    async createAgent(actorId, workspaceId, input) {
      calls.push(['createAgent', actorId, workspaceId, input]);
      return AGENT;
    },
    async getAgent(actorId, workspaceId, agentId) {
      calls.push(['getAgent', actorId, workspaceId, agentId]);
      return AGENT;
    },
    async addAgentVersion(actorId, workspaceId, agentId, input) {
      calls.push(['addAgentVersion', actorId, workspaceId, agentId, input]);
      return AGENT;
    },
    async setAgentStatus(actorId, workspaceId, agentId, input) {
      calls.push(['setAgentStatus', actorId, workspaceId, agentId, input]);
      return { ...AGENT, lifecycleState: input.lifecycleState };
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

test('agent routes need a bearer token and are absent without a service', async () => {
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    const res = await fetch(`${base}/api/workspaces/${WS_ID}/agents`);
    assert.equal(res.status, 404);
  });

  const service = fakeAgentService();
  const app = createApp(CONFIG, { authService: fakeAuth(), agentService: service });
  await withServer(app, async (base) => {
    const none = await fetch(`${base}/api/workspaces/${WS_ID}/agents`);
    assert.equal(none.status, 401);
    assert.deepEqual(await none.json(), { error: 'unauthorized' });

    const bad = await fetch(`${base}/api/workspaces/${WS_ID}/agents`, {
      headers: { authorization: 'Bearer wrong-token' },
    });
    assert.equal(bad.status, 401);
    assert.equal(service.calls.length, 0);
  });
});

test('agent routes pass workspace, agent and body data to the service', async () => {
  const service = fakeAgentService();
  const app = createApp(CONFIG, { authService: fakeAuth(), agentService: service });
  await withServer(app, async (base) => {
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };

    const listed = await fetch(
      `${base}/api/workspaces/${WS_ID}/agents?division=genesis&lifecycleState=active`,
      { headers },
    );
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).agents[0].id, AGENT_ID);
    assert.deepEqual(service.calls[0], [
      'listAgents',
      USER.id,
      WS_ID,
      { division: 'genesis', lifecycleState: 'active' },
    ]);

    const body = {
      name: 'Project Manager',
      slug: 'project-manager',
      division: 'genesis',
      role: 'Project Manager',
      version: '1.0.0',
    };
    const created = await fetch(`${base}/api/workspaces/${WS_ID}/agents`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).agent.slug, 'project-manager');
    assert.deepEqual(service.calls[1], ['createAgent', USER.id, WS_ID, body]);

    const detail = await fetch(`${base}/api/workspaces/${WS_ID}/agents/${AGENT_ID}`, { headers });
    assert.equal(detail.status, 200);
    assert.deepEqual(service.calls[2], ['getAgent', USER.id, WS_ID, AGENT_ID]);

    const versionBody = { version: '1.1.0', capabilities: ['planning'] };
    const versioned = await fetch(
      `${base}/api/workspaces/${WS_ID}/agents/${AGENT_ID}/versions`,
      { method: 'POST', headers, body: JSON.stringify(versionBody) },
    );
    assert.equal(versioned.status, 201);
    assert.deepEqual(service.calls[3], [
      'addAgentVersion',
      USER.id,
      WS_ID,
      AGENT_ID,
      versionBody,
    ]);

    const status = await fetch(`${base}/api/workspaces/${WS_ID}/agents/${AGENT_ID}/status`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ lifecycleState: 'active' }),
    });
    assert.equal(status.status, 200);
    assert.equal((await status.json()).agent.lifecycleState, 'active');
    assert.deepEqual(service.calls[4], [
      'setAgentStatus',
      USER.id,
      WS_ID,
      AGENT_ID,
      { lifecycleState: 'active' },
    ]);
  });
});

test('AgentError maps to stable codes; unexpected errors hide details', async () => {
  const failing = fakeAgentService({
    async createAgent() {
      throw new AgentError('invalid_version', 400);
    },
    async getAgent() {
      throw new AgentError('agent_not_found', 404);
    },
    async addAgentVersion() {
      throw new AgentError('version_taken', 409);
    },
    async setAgentStatus() {
      throw new AgentError('forbidden', 403);
    },
  });
  const app = createApp(CONFIG, { authService: fakeAuth(), agentService: failing });
  await withServer(app, async (base) => {
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
    const cases = [
      ['POST', `/api/workspaces/${WS_ID}/agents`, {}, 400, 'invalid_version'],
      ['GET', `/api/workspaces/${WS_ID}/agents/${AGENT_ID}`, undefined, 404, 'agent_not_found'],
      [
        'POST',
        `/api/workspaces/${WS_ID}/agents/${AGENT_ID}/versions`,
        {},
        409,
        'version_taken',
      ],
      [
        'PATCH',
        `/api/workspaces/${WS_ID}/agents/${AGENT_ID}/status`,
        { lifecycleState: 'active' },
        403,
        'forbidden',
      ],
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
  });

  const broken = fakeAgentService({
    async listAgents() {
      throw new Error('connect postgresql://secret-value@localhost/db');
    },
  });
  const brokenApp = createApp(CONFIG, { authService: fakeAuth(), agentService: broken });
  await withServer(brokenApp, async (base) => {
    const originalError = console.error;
    console.error = () => {};
    try {
      const res = await fetch(`${base}/api/workspaces/${WS_ID}/agents`, {
        headers: { authorization: 'Bearer good-token' },
      });
      assert.equal(res.status, 500);
      const text = await res.text();
      assert.deepEqual(JSON.parse(text), { error: 'internal_error' });
      assert.equal(text.includes('secret-value'), false);
    } finally {
      console.error = originalError;
    }
  });
});
