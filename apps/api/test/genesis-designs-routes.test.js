import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ProjectError } from '../src/genesis/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const PRJ = '33333333-3333-4333-8333-333333333333';
const DES = '44444444-4444-4444-8444-444444444444';
const DESIGN = { id: DES, projectId: PRJ, kind: 'architecture', version: 1, status: 'DRAFT' };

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
    async listDesigns(...args) {
      calls.push(['listDesigns', ...args]);
      return [DESIGN];
    },
    async createDesign(...args) {
      calls.push(['createDesign', ...args]);
      return DESIGN;
    },
    async getApprovedDesigns(...args) {
      calls.push(['getApprovedDesigns', ...args]);
      return [];
    },
    async getDesign(...args) {
      calls.push(['getDesign', ...args]);
      return DESIGN;
    },
    async submitDesign(...args) {
      calls.push(['submitDesign', ...args]);
      return { ...DESIGN, status: 'IN_REVIEW' };
    },
    async reviewDesign(...args) {
      calls.push(['reviewDesign', ...args]);
      return { ...DESIGN, status: 'APPROVED' };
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

test('design routes are absent without a service and need auth', async () => {
  const path = `/api/workspaces/${WS}/genesis/projects/${PRJ}/designs`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + path)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    for (const [method, suffix] of [
      ['GET', ''],
      ['POST', ''],
      ['GET', '/approved'],
      ['GET', `/${DES}`],
      ['POST', `/${DES}/submit`],
      ['POST', `/${DES}/review`],
    ]) {
      const res = await fetch(base + path + suffix, {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : '{}',
      });
      assert.equal(res.status, 401, `${method} ${suffix}`);
      assert.deepEqual(await res.json(), { error: 'unauthorized' });
    }
    assert.equal(service.calls.length, 0);
  });
});

test('design routes forward parameters and map success status codes', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  const basePath = `/api/workspaces/${WS}/genesis/projects/${PRJ}/designs`;
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    const list = await fetch(`${base + basePath}?kind=database&status=APPROVED`, { headers });
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), { designs: [DESIGN] });
    assert.deepEqual(service.calls[0], ['listDesigns', USER.id, WS, PRJ, { kind: 'database', status: 'APPROVED' }]);

    const created = await fetch(base + basePath, {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'architecture' }),
    });
    assert.equal(created.status, 201);
    assert.deepEqual(await created.json(), { design: DESIGN });
    assert.deepEqual(service.calls.at(-1), ['createDesign', USER.id, WS, PRJ, { kind: 'architecture' }]);

    const approved = await fetch(`${base + basePath}/approved?kind=architecture`, { headers });
    assert.equal(approved.status, 200);
    assert.deepEqual(await approved.json(), { designs: [] });
    assert.deepEqual(service.calls.at(-1), ['getApprovedDesigns', USER.id, WS, PRJ, { kind: 'architecture' }]);

    const detail = await fetch(`${base + basePath}/${DES}`, { headers });
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), { design: DESIGN });
    assert.deepEqual(service.calls.at(-1), ['getDesign', USER.id, WS, PRJ, DES]);

    const submitted = await fetch(`${base + basePath}/${DES}/submit`, { method: 'POST', headers, body: '{}' });
    assert.equal(submitted.status, 200);
    assert.deepEqual(service.calls.at(-1), ['submitDesign', USER.id, WS, PRJ, DES, {}]);

    const reviewed = await fetch(`${base + basePath}/${DES}/review`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'approved', note: 'Looks good.' }),
    });
    assert.equal(reviewed.status, 200);
    assert.deepEqual(service.calls.at(-1), [
      'reviewDesign',
      USER.id,
      WS,
      PRJ,
      DES,
      { decision: 'approved', note: 'Looks good.' },
    ]);
  });

  // POST without a JSON body still reaches the service with an empty object.
  const service2 = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service2 }), async (base) => {
    const res = await fetch(`${base + basePath}`, {
      method: 'POST',
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(service2.calls.at(-1), ['createDesign', USER.id, WS, PRJ, {}]);
  });
});

test('design routes map project errors to safe codes and statuses', async () => {
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  const basePath = `/api/workspaces/${WS}/genesis/projects/${PRJ}/designs/${DES}/review`;
  for (const [code, status] of [
    ['invalid_review_decision', 400],
    ['forbidden', 403],
    ['design_not_found', 404],
    ['project_not_found', 404],
    ['design_not_reviewable', 409],
    ['project_archived', 409],
    ['requirement_not_approved', 409],
  ]) {
    const service = fakeService({
      async reviewDesign() {
        throw new ProjectError(code, status);
      },
    });
    await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
      const res = await fetch(base + basePath, { method: 'POST', headers, body: '{"decision":"approved"}' });
      assert.equal(res.status, status, code);
      assert.deepEqual(await res.json(), { error: code });
    });
  }
});
