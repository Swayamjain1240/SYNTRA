// Integration test for Phase 1 local MVP flows: account recovery/verification,
// preferences, invitations, management API access and artifact upload/delete.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:phase1
// Uses a scratch database (syntra_phase1_test), created and dropped by this test.

import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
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
import { createArtifactService, createArtifactStore } from '../../apps/api/src/artifacts/index.js';
import { createMemoryService, createMemoryStore } from '../../apps/api/src/memory/index.js';
import { createWorkflowService, createWorkflowStore } from '../../apps/api/src/workflows/index.js';

const SCRATCH_DB = 'syntra_phase1_test';
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'correct-horse-battery-new';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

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
  const app = createApp(config, {
    authService,
    workspaceService,
    agentService: createAgentService({ store: createAgentStore(pool) }),
    artifactService: createArtifactService({ store: createArtifactStore(pool) }),
    memoryService: createMemoryService({ store: createMemoryStore(pool) }),
    workflowService: createWorkflowService({ store: createWorkflowStore(pool) }),
  });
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
  return { id: body.user.id, email, token: body.accessToken };
}

test('verification, recovery, preferences, invitations, management and artifact flows work locally', async () => {
  const owner = await register('phase1-owner@example.test', 'Owner');
  const newbie = await register('phase1-new@example.test', 'Newbie');
  const viewer = await register('phase1-viewer@example.test', 'Viewer');

  // Profile, preferences and email verification.
  const patched = await api('PATCH', '/api/auth/me', { token: owner.token, body: { displayName: 'Owner Two' } });
  assert.equal(patched.status, 200);
  assert.equal((await patched.json()).user.displayName, 'Owner Two');
  const prefs = await api('PATCH', '/api/auth/preferences', { token: owner.token, body: { compact: true } });
  assert.equal(prefs.status, 200);
  assert.equal((await prefs.json()).preferences.compact, true);
  assert.equal((await (await api('GET', '/api/auth/preferences', { token: owner.token })).json()).preferences.compact, true);
  const verifyReq = await api('POST', '/api/auth/verify-email/request', { token: owner.token, body: {} });
  assert.equal(verifyReq.status, 202);
  const verifyBody = await verifyReq.json();
  assert.equal(verifyBody.delivery, 'local');
  assert.match(verifyBody.token, /^[0-9a-f]{64}$/);
  assert.equal((await api('POST', '/api/auth/verify-email/confirm', { body: { token: verifyBody.token } })).status, 200);
  assert.equal((await (await api('GET', '/api/auth/me', { token: owner.token })).json()).user.emailVerified, true);
  const reused = await api('POST', '/api/auth/verify-email/confirm', { body: { token: verifyBody.token } });
  assert.equal(reused.status, 400);

  // Password recovery: old password stops working, new password works.
  const forgot = await api('POST', '/api/auth/password/forgot', { body: { email: newbie.email } });
  assert.equal(forgot.status, 202);
  const resetToken = (await forgot.json()).token;
  assert.match(resetToken, /^[0-9a-f]{64}$/);
  const unknown = await api('POST', '/api/auth/password/forgot', { body: { email: 'nobody@example.test' } });
  assert.equal(unknown.status, 202);
  assert.equal((await unknown.json()).token, undefined);
  assert.equal((await api('POST', '/api/auth/password/reset', {
    body: { token: resetToken, password: NEW_PASSWORD },
  })).status, 200);
  assert.equal((await api('POST', '/api/auth/login', {
    body: { email: newbie.email, password: PASSWORD },
  })).status, 401);
  const reLogin = await api('POST', '/api/auth/login', {
    body: { email: newbie.email, password: NEW_PASSWORD },
  });
  assert.equal(reLogin.status, 200);
  newbie.token = (await reLogin.json()).accessToken;

  // Workspace, invitation list/create/revoke/accept and duplicate protection.
  const wsRes = await api('POST', '/api/workspaces', { token: owner.token, body: { name: 'Phase One Lab' } });
  assert.equal(wsRes.status, 201);
  const ws = (await wsRes.json()).workspace;
  const base = `/api/workspaces/${ws.id}`;
  assert.equal((await api('POST', `${base}/members`, {
    token: owner.token,
    body: { email: viewer.email, role: 'viewer' },
  })).status, 201);
  const invited = await api('POST', `${base}/invitations`, {
    token: owner.token,
    body: { email: newbie.email, role: 'developer' },
  });
  assert.equal(invited.status, 201);
  const invitation = await invited.json();
  assert.match(invitation.localToken, /^[0-9a-f]{64}$/);
  const pending = await (await api('GET', `${base}/invitations`, { token: owner.token })).json();
  assert.equal(pending.invitations.length, 1);
  assert.equal((await api('GET', `${base}/invitations`, { token: newbie.token })).status, 404);
  const accepted = await api('POST', '/api/invitations/accept', {
    token: newbie.token,
    body: { token: invitation.localToken },
  });
  assert.equal(accepted.status, 200);
  const acceptedBody = await accepted.json();
  assert.equal(acceptedBody.alreadyMember, false);
  assert.equal(acceptedBody.workspace.id, ws.id);
  assert.equal((await api('POST', '/api/invitations/accept', {
    token: newbie.token,
    body: { token: invitation.localToken },
  })).status, 404);
  const members = await (await api('GET', `${base}/members`, { token: owner.token })).json();
  assert.equal(members.members.length, 3);

  const second = await api('POST', `${base}/invitations`, {
    token: owner.token,
    body: { email: 'phase1-revoke@example.test', role: 'viewer' },
  });
  const secondId = (await second.json()).invitation.id;
  assert.equal((await api('DELETE', `${base}/invitations/${secondId}`, { token: owner.token })).status, 204);

  // Management API surfaces work for the owner.
  const agentCreate = await api('POST', `${base}/agents`, {
    token: owner.token,
    body: {
      name: 'Phase One Agent', slug: 'phase-one-agent', division: 'genesis', role: 'Planner',
      version: '1.0.0', capabilities: ['planning'],
      modelPolicy: { taskClass: 'planning', allowedProviders: [], maxTokens: 4000 },
      toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec', 'filesystem.write', 'network.request'] },
    },
  });
  assert.equal(agentCreate.status, 201, await agentCreate.clone().text());
  const agent = (await agentCreate.json()).agent;
  assert.equal((await api('PATCH', `${base}/agents/${agent.id}/status`, {
    token: owner.token, body: { lifecycleState: 'active' },
  })).status, 200);
  assert.ok((await (await api('GET', `${base}/agents`, { token: owner.token })).json()).agents.length >= 1);
  const memoryCreate = await api('POST', `${base}/memory`, {
    token: owner.token,
    body: { division: 'genesis', key: 'phase.one.note', kind: 'note', content: 'Local memory note.' },
  });
  assert.equal(memoryCreate.status, 201, await memoryCreate.clone().text());
  assert.ok((await (await api('GET', `${base}/memory?division=genesis`, { token: owner.token })).json()).memory.length >= 1);
  const wfCreate = await api('POST', `${base}/workflows`, {
    token: owner.token,
    body: { title: 'Phase One Workflow', objective: 'Check the management surfaces.', division: 'genesis' },
  });
  assert.equal(wfCreate.status, 201);
  const workflow = (await wfCreate.json()).workflow;
  const planned = await api('POST', `${base}/workflows/${workflow.id}/plan`, {
    token: owner.token,
    body: {
      tasks: [{ key: 'plan', title: 'Plan', capability: 'planning', dependsOn: [] }],
    },
  });
  assert.equal(planned.status, 200, await planned.clone().text());

  // Artifact upload and audited manager delete.
  const upload = await api('POST', `${base}/artifacts`, {
    token: owner.token,
    body: {
      division: 'genesis', kind: 'document', title: 'Phase One Artifact', filename: 'phase1.txt',
      mediaType: 'text/plain', description: 'Small local artifact.', contentBase64: Buffer.from('phase one').toString('base64'),
    },
  });
  assert.equal(upload.status, 201, await upload.clone().text());
  const artifact = (await upload.json()).artifact;
  assert.equal((await api('DELETE', `${base}/artifacts/${artifact.id}`, { token: newbie.token })).status, 204);
  assert.equal((await api('DELETE', `${base}/artifacts/${artifact.id}`, { token: viewer.token })).status, 404);
  const upload2 = await api('POST', `${base}/artifacts`, {
    token: owner.token,
    body: {
      division: 'genesis', kind: 'document', title: 'Phase One Artifact Two', filename: 'phase1b.txt',
      mediaType: 'text/plain', description: 'Small local artifact.', contentBase64: Buffer.from('phase one b').toString('base64'),
    },
  });
  assert.equal(upload2.status, 201);
  const artifact2 = (await upload2.json()).artifact;
  assert.equal((await api('DELETE', `${base}/artifacts/${artifact2.id}`, { token: viewer.token })).status, 403);
  assert.equal((await api('DELETE', `${base}/artifacts/${artifact.id}`, { token: owner.token })).status, 404);
  assert.equal((await api('GET', `${base}/artifacts/${artifact.id}`, { token: owner.token })).status, 404);

  const auditActions = await pool.query(
    `SELECT action, outcome, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND action IN ('artifact.delete', 'auth.email_verified', 'auth.password_reset')`,
    [ws.id],
  );
  assert.ok(auditActions.rows.some((row) => row.action === 'artifact.delete' && row.outcome === 'ok'));
  assert.equal(auditActions.rows.some((row) => row.metadata.includes('phase one')), false);

  // Cross-workspace access is denied.
  const other = await register('phase1-other@example.test', 'Other');
  assert.equal((await api('GET', `${base}/members`, { token: other.token })).status, 404);
  assert.equal((await api('POST', '/api/invitations/accept', {
    token: other.token, body: { token: invitation.localToken },
  })).status, 404);
});
