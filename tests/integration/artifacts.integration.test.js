// Integration test for CORE-12 workspace artifact service (FR-14).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:artifacts
// Uses a scratch database (syntra_artifacts_test), created and dropped by this test.
// The local syntra database is not changed. No external model, network or object storage call is used.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, readConfig, getSecret } from '@syntra/shared-config';
import { createPool, resolveDatabaseUrl, runMigrations } from '@syntra/database';
import { createApp } from '../../apps/api/src/app.js';
import { createAuthService } from '../../apps/api/src/auth/service.js';
import { createStore } from '../../apps/api/src/auth/store.js';
import { createTokenService } from '../../apps/api/src/auth/tokens.js';
import { createWorkspaceService, createWorkspaceStore } from '../../apps/api/src/workspaces/index.js';
import { createAgentService, createAgentStore } from '../../apps/api/src/agents/index.js';
import {
  createArtifactService,
  createArtifactStore,
} from '../../apps/api/src/artifacts/index.js';

const SCRATCH_DB = 'syntra_artifacts_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);
const MISSING_ID = '99999999-9999-4999-8999-999999999999';
const CONTENT = Buffer.from('SYNTRA artifact secret-marker body');
const CONTENT_B64 = CONTENT.toString('base64');
const CONTENT_SHA = createHash('sha256').update(CONTENT).digest('hex');

let adminPool;
let pool;
let server;
let baseUrl;

