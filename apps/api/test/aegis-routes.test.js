import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { InvestigationError } from '../src/aegis/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const INV = '33333333-3333-4333-8333-333333333333';
const INVESTIGATION = {
  id: INV,
  workspaceId: WS,
  name: 'Suspicious login',
  objective: 'Investigate repeated failed logins.',
  incidentType: null,
  status: 'DRAFT',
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
    async createInvestigation(...args) {
      calls.push(['createInvestigation', ...args]);
      return { status: 'created', investigation: INVESTIGATION };
    },
    async listInvestigations(...args) {
      calls.push(['listInvestigations', ...args]);
      return [INVESTIGATION];
    },
    async getInvestigation(...args) {
      calls.push(['getInvestigation', ...args]);
      return INVESTIGATION;
    },
    async updateInvestigation(...args) {
      calls.push(['updateInvestigation', ...args]);
      return INVESTIGATION;
    },
    async configureInvestigation(...args) {
      calls.push(['configureInvestigation', ...args]);
      return INVESTIGATION;
    },
    async activateInvestigation(...args) {
      calls.push(['activateInvestigation', ...args]);
      return INVESTIGATION;
    },
    async archiveInvestigation(...args) {
      calls.push(['archiveInvestigation', ...args]);
      return INVESTIGATION;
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

test('aegis investigation routes are absent without a service and need auth', async () => {
  const basePath = `/api/workspaces/${WS}/aegis/investigations`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + basePath)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), investigationService: service }), async (base) => {
    const res = await fetch(base + basePath);
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'unauthorized' });
    assert.equal(service.calls.length, 0);
  });
});

test('aegis investigation routes forward parameters and replay status', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  await withServer(
    createApp(CONFIG, { authService: fakeAuth(), investigationService: service }),
    async (base) => {
      const basePath = `/api/workspaces/${WS}/aegis/investigations`;
      const created = await fetch(base + basePath, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Suspicious login', objective: 'Investigate.' }),
      });
      assert.equal(created.status, 201);
      assert.equal((await created.json()).investigation.id, INV);
      assert.deepEqual(
        service.calls[0],
        ['createInvestigation', USER.id, WS, { name: 'Suspicious login', objective: 'Investigate.' }],
      );

      const listed = await fetch(`${base}${basePath}?status=DRAFT`, { headers });
      assert.equal(listed.status, 200);
      assert.deepEqual(service.calls[1], ['listInvestigations', USER.id, WS, { status: 'DRAFT' }]);

      assert.equal((await fetch(`${base}${basePath}/${INV}`, { headers })).status, 200);
      assert.deepEqual(service.calls[2], ['getInvestigation', USER.id, WS, INV]);

      const patched = await fetch(`${base}${basePath}/${INV}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ name: 'New' }),
      });
      assert.equal(patched.status, 200);
      assert.deepEqual(service.calls[3], ['updateInvestigation', USER.id, WS, INV, { name: 'New' }]);

      const configured = await fetch(`${base}${basePath}/${INV}/configuration`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ incidentType: 'incident' }),
      });
      assert.equal(configured.status, 200);
      assert.deepEqual(
        service.calls[4],
        ['configureInvestigation', USER.id, WS, INV, { incidentType: 'incident' }],
      );

      const activated = await fetch(`${base}${basePath}/${INV}/activate`, { method: 'POST', headers });
      assert.equal(activated.status, 200);
      assert.deepEqual(service.calls[5], ['activateInvestigation', USER.id, WS, INV]);

      const archived = await fetch(`${base}${basePath}/${INV}/archive`, { method: 'POST', headers });
      assert.equal(archived.status, 200);
      assert.deepEqual(service.calls[6], ['archiveInvestigation', USER.id, WS, INV]);
    },
  );

  const replay = fakeService({
    async createInvestigation() {
      return { status: 'replay', investigation: INVESTIGATION };
    },
  });
  await withServer(
    createApp(CONFIG, { authService: fakeAuth(), investigationService: replay }),
    async (base) => {
      const res = await fetch(`${base}/api/workspaces/${WS}/aegis/investigations`, {
        method: 'POST',
        headers,
        body: JSON.stringify({}),
      });
      assert.equal(res.status, 200);
    },
  );
});

test('InvestigationError maps to stable codes and unexpected errors hide details', async () => {
  const errors = [
    [new InvestigationError('invalid_incident_type', 400), 400, 'invalid_incident_type'],
    [new InvestigationError('forbidden', 403), 403, 'forbidden'],
    [new InvestigationError('investigation_not_found', 404), 404, 'investigation_not_found'],
    [new InvestigationError('investigation_not_active', 409), 409, 'investigation_not_active'],
    [new InvestigationError('investigation_already_archived', 409), 409, 'investigation_already_archived'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async configureInvestigation() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(
      createApp(CONFIG, { authService: fakeAuth(), investigationService: service }),
      async (base) => {
        for (const [, status, code] of errors) {
          const res = await fetch(`${base}/api/workspaces/${WS}/aegis/investigations/${INV}/configuration`, {
            method: 'PUT',
            headers: { authorization: 'Bearer good-token', 'content-type': 'application/json' },
            body: '{}',
          });
          assert.equal(res.status, status);
          const text = await res.text();
          assert.deepEqual(JSON.parse(text), { error: code });
          assert.equal(text.includes('secret-value'), false);
        }
      },
    );
  } finally {
    console.error = original;
  }
});
