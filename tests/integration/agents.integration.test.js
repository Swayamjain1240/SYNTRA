// Integration test for the agent registry and contracts (CORE-06).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:agents
// Uses a scratch database (syntra_agents_test), created and dropped by this test.
// The local syntra database is not changed.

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

const SCRATCH_DB = 'syntra_agents_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;
const ctx = {};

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
  const app = createApp(config, { authService, workspaceService, agentService });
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

function agentPayload(overrides = {}) {
  return {
    name: 'Genesis Project Manager',
    slug: 'genesis-project-manager',
    division: 'genesis',
    role: 'Project Manager',
    description: 'Plans work and dependencies.',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: ['project.planning', 'task.decomposition'],
    modelPolicy: { taskClass: 'planning', allowedProviders: [], maxTokens: 4000 },
    toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec'] },
    changelog: 'Initial version',
    ...overrides,
  };
}

function versionPayload(overrides = {}) {
  return {
    version: '1.1.0',
    contractVersion: '1.0',
    capabilities: ['project.planning', 'task.decomposition', 'artifact.review'],
    modelPolicy: { taskClass: 'planning', allowedProviders: ['none'], maxTokens: 8000 },
    toolPermissions: { allow: ['artifacts.read', 'artifacts.write'], deny: ['shell.exec'] },
    changelog: 'Add artifact review',
    ...overrides,
  };
}

