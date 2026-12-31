import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { AuthError } from '../src/auth/service.js';
import { ArtifactError } from '../src/artifacts/service.js';

const CONFIG = { app: { name: 'SYNTRA', env: 'local' } };
const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'user@example.test' };
const WS_ID = '22222222-2222-4222-8222-222222222222';
const ARTIFACT_ID = '33333333-3333-4333-8333-333333333333';
const ARTIFACT = {
  id: ARTIFACT_ID,
  workspaceId: WS_ID,
  division: 'genesis',
  kind: 'report',
  title: 'Build report',
  filename: 'build-report.txt',
  mediaType: 'text/plain',
  description: 'Generated report.',
  sizeBytes: 19,
  sha256: 'a'.repeat(64),
  workflowId: null,
  taskId: null,
  agentId: null,
  runId: null,
  createdByUserId: USER.id,
  correlationId: 'corr-1',
  createdAt: '2026-12-31T00:00:00.000Z',
};
const CONTENT = Buffer.from('SYNTRA artifact body');

function fakeAuth(overrides = {}) {
  return {
    async authenticate(token) {
      if (token !== 'good-token') throw new AuthError('unauthorized', 401);
      return USER;
    },
    ...overrides,
  };
}

function fakeArtifactService(overrides = {}) {
  const calls = [];
  const base = {
    calls,
    async listArtifacts(actorId, workspaceId, filters) {
      calls.push(['listArtifacts', actorId, workspaceId, filters]);
      return [ARTIFACT];
    },
    async createArtifact(actorId, workspaceId, input) {
      calls.push(['createArtifact', actorId, workspaceId, input]);
      return ARTIFACT;
    },
    async getArtifact(actorId, workspaceId, artifactId) {
      calls.push(['getArtifact', actorId, workspaceId, artifactId]);
      return ARTIFACT;
    },
    async downloadArtifact(actorId, workspaceId, artifactId) {
      calls.push(['downloadArtifact', actorId, workspaceId, artifactId]);
      return { artifact: ARTIFACT, content: CONTENT };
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

const basePath = `/api/workspaces/${WS_ID}/artifacts`;

test('artifact routes need a bearer token and are absent without a service', async () => {
  await withServer(createApp(CONFIG, { authService: fakeAuth() }), async (base) => {
    const res = await fetch(`${base}${basePath}`);
    assert.equal(res.status, 404);
  });

  const service = fakeArtifactService();
  const app = createApp(CONFIG, { authService: fakeAuth(), artifactService: service });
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

test('artifact routes pass workspace, ids, filters, bodies and download bytes', async () => {
  const service = fakeArtifactService();
  const app = createApp(CONFIG, { authService: fakeAuth(), artifactService: service });
  await withServer(app, async (base) => {
    const headers = { authorization: 'Bearer good-token', 'content-type': 'application/json' };

    const listed = await fetch(`${base}${basePath}?division=genesis&kind=report&limit=10`, { headers });
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).artifacts[0].id, ARTIFACT_ID);
    assert.deepEqual(service.calls[0], [
      'listArtifacts',
      USER.id,
      WS_ID,
      { division: 'genesis', kind: 'report', limit: '10' },
    ]);

    const body = {
      division: 'genesis',
      kind: 'report',
      title: 'Build report',
      filename: 'build-report.txt',
      contentBase64: CONTENT.toString('base64'),
    };
    const created = await fetch(`${base}${basePath}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).artifact.id, ARTIFACT_ID);
    assert.deepEqual(service.calls[1], ['createArtifact', USER.id, WS_ID, body]);

    const detail = await fetch(`${base}${basePath}/${ARTIFACT_ID}`, { headers });
    assert.equal(detail.status, 200);
    assert.equal((await detail.json()).artifact.id, ARTIFACT_ID);
    assert.deepEqual(service.calls[2], ['getArtifact', USER.id, WS_ID, ARTIFACT_ID]);

    const download = await fetch(`${base}${basePath}/${ARTIFACT_ID}/download`, { headers });
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'text/plain');
    assert.equal(download.headers.get('content-disposition'), 'attachment; filename="build-report.txt"');
    assert.equal(await download.text(), CONTENT.toString());
    assert.deepEqual(service.calls[3], ['downloadArtifact', USER.id, WS_ID, ARTIFACT_ID]);
  });
});

test('artifact errors map to stable codes and hide internal details', async () => {
  const errors = [
    [new ArtifactError('invalid_kind', 400), 400, 'invalid_kind'],
    [new ArtifactError('content_too_large', 413), 413, 'content_too_large'],
    [new ArtifactError('forbidden', 403), 403, 'forbidden'],
    [new ArtifactError('artifact_not_found', 404), 404, 'artifact_not_found'],
    [new Error('connect postgresql://user:secret-value@localhost/db'), 500, 'internal_error'],
  ];
  let index = 0;
  const service = fakeArtifactService({
    async createArtifact() {
      throw errors[index++][0];
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    await withServer(
      createApp(CONFIG, { authService: fakeAuth(), artifactService: service }),
      async (base) => {
        for (const [, status, code] of errors) {
          const res = await fetch(`${base}${basePath}`, {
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
