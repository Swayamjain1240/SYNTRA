import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ObservabilityError } from '../src/observability/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const OVERVIEW = { generatedAt: '2026-01-01T00:00:00.000Z', workflows: { total: 0 } };
const EVENT = { id: 'e1', action: 'command.plan', outcome: 'ok' };
const TRACE = { correlationId: 'corr-1', workflows: [], tasks: [], runs: [], jobs: [], usage: [] };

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
    async getOverview(...args) { calls.push(['getOverview', ...args]); return OVERVIEW; },
    async listAudit(...args) { calls.push(['listAudit', ...args]); return [EVENT]; },
    async getTrace(...args) { calls.push(['getTrace', ...args]); return TRACE; },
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

test('observability routes are absent without a service and need auth', async () => {
  const basePath = `/api/workspaces/${WS}/observability`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(`${base}${basePath}/overview`)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), observabilityService: service }), async (base) => {
    const res = await fetch(`${base}${basePath}/overview`);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('observability routes forward parameters and return data', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token' };
  await withServer(createApp(CONFIG, { authService: fakeAuth(), observabilityService: service }), async (base) => {
    const basePath = `/api/workspaces/${WS}/observability`;
    const overview = await fetch(`${base}${basePath}/overview`, { headers });
    assert.equal(overview.status, 200);
    assert.equal((await overview.json()).overview.workflows.total, 0);
    assert.deepEqual(service.calls[0], ['getOverview', USER.id, WS]);

    const audit = await fetch(
      `${base}${basePath}/audit?action=command.plan&outcome=ok&division=core&resourceType=command&limit=5`,
      { headers },
    );
    assert.equal(audit.status, 200);
    assert.equal((await audit.json()).events[0].id, 'e1');
    assert.deepEqual(service.calls[1], ['listAudit', USER.id, WS, {
      action: 'command.plan', outcome: 'ok', division: 'core', resourceType: 'command', limit: '5',
    }]);

    const trace = await fetch(`${base}${basePath}/traces/corr-1`, { headers });
    assert.equal(trace.status, 200);
    assert.equal((await trace.json()).trace.correlationId, 'corr-1');
    assert.deepEqual(service.calls[2], ['getTrace', USER.id, WS, 'corr-1']);
  });
});

test('ObservabilityError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new ObservabilityError('invalid_action', 400), 400, 'invalid_action'],
    [new ObservabilityError('forbidden', 403), 403, 'forbidden'],
    [new ObservabilityError('trace_not_found', 404), 404, 'trace_not_found'],
    [new Error('postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async getOverview() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(createApp(CONFIG, { authService: fakeAuth(), observabilityService: service }), async (base) => {
      for (const [, status, code] of errors) {
        const res = await fetch(`${base}/api/workspaces/${WS}/observability/overview`, {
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