test('register agents, validate payloads and enforce read/manage permissions', async () => {
  ctx.owner = await register('c06-owner@example.test', 'Owner User');
  ctx.member = await register('c06-member@example.test', 'Member User');
  ctx.outsider = await register('c06-outsider@example.test', 'Outsider User');

  const ws = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Agent Lab' },
  });
  assert.equal(ws.status, 201);
  ctx.ws1 = (await ws.json()).workspace;
  const added = await api('POST', `/api/workspaces/${ctx.ws1.id}/members`, {
    token: ctx.owner.token,
    body: { email: 'c06-member@example.test', role: 'developer' },
  });
  assert.equal(added.status, 201);

  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');
  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  for (const expected of ['agents', 'agent_versions']) {
    assert.ok(names.includes(expected), `missing table ${expected}`);
  }

  const noAuth = await api('GET', `/api/workspaces/${ctx.ws1.id}/agents`);
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  const outsiderList = await api('GET', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.outsider.token,
  });
  assert.equal(outsiderList.status, 404);
  assert.deepEqual(await outsiderList.json(), { error: 'workspace_not_found' });

  const outsiderCreate = await api('POST', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.outsider.token,
    body: agentPayload(),
  });
  assert.equal(outsiderCreate.status, 404);

  const empty = await api('GET', `/api/workspaces/${ctx.ws1.id}/agents`, { token: ctx.owner.token });
  assert.equal(empty.status, 200);
  assert.deepEqual((await empty.json()).agents, []);

  const created = await api('POST', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.owner.token,
    body: agentPayload(),
  });
  assert.equal(created.status, 201);
  const createdBody = await created.json();
  ctx.genesis = createdBody.agent;
  assert.equal(ctx.genesis.slug, 'genesis-project-manager');
  assert.equal(ctx.genesis.division, 'genesis');
  assert.equal(ctx.genesis.role, 'Project Manager');
  assert.equal(ctx.genesis.lifecycleState, 'draft');
  assert.equal(ctx.genesis.currentVersion.version, '1.0.0');
  assert.equal(ctx.genesis.currentVersion.contractVersion, '1.0');
  assert.deepEqual(ctx.genesis.currentVersion.capabilities, [
    'project.planning',
    'task.decomposition',
  ]);
  assert.equal(ctx.genesis.currentVersion.modelPolicy.maxTokens, 4000);
  assert.deepEqual(ctx.genesis.currentVersion.toolPermissions.deny, ['shell.exec']);
  assert.equal(ctx.genesis.versions.length, 1);
  ctx.genesisVersionId = ctx.genesis.versions[0].id;
  assert.equal(JSON.stringify(createdBody).includes('password'), false);

  const dbCounts = await pool.query(
    `SELECT (SELECT count(*)::int FROM agents) AS agents,
            (SELECT count(*)::int FROM agent_versions) AS versions`,
  );
  assert.deepEqual(dbCounts.rows[0], { agents: 1, versions: 1 });
  const dbVersion = await pool.query(
    'SELECT created_by_user_id FROM agent_versions WHERE id = $1',
    [ctx.genesisVersionId],
  );
  assert.equal(dbVersion.rows[0].created_by_user_id, ctx.owner.id);

  const duplicate = await api('POST', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.owner.token,
    body: agentPayload({ name: 'Another Name' }),
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { error: 'slug_taken' });

  const invalidCases = [
    [{ name: '' }, 'invalid_name'],
    [{ slug: 'Bad Slug' }, 'invalid_slug'],
    [{ division: 'core' }, 'invalid_division'],
    [{ role: '   ' }, 'invalid_role'],
    [{ description: 'x'.repeat(1001) }, 'invalid_description'],
    [{ version: '1.0' }, 'invalid_version'],
    [{ contractVersion: '2.0' }, 'unsupported_contract_version'],
    [{ capabilities: 'not-an-array' }, 'invalid_permission_profile'],
    [{ modelPolicy: { taskClass: 'planning' } }, 'invalid_permission_profile'],
    [{ toolPermissions: { allow: ['shell.exec'], deny: ['shell.exec'] } }, 'invalid_permission_profile'],
    [{ changelog: 'x'.repeat(1001) }, 'invalid_changelog'],
  ];
  for (const [patch, code] of invalidCases) {
    const res = await api('POST', `/api/workspaces/${ctx.ws1.id}/agents`, {
      token: ctx.owner.token,
      body: agentPayload({ slug: `bad-${code.replace(/_/g, '-')}`, ...patch }),
    });
    assert.equal(res.status, 400, `expected 400 for ${code}`);
    assert.deepEqual(await res.json(), { error: code });
  }

  const memberList = await api('GET', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.member.token,
  });
  assert.equal(memberList.status, 200);
  const listed = (await memberList.json()).agents;
  assert.equal(listed.length, 1);
  assert.equal(listed[0].currentVersion.version, '1.0.0');
  assert.equal('versions' in listed[0], false, 'list returns summaries without full history');

  const memberDetail = await api(
    'GET',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}`,
    { token: ctx.member.token },
  );
  assert.equal(memberDetail.status, 200);
  const detail = (await memberDetail.json()).agent;
  assert.equal(detail.versions.length, 1);
  assert.deepEqual(detail.versions[0].capabilities, ['project.planning', 'task.decomposition']);

  const memberCreate = await api('POST', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.member.token,
    body: agentPayload({ slug: 'member-agent' }),
  });
  assert.equal(memberCreate.status, 403);
  assert.deepEqual(await memberCreate.json(), { error: 'forbidden' });

  const memberVersion = await api(
    'POST',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/versions`,
    { token: ctx.member.token, body: versionPayload() },
  );
  assert.equal(memberVersion.status, 403);

  const memberStatus = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/status`,
    { token: ctx.member.token, body: { lifecycleState: 'active' } },
  );
  assert.equal(memberStatus.status, 403);
});

test('versions, lifecycle status and registry filters', async () => {
  const versioned = await api(
    'POST',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/versions`,
    { token: ctx.owner.token, body: versionPayload({ contractVersion: undefined }) },
  );
  assert.equal(versioned.status, 201);
  const versionedAgent = (await versioned.json()).agent;
  assert.equal(versionedAgent.versions.length, 2);
  assert.equal(versionedAgent.currentVersion.version, '1.1.0');
  assert.equal(versionedAgent.currentVersion.contractVersion, '1.0');
  assert.deepEqual(versionedAgent.currentVersion.capabilities, [
    'project.planning',
    'task.decomposition',
    'artifact.review',
  ]);

  const duplicateVersion = await api(
    'POST',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/versions`,
    { token: ctx.owner.token, body: versionPayload() },
  );
  assert.equal(duplicateVersion.status, 409);
  assert.deepEqual(await duplicateVersion.json(), { error: 'version_taken' });

  const invalidVersionCases = [
    [{ version: '1.x' }, 'invalid_version'],
    [{ changelog: 'x'.repeat(1001) }, 'invalid_changelog'],
    [{ capabilities: ['Bad Capability!'] }, 'invalid_permission_profile'],
  ];
  for (const [patch, code] of invalidVersionCases) {
    const res = await api(
      'POST',
      `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/versions`,
      { token: ctx.owner.token, body: versionPayload({ version: '2.0.0', ...patch }) },
    );
    assert.equal(res.status, 400, `expected 400 for ${code}`);
    assert.deepEqual(await res.json(), { error: code });
  }

  const missingAgentId = '99999999-9999-4999-8999-999999999999';
  const missingVersion = await api(
    'POST',
    `/api/workspaces/${ctx.ws1.id}/agents/${missingAgentId}/versions`,
    { token: ctx.owner.token, body: versionPayload({ version: '1.2.0' }) },
  );
  assert.equal(missingVersion.status, 404);
  assert.deepEqual(await missingVersion.json(), { error: 'agent_not_found' });

  const missingStatus = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws1.id}/agents/${missingAgentId}/status`,
    { token: ctx.owner.token, body: { lifecycleState: 'active' } },
  );
  assert.equal(missingStatus.status, 404);
  assert.deepEqual(await missingStatus.json(), { error: 'agent_not_found' });

  const badId = await api('GET', `/api/workspaces/${ctx.ws1.id}/agents/not-a-uuid`, {
    token: ctx.owner.token,
  });
  assert.equal(badId.status, 404);
  assert.deepEqual(await badId.json(), { error: 'agent_not_found' });

  const active = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/status`,
    { token: ctx.owner.token, body: { lifecycleState: 'active' } },
  );
  assert.equal(active.status, 200);
  assert.equal((await active.json()).agent.lifecycleState, 'active');
  const dbStatus = await pool.query('SELECT lifecycle_state FROM agents WHERE id = $1', [
    ctx.genesis.id,
  ]);
  assert.equal(dbStatus.rows[0].lifecycle_state, 'active');

  const badStatus = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws1.id}/agents/${ctx.genesis.id}/status`,
    { token: ctx.owner.token, body: { lifecycleState: 'running' } },
  );
  assert.equal(badStatus.status, 400);
  assert.deepEqual(await badStatus.json(), { error: 'invalid_lifecycle_state' });

  const aegisPayload = agentPayload({
    name: 'AEGIS Log Analysis',
    slug: 'aegis-log-analysis',
    division: 'aegis',
    role: 'Log Analysis Agent',
    description: 'Correlates authorized logs.',
    version: '0.1.0',
    capabilities: ['log.correlation'],
    modelPolicy: { taskClass: 'analysis', allowedProviders: [] },
    toolPermissions: { allow: ['logs.read'], deny: [] },
  });
  const aegis = await api('POST', `/api/workspaces/${ctx.ws1.id}/agents`, {
    token: ctx.owner.token,
    body: aegisPayload,
  });
  assert.equal(aegis.status, 201);
  ctx.aegis = (await aegis.json()).agent;
  assert.equal(ctx.aegis.division, 'aegis');
  assert.equal(ctx.aegis.lifecycleState, 'draft');

  const byDivision = async (division) => {
    const res = await api(
      'GET',
      `/api/workspaces/${ctx.ws1.id}/agents?division=${division}`,
      { token: ctx.member.token },
    );
    assert.equal(res.status, 200);
    return (await res.json()).agents.map((a) => a.slug);
  };
  assert.deepEqual(await byDivision('genesis'), ['genesis-project-manager']);
  assert.deepEqual(await byDivision('aegis'), ['aegis-log-analysis']);

  const activeList = await api(
    'GET',
    `/api/workspaces/${ctx.ws1.id}/agents?lifecycleState=active`,
    { token: ctx.member.token },
  );
  assert.deepEqual((await activeList.json()).agents.map((a) => a.slug), ['genesis-project-manager']);
  const draftList = await api(
    'GET',
    `/api/workspaces/${ctx.ws1.id}/agents?lifecycleState=draft`,
    { token: ctx.member.token },
  );
  assert.deepEqual((await draftList.json()).agents.map((a) => a.slug), ['aegis-log-analysis']);
  const combined = await api(
    'GET',
    `/api/workspaces/${ctx.ws1.id}/agents?division=genesis&lifecycleState=draft`,
    { token: ctx.member.token },
  );
  assert.deepEqual((await combined.json()).agents, []);

  for (const [query, code] of [
    ['division=core', 'invalid_division'],
    ['lifecycleState=running', 'invalid_lifecycle_state'],
  ]) {
    const res = await api('GET', `/api/workspaces/${ctx.ws1.id}/agents?${query}`, {
      token: ctx.member.token,
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: code });
  }
});

