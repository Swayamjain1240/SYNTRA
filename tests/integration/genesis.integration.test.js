// Integration test for GEN-01 GENESIS foundation and project management.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:genesis
// Uses a scratch database (syntra_genesis_test), created and dropped by this test.
// The local syntra database is not changed. No runtime or worker is needed.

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
import { createWorkflowService, createWorkflowStore } from '../../apps/api/src/workflows/index.js';
import { createProjectService, createProjectStore } from '../../apps/api/src/genesis/index.js';

const SCRATCH_DB = 'syntra_genesis_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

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
  const workflowService = createWorkflowService({ store: createWorkflowStore(pool) });
  const projectService = createProjectService({ store: createProjectStore(pool) });
  const app = createApp(config, { authService, workspaceService, workflowService, projectService });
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

test('migration 0009, project roles, validation and lifecycle', async () => {
  ctx.owner = await register('gen-owner@example.test', 'Owner User');
  ctx.dev = await register('gen-dev@example.test', 'Developer User');
  ctx.sec = await register('gen-sec@example.test', 'Security User');
  ctx.viewer = await register('gen-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('gen-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Genesis Lab' } });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['gen-dev@example.test', 'developer'],
    ['gen-sec@example.test', 'security_analyst'],
    ['gen-viewer@example.test', 'viewer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ctx.ws.id}/members`, {
      token: ctx.owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }

  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');
  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  assert.ok(tables.rows.some((r) => r.table_name === 'genesis_projects'));
  const column = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'workflows' AND column_name = 'project_id'`,
  );
  assert.equal(column.rowCount, 1, 'workflows.project_id must exist');

  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects`;
  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('GET', base, { token: ctx.outsider.token })).status, 404);
  assert.equal((await api('GET', base, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('GET', base, { token: ctx.sec.token })).status, 403);
  assert.equal((await api('POST', base, {
    token: ctx.sec.token, body: { name: 'Blocked', objective: 'Scope.' },
  })).status, 403);

  const created = await api('POST', base, {
    token: ctx.dev.token,
    body: { name: ' Shop API ', objective: ' Build a local-first shop API. ', idempotencyKey: 'prj-key-1' },
  });
  assert.equal(created.status, 201);
  ctx.project = (await created.json()).project;
  assert.equal(ctx.project.name, 'Shop API');
  assert.equal(ctx.project.status, 'DRAFT');
  assert.deepEqual(ctx.project.stack, []);
  assert.deepEqual(ctx.project.constraints, []);
  assert.equal(ctx.project.configuredAt, null);
  assert.equal(ctx.project.correlationId.length, 36);
  const replay = await api('POST', base, {
    token: ctx.dev.token,
    body: { name: 'Other name', objective: 'Other objective.', idempotencyKey: 'prj-key-1' },
  });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).project.id, ctx.project.id);

  for (const [body, status, code] of [
    [{ name: '', objective: 'Build.' }, 400, 'invalid_name'],
    [{ name: 'A', objective: '' }, 400, 'invalid_objective'],
    [{ name: 'A', objective: 'Build.', idempotencyKey: 'bad key!' }, 400, 'invalid_idempotency_key'],
    [{ name: 'shop api', objective: 'Duplicate name.' }, 409, 'project_name_taken'],
  ]) {
    const res = await api('POST', base, { token: ctx.dev.token, body });
    assert.equal(res.status, status, JSON.stringify(body));
    assert.deepEqual(await res.json(), { error: code });
  }
  const viewerCreate = await api('POST', base, {
    token: ctx.viewer.token, body: { name: 'Viewer project', objective: 'Build.' },
  });
  assert.equal(viewerCreate.status, 403);
  assert.deepEqual(await viewerCreate.json(), { error: 'forbidden' });

  await pool.query(
    `INSERT INTO genesis_projects (workspace_id, name, objective, status, correlation_id)
     VALUES ($1, 'Direct', 'Direct row.', 'DRAFT', 'corr-direct')`,
    [ctx.ws.id],
  );
  const listed = await api('GET', base, { token: ctx.viewer.token });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).projects.length, 2);
  assert.equal((await api('GET', `${base}?status=ARCHIVED`, { token: ctx.owner.token })).status, 200);
  assert.equal((await api('GET', `${base}?status=BOGUS`, { token: ctx.owner.token })).status, 400);
  assert.equal((await api('GET', `${base}/bad`, { token: ctx.owner.token })).status, 404);
  assert.equal((await api('GET', `${base}/${MISSING_ID}`, { token: ctx.owner.token })).status, 404);

  const updateActive = await api('PATCH', `${base}/${ctx.project.id}`, {
    token: ctx.dev.token, body: { objective: 'Updated objective.' },
  });
  assert.equal(updateActive.status, 200);
  assert.equal((await updateActive.json()).project.objective, 'Updated objective.');
  assert.equal((await api('PATCH', `${base}/${ctx.project.id}`, {
    token: ctx.dev.token, body: {},
  })).status, 400);
  assert.equal((await api('PATCH', `${base}/${ctx.project.id}`, {
    token: ctx.viewer.token, body: { name: 'Nope' },
  })).status, 403);

  for (const body of [
    {},
    { stack: [] },
    { stack: 'Node.js' },
    { stack: ['Node.js'], constraints: ['bad\u0000rule'] },
  ]) {
    const res = await api('PUT', `${base}/${ctx.project.id}/configuration`, { token: ctx.dev.token, body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const configured = await api('PUT', `${base}/${ctx.project.id}/configuration`, {
    token: ctx.dev.token,
    body: {
      stack: ['Node.js', 'node.js', 'PostgreSQL'],
      constraints: ['No paid APIs', 'no paid apis', 'Local first'],
    },
  });
  assert.equal(configured.status, 200);
  const configuredBody = (await configured.json()).project;
  assert.equal(configuredBody.status, 'CONFIGURED');
  assert.deepEqual(configuredBody.stack, ['Node.js', 'PostgreSQL']);
  assert.deepEqual(configuredBody.constraints, ['No paid APIs', 'Local first']);
  assert.ok(configuredBody.configuredAt);
  const rename = await api('PATCH', `${base}/${ctx.project.id}`, {
    token: ctx.dev.token, body: { name: 'Shop API' },
  });
  assert.equal(rename.status, 200);

  const activated = await api('POST', `${base}/${ctx.project.id}/activate`, { token: ctx.dev.token });
  assert.equal(activated.status, 200);
  assert.equal((await activated.json()).project.status, 'ACTIVE');
  assert.equal((await api('POST', `${base}/${ctx.project.id}/activate`, { token: ctx.dev.token })).status, 409);
  assert.equal((await api('PATCH', `${base}/${ctx.project.id}`, {
    token: ctx.owner.token, body: { name: 'Locked' },
  })).status, 409);
  const reconfigure = await api('PUT', `${base}/${ctx.project.id}/configuration`, {
    token: ctx.dev.token, body: { stack: ['Python'] },
  });
  assert.equal(reconfigure.status, 409);
  assert.deepEqual(await reconfigure.json(), { error: 'project_not_configurable' });
  assert.equal((await api('DELETE', `${base}/${ctx.project.id}`, { token: ctx.dev.token })).status, 404);
});

test('project boundary on workflows, archive rules and audit metadata', async () => {
  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects`;
  const wfBase = `/api/workspaces/${ctx.ws.id}/workflows`;
  const draft = await api('POST', base, {
    token: ctx.owner.token,
    body: { name: 'Draft project', objective: 'Not configured yet.' },
  });
  assert.equal(draft.status, 201);
  ctx.draft = (await draft.json()).project;

  const notActive = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Too early', objective: 'Build.', projectId: ctx.draft.id },
  });
  assert.equal(notActive.status, 409);
  assert.deepEqual(await notActive.json(), { error: 'project_not_active' });
  const draftActivate = await api('POST', `${base}/${ctx.draft.id}/activate`, { token: ctx.dev.token });
  assert.equal(draftActivate.status, 409);
  assert.deepEqual(await draftActivate.json(), { error: 'project_not_activatable' });

  const attached = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Build storefront', objective: 'Build the storefront.', projectId: ctx.project.id },
  });
  assert.equal(attached.status, 201);
  const wf = (await attached.json()).workflow;
  assert.equal(wf.projectId, ctx.project.id);
  assert.equal(wf.status, 'DRAFT');

  const detail = await api('GET', `${base}/${ctx.project.id}`, { token: ctx.viewer.token });
  assert.equal(detail.status, 200);
  const detailBody = (await detail.json()).project;
  assert.equal(detailBody.workflows.length, 1);
  assert.equal(detailBody.workflows[0].id, wf.id);
  assert.equal(detailBody.workflows[0].status, 'DRAFT');
  assert.equal(JSON.stringify(detailBody).includes('token'), false);

  const badProject = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Bad', objective: 'Build.', projectId: 'not-a-uuid' },
  });
  assert.equal(badProject.status, 400);
  assert.deepEqual(await badProject.json(), { error: 'invalid_project' });
  const aegisProject = await api('POST', wfBase, {
    token: ctx.owner.token,
    body: { division: 'aegis', title: 'Assess', objective: 'Assess.', projectId: ctx.project.id },
  });
  assert.equal(aegisProject.status, 400);
  assert.deepEqual(await aegisProject.json(), { error: 'invalid_project' });
  const missingProject = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Missing', objective: 'Build.', projectId: MISSING_ID },
  });
  assert.equal(missingProject.status, 404);
  assert.deepEqual(await missingProject.json(), { error: 'project_not_found' });

  const ws2 = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Other Lab' } });
  const ws2Id = (await ws2.json()).workspace.id;
  const crossWs = await api('POST', `/api/workspaces/${ws2Id}/workflows`, {
    token: ctx.owner.token,
    body: { division: 'genesis', title: 'Cross', objective: 'Build.', projectId: ctx.project.id },
  });
  assert.equal(crossWs.status, 404);
  assert.deepEqual(await crossWs.json(), { error: 'project_not_found' });

  const archived = await api('POST', `${base}/${ctx.project.id}/archive`, { token: ctx.dev.token });
  assert.equal(archived.status, 200);
  const archivedBody = (await archived.json()).project;
  assert.equal(archivedBody.status, 'ARCHIVED');
  assert.ok(archivedBody.archivedAt);
  const archivedAgain = await api('POST', `${base}/${ctx.project.id}/archive`, { token: ctx.dev.token });
  assert.equal(archivedAgain.status, 409);
  assert.deepEqual(await archivedAgain.json(), { error: 'project_already_archived' });
  assert.equal((await api('PATCH', `${base}/${ctx.project.id}`, {
    token: ctx.dev.token, body: { name: 'Archived edit' },
  })).status, 409);
  const afterArchive = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Late', objective: 'Build.', projectId: ctx.project.id },
  });
  assert.equal(afterArchive.status, 409);
  assert.deepEqual(await afterArchive.json(), { error: 'project_not_active' });
  const reuseName = await api('POST', base, {
    token: ctx.dev.token, body: { name: 'Shop API', objective: 'Name reuse after archive.' },
  });
  assert.equal(reuseName.status, 201);

  await assert.rejects(
    () => pool.query(
      `INSERT INTO workflows (workspace_id, division, title, objective, correlation_id, project_id)
       VALUES ($1, 'aegis', 'Bad link', 'Assess.', 'corr-bad', $2)`,
      [ctx.ws.id, ctx.project.id],
    ),
    /workflows_project_genesis_only/,
  );
  await assert.rejects(
    () => pool.query(
      `INSERT INTO workflows (workspace_id, division, title, objective, correlation_id, project_id)
       VALUES ($1, 'genesis', 'Cross link', 'Build.', 'corr-bad', $2)`,
      [ws2Id, ctx.draft.id],
    ),
    /workflows_genesis_project_fk/,
  );
  const linkedBefore = await pool.query('SELECT project_id FROM workflows WHERE id = $1', [wf.id]);
  assert.equal(linkedBefore.rows[0].project_id, ctx.project.id);

  const tempWf = await api('POST', base, {
    token: ctx.dev.token, body: { name: 'Temp link', objective: 'Temp.' },
  }).then((r) => r.json()).then((b) => b.project);
  assert.equal((await api('PUT', `${base}/${tempWf.id}/configuration`, {
    token: ctx.dev.token, body: { stack: ['Node.js'] },
  })).status, 200);
  assert.equal((await api('POST', `${base}/${tempWf.id}/activate`, { token: ctx.dev.token })).status, 200);
  const tempLinked = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Temp workflow', objective: 'Build.', projectId: tempWf.id },
  });
  assert.equal(tempLinked.status, 201);
  const tempLinkedId = (await tempLinked.json()).workflow.id;
  await pool.query('DELETE FROM genesis_projects WHERE id = $1', [tempWf.id]);
  const cleared = await pool.query('SELECT project_id FROM workflows WHERE id = $1', [tempLinkedId]);
  assert.equal(cleared.rows[0].project_id, null, 'deleting a project only clears the workflow link');

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type = 'project' ORDER BY id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audits.rows.map((a) => `${a.action}:${a.outcome}`));
  for (const expected of [
    'project.create:ok',
    'project.update:ok',
    'project.configure:ok',
    'project.activate:ok',
    'project.archive:ok',
    'project.create:denied',
    'project.configure:denied',
    'project.access:denied',
  ]) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  assert.ok(audits.rows.every((a) => a.division === 'genesis'));
  const metaText = audits.rows.map((a) => a.metadata).join(' ');
  for (const secret of ['local-first shop API', 'Updated objective', 'PostgreSQL', 'No paid APIs', 'Temp.']) {
    assert.equal(metaText.includes(secret), false, `audit metadata must not contain project content`);
  }
  const deniedReasons = audits.rows.filter((a) => a.outcome === 'denied').map((a) => a.metadata);
  assert.ok(deniedReasons.some((m) => m.includes('division_forbidden')));
  assert.ok(deniedReasons.some((m) => m.includes('insufficient_role')));
});