before(async () => {
  loadEnv();
  const localUrl = new URL(resolveDatabaseUrl(process.env, { target: 'local' }));
  const adminUrl = new URL(localUrl);
  adminUrl.pathname = '/postgres';
  adminPool = createPool({ env: { DATABASE_URL_LOCAL: adminUrl.toString() } });
  await adminPool.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
  await adminPool.query(`CREATE DATABASE ${SCRATCH_DB}`);

  const testUrl = new URL(localUrl);
  testUrl.pathname = `/${SCRATCH_DB}`;
  pool = createPool({ env: { DATABASE_URL_LOCAL: testUrl.toString() } });
  await runMigrations(pool, { dir: MIGRATIONS_DIR });

  const config = readConfig(process.env);
  const tokens = createTokenService({
    accessSecret: getSecret(process.env, 'JWT_ACCESS_SECRET'),
    refreshSecret: getSecret(process.env, 'JWT_REFRESH_SECRET'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshTtl: process.env.JWT_REFRESH_TTL || '7d',
  });
  const authService = createAuthService({ store: createStore(pool), tokens });
  const workspaceService = createWorkspaceService({ store: createWorkspaceStore(pool) });
  const agentService = createAgentService({ store: createAgentStore(pool) });
  const artifactService = createArtifactService({ store: createArtifactStore(pool) });
  const app = createApp(config, { authService, workspaceService, agentService, artifactService });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
  if (adminPool) {
    await adminPool.query(`DROP DATABASE IF EXISTS ${SCRATCH_DB} WITH (FORCE)`);
    await adminPool.end();
  }
});

async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  return fetch(baseUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function register(email, displayName) {
  const res = await api('POST', '/api/auth/register', {
    body: { email, password: PASSWORD, displayName },
  });
  assert.equal(res.status, 201, `register ${email}`);
  const body = await res.json();
  return { id: body.user.id, email: body.user.email, token: body.accessToken };
}

function artifactBody(overrides = {}) {
  return {
    division: 'genesis',
    kind: 'report',
    title: 'Build report',
    filename: 'build-report.txt',
    mediaType: 'text/plain',
    description: 'Generated project report.',
    contentBase64: CONTENT_B64,
    ...overrides,
  };
}

test('artifact service stores, lists, inspects and downloads bounded immutable artifacts', async () => {
  const owner = await register('c12-owner@example.test', 'Owner User');
  const developer = await register('c12-developer@example.test', 'Developer User');
  const analyst = await register('c12-analyst@example.test', 'Analyst User');
  const viewer = await register('c12-viewer@example.test', 'Viewer User');
  const outsider = await register('c12-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', {
    token: owner.token,
    body: { name: 'Artifact Lab' },
  });
  assert.equal(wsRes.status, 201);
  const ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    [developer.email, 'developer'],
    [analyst.email, 'security_analyst'],
    [viewer.email, 'viewer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ws.id}/members`, {
      token: owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }
  const artifactsPath = `/api/workspaces/${ws.id}/artifacts`;

  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  assert.ok(names.includes('artifacts'), 'missing table artifacts');
  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');

  const noAuth = await api('GET', artifactsPath);
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  // Viewer is read-only.
  const viewerCreate = await api('POST', artifactsPath, {
    token: viewer.token,
    body: artifactBody(),
  });
  assert.equal(viewerCreate.status, 403);
  assert.deepEqual(await viewerCreate.json(), { error: 'forbidden' });

  // Developer creates a GENESIS artifact and cannot create in AEGIS.
  const created = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ sha256: CONTENT_SHA, correlationId: 'corr-artifacts-1' }),
  });
  assert.equal(created.status, 201);
  const genesisArtifact = (await created.json()).artifact;
  assert.equal(genesisArtifact.division, 'genesis');
  assert.equal(genesisArtifact.kind, 'report');
  assert.equal(genesisArtifact.sizeBytes, CONTENT.length);
  assert.equal(genesisArtifact.sha256, CONTENT_SHA);
  assert.equal(genesisArtifact.correlationId, 'corr-artifacts-1');
  assert.equal(genesisArtifact.createdByUserId, developer.id);
  assert.equal('content' in genesisArtifact, false);
  assert.equal(JSON.stringify(genesisArtifact).includes(CONTENT.toString()), false);

  const devAegis = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ division: 'aegis', title: 'AEGIS report', filename: 'aegis-report.txt' }),
  });
  assert.equal(devAegis.status, 403);
  assert.deepEqual(await devAegis.json(), { error: 'forbidden' });

  // Analyst creates an AEGIS artifact.
  const analystCreate = await api('POST', artifactsPath, {
    token: analyst.token,
    body: artifactBody({
      division: 'aegis',
      kind: 'evidence_ref',
      title: 'Evidence reference',
      filename: 'evidence-ref.txt',
      description: 'Reference note only.',
    }),
  });
  assert.equal(analystCreate.status, 201);
  const aegisArtifact = (await analystCreate.json()).artifact;
  assert.equal(aegisArtifact.division, 'aegis');
  assert.equal(aegisArtifact.kind, 'evidence_ref');

  // Validation failures.
  const hashMismatch = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ sha256: 'a'.repeat(64) }),
  });
  assert.equal(hashMismatch.status, 400);
  assert.deepEqual(await hashMismatch.json(), { error: 'artifact_hash_mismatch' });

  const badBase64 = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ contentBase64: 'not base64' }),
  });
  assert.equal(badBase64.status, 400);
  assert.deepEqual(await badBase64.json(), { error: 'invalid_content' });

  const tooLarge = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ contentBase64: Buffer.alloc(12289, 97).toString('base64') }),
  });
  assert.equal(tooLarge.status, 413);
  assert.deepEqual(await tooLarge.json(), { error: 'content_too_large' });

  // Listing follows division visibility and filters.
  const devList = await api('GET', artifactsPath, { token: developer.token });
  assert.equal(devList.status, 200);
  const devArtifacts = (await devList.json()).artifacts;
  assert.equal(devArtifacts.length, 1);
  assert.equal(devArtifacts[0].id, genesisArtifact.id);
  assert.equal('content' in devArtifacts[0], false);

  const devListAegis = await api('GET', `${artifactsPath}?division=aegis`, { token: developer.token });
  assert.equal(devListAegis.status, 403);
  assert.deepEqual(await devListAegis.json(), { error: 'forbidden' });

  const viewerList = await api('GET', `${artifactsPath}?kind=report`, { token: viewer.token });
  assert.equal(viewerList.status, 200);
  const viewerArtifacts = (await viewerList.json()).artifacts;
  assert.equal(viewerArtifacts.length, 1);
  assert.equal(viewerArtifacts[0].id, genesisArtifact.id);

  const ownerList = await api('GET', `${artifactsPath}?limit=10`, { token: owner.token });
  assert.equal(ownerList.status, 200);
  assert.equal((await ownerList.json()).artifacts.length, 2);

  const badLimit = await api('GET', `${artifactsPath}?limit=0`, { token: owner.token });
  assert.equal(badLimit.status, 400);
  assert.deepEqual(await badLimit.json(), { error: 'invalid_limit' });

  // Inspect and download with division and membership checks.
  const meta = await api('GET', `${artifactsPath}/${genesisArtifact.id}`, { token: viewer.token });
  assert.equal(meta.status, 200);
  assert.equal((await meta.json()).artifact.title, 'Build report');

  const devAegisGet = await api('GET', `${artifactsPath}/${aegisArtifact.id}`, { token: developer.token });
  assert.equal(devAegisGet.status, 403);
  const devAegisDownload = await api('GET', `${artifactsPath}/${aegisArtifact.id}/download`, {
    token: developer.token,
  });
  assert.equal(devAegisDownload.status, 403);

  const download = await api('GET', `${artifactsPath}/${genesisArtifact.id}/download`, {
    token: viewer.token,
  });
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'text/plain');
  assert.equal(download.headers.get('content-disposition'), 'attachment; filename="build-report.txt"');
  const bytes = Buffer.from(await download.arrayBuffer());
  assert.deepEqual(bytes, CONTENT);

  const missing = await api('GET', `${artifactsPath}/${MISSING_ID}`, { token: viewer.token });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'artifact_not_found' });

  const outsiderList = await api('GET', artifactsPath, { token: outsider.token });
  assert.equal(outsiderList.status, 404);
  assert.deepEqual(await outsiderList.json(), { error: 'workspace_not_found' });
  const outsiderDownload = await api('GET', `${artifactsPath}/${genesisArtifact.id}/download`, {
    token: outsider.token,
  });
  assert.equal(outsiderDownload.status, 404);

  // Provenance links: valid workflow and agent links are stored; wrong links fail.
  const agentRes = await api('POST', `/api/workspaces/${ws.id}/agents`, {
    token: owner.token,
    body: {
      name: 'Artifact Agent',
      slug: 'artifact-agent',
      division: 'genesis',
      role: 'Engineer',
      description: 'Produces artifacts.',
      version: '1.0.0',
      capabilities: ['artifact.write'],
      modelPolicy: { taskClass: 'docs', allowedProviders: [] },
      toolPermissions: { allow: ['artifacts.read'], deny: [] },
    },
  });
  assert.equal(agentRes.status, 201);
  const agentId = (await agentRes.json()).agent.id;
  const wf = await pool.query(
    `INSERT INTO workflows (workspace_id, division, title, objective, status, correlation_id)
     VALUES ($1, 'genesis', 'Artifact workflow', 'Store an artifact', 'RUNNING', 'corr-wf-artifacts')
     RETURNING id`,
    [ws.id],
  );
  const workflowId = wf.rows[0].id;

  const linked = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({
      title: 'Linked report',
      filename: 'linked-report.txt',
      workflowId,
      agentId,
    }),
  });
  assert.equal(linked.status, 201);
  const linkedArtifact = (await linked.json()).artifact;
  assert.equal(linkedArtifact.workflowId, workflowId);
  assert.equal(linkedArtifact.agentId, agentId);

  const badWorkflow = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ workflowId: MISSING_ID }),
  });
  assert.equal(badWorkflow.status, 400);
  assert.deepEqual(await badWorkflow.json(), { error: 'invalid_workflow' });

  const badAgent = await api('POST', artifactsPath, {
    token: developer.token,
    body: artifactBody({ agentId: MISSING_ID }),
  });
  assert.equal(badAgent.status, 400);
  assert.deepEqual(await badAgent.json(), { error: 'invalid_agent' });

  // Audit rows exist for create and download; content is absent from audit metadata.
  const auditRows = await pool.query(
    `SELECT action, outcome, division, metadata
     FROM audit_events
     WHERE workspace_id = $1 AND action IN ('artifact.create', 'artifact.download', 'artifact.access')
     ORDER BY created_at`,
    [ws.id],
  );
  const actions = auditRows.rows.map((row) => `${row.action}:${row.outcome}`);
  assert.ok(actions.includes('artifact.create:ok'));
  assert.ok(actions.includes('artifact.create:denied'));
  assert.ok(actions.includes('artifact.download:ok'));
  assert.ok(actions.includes('artifact.access:denied'));
  const auditText = JSON.stringify(auditRows.rows);
  assert.equal(auditText.includes('secret-marker'), false);
  assert.equal(auditText.includes('SYNTRA artifact'), false);

  // Artifact rows are immutable.
  await assert.rejects(
    () => pool.query('UPDATE artifacts SET title = $3 WHERE workspace_id = $1 AND id = $2', [
      ws.id,
      genesisArtifact.id,
      'Changed title',
    ]),
    /immutable/,
  );
});