test('cross-workspace denial, database guards and audit trail', async () => {
  const ws2Res = await api('POST', '/api/workspaces', {
    token: ctx.outsider.token,
    body: { name: 'Other Lab' },
  });
  assert.equal(ws2Res.status, 201);
  ctx.ws2 = (await ws2Res.json()).workspace;
  const agent2Res = await api('POST', `/api/workspaces/${ctx.ws2.id}/agents`, {
    token: ctx.outsider.token,
    body: agentPayload({
      name: 'Beta Agent',
      slug: 'beta-agent',
      version: '1.0.0',
      capabilities: ['beta.work'],
    }),
  });
  assert.equal(agent2Res.status, 201);
  const agent2 = (await agent2Res.json()).agent;

  const checks = [
    ['GET', `/api/workspaces/${ctx.ws1.id}/agents/${agent2.id}`, undefined, ctx.owner.token, 404, 'agent_not_found'],
    ['POST', `/api/workspaces/${ctx.ws1.id}/agents/${agent2.id}/versions`, versionPayload({ version: '9.0.0' }), ctx.owner.token, 404, 'agent_not_found'],
    ['PATCH', `/api/workspaces/${ctx.ws1.id}/agents/${agent2.id}/status`, { lifecycleState: 'active' }, ctx.owner.token, 404, 'agent_not_found'],
    ['GET', `/api/workspaces/${ctx.ws2.id}/agents`, undefined, ctx.owner.token, 404, 'workspace_not_found'],
    ['POST', `/api/workspaces/${ctx.ws2.id}/agents`, agentPayload({ slug: 'intruder' }), ctx.owner.token, 404, 'workspace_not_found'],
    ['GET', `/api/workspaces/${ctx.ws2.id}/agents`, undefined, ctx.member.token, 404, 'workspace_not_found'],
  ];
  for (const [method, path, body, token, status, code] of checks) {
    const res = await api(method, path, { token, body });
    assert.equal(res.status, status, `${method} ${path}`);
    assert.deepEqual(await res.json(), { error: code });
  }

  const ws2Agent = await pool.query(
    'SELECT lifecycle_state FROM agents WHERE id = $1 AND workspace_id = $2',
    [agent2.id, ctx.ws2.id],
  );
  assert.equal(ws2Agent.rows[0].lifecycle_state, 'draft');
  const ws2Versions = await pool.query(
    'SELECT count(*)::int AS n FROM agent_versions WHERE agent_id = $1',
    [agent2.id],
  );
  assert.equal(ws2Versions.rows[0].n, 1);

  await assert.rejects(
    () =>
      pool.query("UPDATE agent_versions SET changelog = 'tamper' WHERE id = $1", [
        ctx.genesisVersionId,
      ]),
    /immutable/,
    'agent_versions must reject updates',
  );
  await assert.rejects(
    () =>
      pool.query(
        "INSERT INTO agent_versions (workspace_id, agent_id, version) VALUES ($1, $2, '9.9.9')",
        [ctx.ws2.id, ctx.genesis.id],
      ),
    (err) => err.code === '23503',
    'version rows must stay in the agent workspace',
  );

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata
     FROM audit_events WHERE action LIKE 'agent.%' ORDER BY id`,
  );
  const pairs = new Set(audits.rows.map((r) => `${r.action}:${r.outcome}`));
  for (const expected of [
    'agent.register:ok',
    'agent.register:denied',
    'agent.version_add:ok',
    'agent.version_add:denied',
    'agent.status_change:ok',
    'agent.status_change:denied',
    'agent.access:denied',
  ]) {
    assert.ok(pairs.has(expected), `missing audit event ${expected}`);
  }
  assert.ok(audits.rows.every((r) => r.division === 'core'));
  const reasons = new Set(audits.rows.map((r) => JSON.parse(r.metadata).reason).filter(Boolean));
  for (const reason of ['not_member', 'insufficient_role', 'agent_not_found', 'slug_taken']) {
    assert.ok(reasons.has(reason), `missing denied reason ${reason}`);
  }
  const allMeta = audits.rows.map((r) => r.metadata).join(' ');
  assert.equal(allMeta.includes('@example.test'), false, 'audit metadata must not contain emails');
  assert.equal(/password|argon2|bearer|eyJ|correct-horse/.test(allMeta), false);
});
