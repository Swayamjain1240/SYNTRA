import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { WorkspaceError } from '../src/workspaces/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS_ID = '22222222-2222-4222-8222-222222222222';
const TARGET_ID = '33333333-3333-4333-8333-333333333333';
const WORKSPACE = {
  id: WS_ID,
  name: 'Alpha',
  slug: 'alpha',
  role: 'owner',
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

function fakeWorkspaceService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async createWorkspace(actorId, input) {
      calls.push(['createWorkspace', actorId, input]);
      return WORKSPACE;
    },
    async listWorkspaces(actorId) {
      calls.push(['listWorkspaces', actorId]);
      return [WORKSPACE];
    },
    async getWorkspace(actorId, workspaceId) {
      calls.push(['getWorkspace', actorId, workspaceId]);
      return WORKSPACE;
    },
    async updateWorkspace(actorId, workspaceId, input) {
      calls.push(['updateWorkspace', actorId, workspaceId, input]);
      return { ...WORKSPACE, name: input.name };
    },
    async listMembers(actorId, workspaceId) {
      calls.push(['listMembers', actorId, workspaceId]);
      return [{ userId: TARGET_ID, email: 'member@example.test', role: 'developer' }];
    },
    async addMember(actorId, workspaceId, input) {
      calls.push(['addMember', actorId, workspaceId, input]);
      return { userId: TARGET_ID, email: input.email, displayName: 'Member', role: input.role };
    },
    async updateMemberRole(actorId, workspaceId, targetUserId, input) {
      calls.push(['updateMemberRole', actorId, workspaceId, targetUserId, input]);
      return { userId: targetUserId, email: 'member@example.test', role: input.role };
    },
    async removeMember(actorId, workspaceId, targetUserId) {
      calls.push(['removeMember', actorId, workspaceId, targetUserId]);
      return { removed: true };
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

test('workspace routes need a bearer token and are absent without services', async () => {
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    const res = await fetch(`${base}/api/workspaces`);
    assert.equal(res.status, 404);
  });

  const service = fakeWorkspaceService();
  const app = createApp(CONFIG, { authService: fakeAuth(), workspaceService: service });
  await withServer(app, async (base) => {
    const none = await fetch(`${base}/api/workspaces`);
    assert.equal(none.status, 401);
    assert.deepEqual(await none.json(), { error: 'unauthorized' });

    const bad = await fetch(`${base}/api/workspaces`, {
      headers: { authorization: 'Bearer wrong-token' },
    });
    assert.equal(bad.status, 401);
    assert.equal(service.calls.length, 0);
  });
});

test('create, list, update and member routes pass validated input to the service', async () => {
  const service = fakeWorkspaceService();
  const app = createApp(CONFIG, { authService: fakeAuth(), workspaceService: service });
  await withServer(app, async (base) => {
    const auth = { authorization: 'Bearer good-token', 'content-type': 'application/json' };

    const created = await fetch(`${base}/api/workspaces`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: 'Alpha', slug: 'alpha' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).workspace.id, WS_ID);
    assert.deepEqual(service.calls[0], ['createWorkspace', USER.id, { name: 'Alpha', slug: 'alpha' }]);

    const listed = await fetch(`${base}/api/workspaces`, { headers: auth });
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).workspaces.length, 1);

    const one = await fetch(`${base}/api/workspaces/${WS_ID}`, { headers: auth });
    assert.equal(one.status, 200);

    const updated = await fetch(`${base}/api/workspaces/${WS_ID}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ name: 'Beta' }),
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).workspace.name, 'Beta');

    const members = await fetch(`${base}/api/workspaces/${WS_ID}/members`, { headers: auth });
    assert.equal(members.status, 200);
    assert.equal((await members.json()).members[0].role, 'developer');

    const added = await fetch(`${base}/api/workspaces/${WS_ID}/members`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ email: 'member@example.test', role: 'developer' }),
    });
    assert.equal(added.status, 201);
    assert.equal((await added.json()).member.role, 'developer');

    const changed = await fetch(`${base}/api/workspaces/${WS_ID}/members/${TARGET_ID}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ role: 'viewer' }),
    });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).member.role, 'viewer');

    const removed = await fetch(`${base}/api/workspaces/${WS_ID}/members/${TARGET_ID}`, {
      method: 'DELETE',
      headers: auth,
    });
    assert.equal(removed.status, 204);
    assert.deepEqual(service.calls.at(-1), ['removeMember', USER.id, WS_ID, TARGET_ID]);
  });
});

test('WorkspaceError maps to stable codes; unexpected errors hide details', async () => {
  const failing = fakeWorkspaceService({
    async updateWorkspace() {
      throw new WorkspaceError('forbidden', 403);
    },
    async removeMember() {
      throw new WorkspaceError('last_owner', 409);
    },
  });
  const app = createApp(CONFIG, { authService: fakeAuth(), workspaceService: failing });
  await withServer(app, async (base) => {
    const auth = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
    const forbidden = await fetch(`${base}/api/workspaces/${WS_ID}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({ name: 'Nope' }),
    });
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), { error: 'forbidden' });

    const lastOwner = await fetch(`${base}/api/workspaces/${WS_ID}/members/${TARGET_ID}`, {
      method: 'DELETE',
      headers: auth,
    });
    assert.equal(lastOwner.status, 409);
    assert.deepEqual(await lastOwner.json(), { error: 'last_owner' });
  });

  const broken = fakeWorkspaceService({
    async listWorkspaces() {
      throw new Error('connect postgresql://secret-value@localhost/db');
    },
  });
  const brokenApp = createApp(CONFIG, { authService: fakeAuth(), workspaceService: broken });
  await withServer(brokenApp, async (base) => {
    const originalError = console.error;
    console.error = () => {};
    try {
      const res = await fetch(`${base}/api/workspaces`, {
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
