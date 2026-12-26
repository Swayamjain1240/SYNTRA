import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ProjectError } from '../src/genesis/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const PRJ = '33333333-3333-4333-8333-333333333333';
const REQ = '44444444-4444-4444-8444-444444444444';
const REQUIREMENT = { id: REQ, projectId: PRJ, version: 1, status: 'DRAFT' };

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
    async listRequirements(...args) {
      calls.push(['listRequirements', ...args]);
      return [REQUIREMENT];
    },
    async analyzeRequirements(...args) {
      calls.push(['analyzeRequirements', ...args]);
      return REQUIREMENT;
    },
    async getApprovedRequirement(...args) {
      calls.push(['getApprovedRequirement', ...args]);
      return null;
    },
    async getRequirement(...args) {
      calls.push(['getRequirement', ...args]);
      return REQUIREMENT;
    },
    async updateRequirement(...args) {
      calls.push(['updateRequirement', ...args]);
      return { ...REQUIREMENT, summary: 'Updated.' };
    },
    async submitRequirement(...args) {
      calls.push(['submitRequirement', ...args]);
      return { ...REQUIREMENT, status: 'IN_REVIEW' };
    },
    async reviseRequirement(...args) {
      calls.push(['reviseRequirement', ...args]);
      return { ...REQUIREMENT, version: 2 };
    },
    async reviewRequirement(...args) {
      calls.push(['reviewRequirement', ...args]);
      return { ...REQUIREMENT, status: 'APPROVED' };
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

test('requirement routes are absent without a service and need auth', async () => {
  const path = `/api/workspaces/${WS}/genesis/projects/${PRJ}/requirements`;
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    assert.equal((await fetch(base + path)).status, 404);
  });
  const service = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    for (const [method, suffix] of [
      ['GET', ''],
      ['POST', '/analyze'],
      ['GET', '/approved'],
      ['GET', `/${REQ}`],
      ['PATCH', `/${REQ}`],
      ['POST', `/${REQ}/submit`],
      ['POST', `/${REQ}/revise`],
      ['POST', `/${REQ}/review`],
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

test('requirement routes forward parameters and map success status codes', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  const basePath = `/api/workspaces/${WS}/genesis/projects/${PRJ}/requirements`;
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service }), async (base) => {
    const list = await fetch(`${base + basePath}?status=APPROVED`, { headers });
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), { requirements: [REQUIREMENT] });
    assert.deepEqual(service.calls[0], ['listRequirements', USER.id, WS, PRJ, { status: 'APPROVED' }]);

    const analyzed = await fetch(`${base + basePath}/analyze`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ productBrief: null }),
    });
    assert.equal(analyzed.status, 201);
    assert.deepEqual(await analyzed.json(), { requirement: REQUIREMENT });
    assert.deepEqual(service.calls.at(-1), ['analyzeRequirements', USER.id, WS, PRJ, { productBrief: null }]);

    const approved = await fetch(`${base + basePath}/approved`, { headers });
    assert.equal(approved.status, 200);
    assert.deepEqual(await approved.json(), { requirement: null });
    assert.deepEqual(service.calls.at(-1), ['getApprovedRequirement', USER.id, WS, PRJ]);

    const detail = await fetch(`${base + basePath}/${REQ}`, { headers });
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), { requirement: REQUIREMENT });
    assert.deepEqual(service.calls.at(-1), ['getRequirement', USER.id, WS, PRJ, REQ]);

    const patched = await fetch(`${base + basePath}/${REQ}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ summary: 'Updated.' }),
    });
    assert.equal(patched.status, 200);
    assert.deepEqual(service.calls.at(-1), ['updateRequirement', USER.id, WS, PRJ, REQ, { summary: 'Updated.' }]);

    const submitted = await fetch(`${base + basePath}/${REQ}/submit`, { method: 'POST', headers, body: '{}' });
    assert.equal(submitted.status, 200);
    assert.deepEqual(service.calls.at(-1), ['submitRequirement', USER.id, WS, PRJ, REQ, {}]);

    const revised = await fetch(`${base + basePath}/${REQ}/revise`, { method: 'POST', headers, body: '{}' });
    assert.equal(revised.status, 201);
    assert.deepEqual(service.calls.at(-1), ['reviseRequirement', USER.id, WS, PRJ, REQ, {}]);

    const reviewed = await fetch(`${base + basePath}/${REQ}/review`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'approved', note: 'Looks good.' }),
    });
    assert.equal(reviewed.status, 200);
    assert.deepEqual(service.calls.at(-1), [
      'reviewRequirement',
      USER.id,
      WS,
      PRJ,
      REQ,
      { decision: 'approved', note: 'Looks good.' },
    ]);
  });

  // POST without a JSON body still reaches the service with an empty object.
  const service2 = fakeService();
  await withServer(createApp(CONFIG, { authService: fakeAuth(), projectService: service2 }), async (base) => {
    const res = await fetch(`${base + basePath}/analyze`, {
      method: 'POST',
      headers: { authorization: 'Bearer good-token' },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(service2.calls.at(-1), ['analyzeRequirements', USER.id, WS, PRJ, {}]);
  });
});

test('requirement routes map project errors to safe codes and statuses', async () => {
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  const basePath = `/api/workspaces/${WS}/genesis/projects/${PRJ}/requirements/${REQ}/review`;
  for (const [code, status] of [
    ['invalid_review_decision', 400],
    ['forbidden', 403],
    ['requirement_not_found', 404],
    ['project_not_found', 404],
    ['requirement_not_reviewable', 409],
    ['project_archived', 409],
  ]) {
    const service = fakeService({
      async reviewRequirement() {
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
