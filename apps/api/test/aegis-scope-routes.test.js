import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { InvestigationError } from '../src/aegis/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS = '22222222-2222-4222-8222-222222222222';
const INV = '33333333-3333-4333-8333-333333333333';
const EVIDENCE = '44444444-4444-4444-8444-444444444444';
const INVESTIGATION = {
  id: INV,
  workspaceId: WS,
  name: 'Suspicious login',
  objective: 'Investigate repeated failed logins.',
  incidentType: 'incident',
  status: 'ACTIVE',
  scope: null,
  authorization: null,
  workflows: [],
  evidence: [],
};
const EVIDENCE_ROW = {
  id: EVIDENCE,
  workspaceId: WS,
  investigationId: INV,
  filename: 'auth.log',
  kind: 'log',
  source: 'auth-logs',
  collectedAt: '2026-12-01T10:00:00.000Z',
  ingestedAt: '2026-01-01T00:00:00.000Z',
  sha256: 'a'.repeat(64),
  sizeBytes: 10,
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
    async setScope(...args) { calls.push(['setScope', ...args]); return INVESTIGATION; },
    async grantAuthorization(...args) { calls.push(['grantAuthorization', ...args]); return INVESTIGATION; },
    async revokeAuthorization(...args) { calls.push(['revokeAuthorization', ...args]); return INVESTIGATION; },
    async listEvidence(...args) { calls.push(['listEvidence', ...args]); return [EVIDENCE_ROW]; },
    async ingestEvidence(...args) { calls.push(['ingestEvidence', ...args]); return { status: 'created', evidence: EVIDENCE_ROW }; },
    async getEvidence(...args) { calls.push(['getEvidence', ...args]); return EVIDENCE_ROW; },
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

test('AEGIS scope and evidence routes are absent without a service and need auth', async () => {
  const service = fakeService();
  await withServer(
    createApp(CONFIG, { authService: fakeAuth(), investigationService: service }),
    async (base) => {
      const basePath = `/api/workspaces/${WS}/aegis/investigations/${INV}`;
      assert.equal((await fetch(`${base}${basePath}/evidence`)).status, 401);
      assert.equal((await fetch(`${base}${basePath}/scope`, { method: 'PUT' })).status, 401);
      assert.equal(service.calls.length, 0);
    },
  );
});

test('AEGIS scope, authorization and evidence routes forward parameters', async () => {
  const service = fakeService();
  const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };
  await withServer(
    createApp(CONFIG, { authService: fakeAuth(), investigationService: service }),
    async (base) => {
      const basePath = `/api/workspaces/${WS}/aegis/investigations/${INV}`;
      const scope = await fetch(`${base}${basePath}/scope`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ assets: ['auth-logs'] }),
      });
      assert.equal(scope.status, 200);
      assert.deepEqual(service.calls[0], ['setScope', USER.id, WS, INV, { assets: ['auth-logs'] }]);

      const grant = await fetch(`${base}${basePath}/authorization`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ confirmed: true, authority: 'Security Manager' }),
      });
      assert.equal(grant.status, 200);
      assert.deepEqual(
        service.calls[1],
        ['grantAuthorization', USER.id, WS, INV, { confirmed: true, authority: 'Security Manager' }],
      );

      const revoke = await fetch(`${base}${basePath}/authorization`, { method: 'DELETE', headers });
      assert.equal(revoke.status, 200);
      assert.deepEqual(service.calls[2], ['revokeAuthorization', USER.id, WS, INV]);

      const listed = await fetch(`${base}${basePath}/evidence`, { headers });
      assert.equal(listed.status, 200);
      assert.equal((await listed.json()).evidence[0].id, EVIDENCE);
      assert.deepEqual(service.calls[3], ['listEvidence', USER.id, WS, INV]);

      const ingest = await fetch(`${base}${basePath}/evidence`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ filename: 'auth.log' }),
      });
      assert.equal(ingest.status, 201);
      assert.deepEqual(service.calls[4], ['ingestEvidence', USER.id, WS, INV, { filename: 'auth.log' }]);

      const got = await fetch(`${base}${basePath}/evidence/${EVIDENCE}`, { headers });
      assert.equal(got.status, 200);
      assert.equal((await got.json()).evidence.id, EVIDENCE);
      assert.deepEqual(service.calls[5], ['getEvidence', USER.id, WS, INV, EVIDENCE]);
    },
  );
});

test('AEGIS scope errors map to stable codes and hide details', async () => {
  const errors = [
    [new InvestigationError('invalid_assets', 400), 400, 'invalid_assets'],
    [new InvestigationError('scope_locked', 409), 409, 'scope_locked'],
    [new InvestigationError('authorization_required', 409), 409, 'authorization_required'],
    [new InvestigationError('evidence_duplicate', 409), 409, 'evidence_duplicate'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeService({
    async ingestEvidence() {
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
          const res = await fetch(`${base}/api/workspaces/${WS}/aegis/investigations/${INV}/evidence`, {
            method: 'POST',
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
