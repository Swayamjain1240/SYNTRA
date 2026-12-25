import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { MemoryError } from '../src/memory/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const RECORD = { id: '33333333-3333-4333-8333-333333333333', key: 'note', scope: 'division' };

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
    async listMemory(...args) { calls.push(['listMemory', ...args]); return [RECORD]; },
    async createMemory(...args) { calls.push(['createMemory', ...args]); return RECORD; },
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

test('memory routes are absent without a service, need auth and forward filters', async () => {
  const path = `/api/workspaces/${WS}/memory`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + path)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), memoryService: service }), async (base) => {
    const noAuth = await fetch(base + path);
    assert.equal(noAuth.status, 401);
    assert.equal(service.calls.length, 0);
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
    const listed = await fetch(`${base}${path}?division=genesis&workflowId=abc&kind=fact&q=note&limit=5`, { headers });
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).memory[0].id, RECORD.id);
    assert.deepEqual(service.calls[0], ['listMemory', USER.id, WS, {
      division: 'genesis', workflowId: 'abc', kind: 'fact', q: 'note', limit: '5',
    }]);
    const created = await fetch(base + path, {
      method: 'POST', headers, body: JSON.stringify({ division: 'genesis', key: 'note', content: 'hello' }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual(service.calls[1], ['createMemory', USER.id, WS, { division: 'genesis', key: 'note', content: 'hello' }]);
  });
});

test('MemoryError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new MemoryError('invalid_division', 400), 400, 'invalid_division'],
    [new MemoryError('forbidden', 403), 403, 'forbidden'],
    [new MemoryError('workflow_not_found', 404), 404, 'workflow_not_found'],
    [new MemoryError('memory_key_taken', 409), 409, 'memory_key_taken'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async createMemory() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), memoryService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS}/memory`, {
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
