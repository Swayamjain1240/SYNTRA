// Integration test for AEG-01 AEGIS foundation and investigation management.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:aegis
// Uses a scratch database (syntra_aegis_test), created and dropped by this test.
// The local syntra database is not changed. No runtime or worker is needed.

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
import { createWorkflowService, createWorkflowStore } from '../../apps/api/src/workflows/index.js';
import { createAgentService, createAgentStore } from '../../apps/api/src/agents/index.js';
import {
  createInvestigationService,
  createInvestigationStore,
} from '../../apps/api/src/aegis/index.js';

const SCRATCH_DB = 'syntra_aegis_test';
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
  const agentService = createAgentService({ store: createAgentStore(pool) });
  const investigationService = createInvestigationService({ store: createInvestigationStore(pool) });
  const app = createApp(config, {
    authService,
    workspaceService,
    workflowService,
    agentService,
    investigationService,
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
  return { id: body.user.id, email: body.user.email, token: body.accessToken };
}

test('migration 0012, investigation roles, validation and lifecycle', async () => {
  ctx.owner = await register('aeg-owner@example.test', 'Owner User');
  ctx.dev = await register('aeg-dev@example.test', 'Developer User');
  ctx.sec = await register('aeg-sec@example.test', 'Security User');
  ctx.viewer = await register('aeg-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('aeg-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Aegis Lab' } });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['aeg-dev@example.test', 'developer'],
    ['aeg-sec@example.test', 'security_analyst'],
    ['aeg-viewer@example.test', 'viewer'],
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
  assert.ok(tables.rows.some((r) => r.table_name === 'aegis_investigations'));
  const column = await pool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_name = 'workflows' AND column_name = 'investigation_id'`,
  );
  assert.equal(column.rowCount, 1, 'workflows.investigation_id must exist');

  const base = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;
  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('GET', base, { token: ctx.outsider.token })).status, 404);
  assert.equal((await api('GET', base, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('GET', base, { token: ctx.dev.token })).status, 403);
  assert.equal((await api('POST', base, {
    token: ctx.dev.token, body: { name: 'Blocked', objective: 'Investigate.' },
  })).status, 403);

  const created = await api('POST', base, {
    token: ctx.sec.token,
    body: {
      name: ' Suspicious login ',
      objective: ' Investigate repeated failed logins. ',
      idempotencyKey: 'inv-key-1',
    },
  });
  assert.equal(created.status, 201);
  ctx.investigation = (await created.json()).investigation;
  assert.equal(ctx.investigation.name, 'Suspicious login');
  assert.equal(ctx.investigation.objective, 'Investigate repeated failed logins.');
  assert.equal(ctx.investigation.status, 'DRAFT');
  assert.equal(ctx.investigation.incidentType, null);
  assert.equal(ctx.investigation.configuredAt, null);
  assert.equal(ctx.investigation.createdByUserId, ctx.sec.id);
  assert.equal(ctx.investigation.correlationId.length, 36);
  const replay = await api('POST', base, {
    token: ctx.sec.token,
    body: { name: 'Other name', objective: 'Other objective.', idempotencyKey: 'inv-key-1' },
  });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).investigation.id, ctx.investigation.id);

  for (const [body, status, code] of [
    [{ name: '', objective: 'Investigate.' }, 400, 'invalid_name'],
    [{ name: 'A', objective: '' }, 400, 'invalid_objective'],
    [{ name: 'A', objective: 'Investigate.', idempotencyKey: 'bad key!' }, 400, 'invalid_idempotency_key'],
    [{ name: 'suspicious login', objective: 'Duplicate name.' }, 409, 'investigation_name_taken'],
  ]) {
    const res = await api('POST', base, { token: ctx.sec.token, body });
    assert.equal(res.status, status, JSON.stringify(body));
    assert.deepEqual(await res.json(), { error: code });
  }
  const viewerCreate = await api('POST', base, {
    token: ctx.viewer.token, body: { name: 'Viewer case', objective: 'Investigate.' },
  });
  assert.equal(viewerCreate.status, 403);
  assert.deepEqual(await viewerCreate.json(), { error: 'forbidden' });

  const listed = await api('GET', base, { token: ctx.viewer.token });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).investigations.length, 1);
  assert.equal((await api('GET', `${base}?status=DRAFT`, { token: ctx.owner.token })).status, 200);
  assert.equal((await api('GET', `${base}?status=BOGUS`, { token: ctx.owner.token })).status, 400);
  assert.equal((await api('GET', `${base}/bad`, { token: ctx.owner.token })).status, 404);
  assert.equal((await api('GET', `${base}/${MISSING_ID}`, { token: ctx.owner.token })).status, 404);
  assert.equal((await api('GET', `${base}/${ctx.investigation.id}`, { token: ctx.dev.token })).status, 403);
  assert.equal((await api('GET', `${base}/${ctx.investigation.id}`, { token: ctx.viewer.token })).status, 200);

  const updateDraft = await api('PATCH', `${base}/${ctx.investigation.id}`, {
    token: ctx.sec.token, body: { objective: 'Updated investigation objective.' },
  });
  assert.equal(updateDraft.status, 200);
  assert.equal((await updateDraft.json()).investigation.objective, 'Updated investigation objective.');
  assert.equal((await api('PATCH', `${base}/${ctx.investigation.id}`, {
    token: ctx.sec.token, body: {},
  })).status, 400);
  assert.equal((await api('PATCH', `${base}/${ctx.investigation.id}`, {
    token: ctx.viewer.token, body: { name: 'Nope' },
  })).status, 403);

  for (const body of [
    {},
    { incidentType: '' },
    { incidentType: 'BOGUS' },
    { incidentType: 'general' },
    { incidentType: ['incident'] },
  ]) {
    const res = await api('PUT', `${base}/${ctx.investigation.id}/configuration`, {
      token: ctx.sec.token, body,
    });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(await res.json(), { error: 'invalid_incident_type' });
  }
  const configured = await api('PUT', `${base}/${ctx.investigation.id}/configuration`, {
    token: ctx.sec.token, body: { incidentType: 'incident' },
  });
  assert.equal(configured.status, 200);
  const configuredBody = (await configured.json()).investigation;
  assert.equal(configuredBody.status, 'CONFIGURED');
  assert.equal(configuredBody.incidentType, 'incident');
  assert.ok(configuredBody.configuredAt);
  const rename = await api('PATCH', `${base}/${ctx.investigation.id}`, {
    token: ctx.sec.token, body: { name: 'Suspicious login' },
  });
  assert.equal(rename.status, 200);

  const activated = await api('POST', `${base}/${ctx.investigation.id}/activate`, { token: ctx.sec.token });
  assert.equal(activated.status, 200);
  assert.equal((await activated.json()).investigation.status, 'ACTIVE');
  const activatedAgain = await api('POST', `${base}/${ctx.investigation.id}/activate`, { token: ctx.sec.token });
  assert.equal(activatedAgain.status, 409);
  assert.deepEqual(await activatedAgain.json(), { error: 'investigation_not_activatable' });
  const patchActive = await api('PATCH', `${base}/${ctx.investigation.id}`, {
    token: ctx.owner.token, body: { name: 'Locked' },
  });
  assert.equal(patchActive.status, 409);
  assert.deepEqual(await patchActive.json(), { error: 'investigation_not_editable' });
  const reconfigure = await api('PUT', `${base}/${ctx.investigation.id}/configuration`, {
    token: ctx.sec.token, body: { incidentType: 'forensic' },
  });
  assert.equal(reconfigure.status, 409);
  assert.deepEqual(await reconfigure.json(), { error: 'investigation_not_configurable' });

  const draft = await api('POST', base, {
    token: ctx.sec.token, body: { name: 'Draft case', objective: 'Not configured yet.' },
  });
  assert.equal(draft.status, 201);
  ctx.draft = (await draft.json()).investigation;
  const earlyActivate = await api('POST', `${base}/${ctx.draft.id}/activate`, { token: ctx.sec.token });
  assert.equal(earlyActivate.status, 409);
  assert.deepEqual(await earlyActivate.json(), { error: 'investigation_not_activatable' });
  assert.equal((await api('DELETE', `${base}/${ctx.draft.id}`, { token: ctx.sec.token })).status, 404);
});

test('investigation workflow boundary, archive rules and audit metadata', async () => {
  const base = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;
  const wfBase = `/api/workspaces/${ctx.ws.id}/workflows`;

  const notActive = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Early analysis',
      objective: 'Analyze login events.',
      investigationId: ctx.draft.id,
    },
  });
  assert.equal(notActive.status, 409);
  assert.deepEqual(await notActive.json(), { error: 'investigation_not_active' });

  const attached = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Analyze login events',
      objective: 'Analyze the suspicious login events.',
      investigationId: ctx.investigation.id,
    },
  });
  assert.equal(attached.status, 201);
  const wf = (await attached.json()).workflow;
  assert.equal(wf.investigationId, ctx.investigation.id);
  assert.equal(wf.projectId, null);
  assert.equal(wf.status, 'DRAFT');

  const detail = await api('GET', `${base}/${ctx.investigation.id}`, { token: ctx.viewer.token });
  assert.equal(detail.status, 200);
  const detailBody = (await detail.json()).investigation;
  assert.equal(detailBody.workflows.length, 1);
  assert.equal(detailBody.workflows[0].id, wf.id);
  assert.equal(detailBody.workflows[0].status, 'DRAFT');
  assert.equal(JSON.stringify(detailBody).includes('token'), false);

  const badId = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: { division: 'aegis', title: 'Bad', objective: 'Assess.', investigationId: 'not-a-uuid' },
  });
  assert.equal(badId.status, 400);
  assert.deepEqual(await badId.json(), { error: 'invalid_investigation' });
  const genesisLink = await api('POST', wfBase, {
    token: ctx.dev.token,
    body: {
      division: 'genesis',
      title: 'Build',
      objective: 'Build.',
      investigationId: ctx.investigation.id,
    },
  });
  assert.equal(genesisLink.status, 400);
  assert.deepEqual(await genesisLink.json(), { error: 'invalid_investigation' });
  const missing = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: { division: 'aegis', title: 'Missing', objective: 'Assess.', investigationId: MISSING_ID },
  });
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'investigation_not_found' });

  const ws2 = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Other Lab' } });
  const ws2Id = (await ws2.json()).workspace.id;
  const crossWs = await api('POST', `/api/workspaces/${ws2Id}/workflows`, {
    token: ctx.owner.token,
    body: {
      division: 'aegis',
      title: 'Cross',
      objective: 'Assess.',
      investigationId: ctx.investigation.id,
    },
  });
  assert.equal(crossWs.status, 404);
  assert.deepEqual(await crossWs.json(), { error: 'investigation_not_found' });

  await assert.rejects(
    () => pool.query(
      `INSERT INTO workflows (workspace_id, division, title, objective, correlation_id, investigation_id)
       VALUES ($1, 'genesis', 'Bad link', 'Build.', 'corr-bad', $2)`,
      [ctx.ws.id, ctx.investigation.id],
    ),
    /workflows_investigation_aegis_only/,
  );
  await assert.rejects(
    () => pool.query(
      `INSERT INTO workflows (workspace_id, division, title, objective, correlation_id, investigation_id)
       VALUES ($1, 'aegis', 'Cross link', 'Assess.', 'corr-bad', $2)`,
      [ws2Id, ctx.draft.id],
    ),
    /workflows_aegis_investigation_fk/,
  );

  const temp = await api('POST', base, {
    token: ctx.sec.token, body: { name: 'Temp link', objective: 'Temp case.' },
  }).then((r) => r.json()).then((b) => b.investigation);
  assert.equal((await api('PUT', `${base}/${temp.id}/configuration`, {
    token: ctx.sec.token, body: { incidentType: 'other' },
  })).status, 200);
  assert.equal((await api('POST', `${base}/${temp.id}/activate`, { token: ctx.sec.token })).status, 200);
  const tempLinked = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Temp workflow',
      objective: 'Assess.',
      investigationId: temp.id,
    },
  });
  assert.equal(tempLinked.status, 201);
  const tempLinkedId = (await tempLinked.json()).workflow.id;
  await pool.query('DELETE FROM aegis_investigations WHERE id = $1', [temp.id]);
  const cleared = await pool.query('SELECT investigation_id FROM workflows WHERE id = $1', [tempLinkedId]);
  assert.equal(cleared.rows[0].investigation_id, null, 'deleting an investigation only clears the workflow link');

  const archived = await api('POST', `${base}/${ctx.investigation.id}/archive`, { token: ctx.sec.token });
  assert.equal(archived.status, 200);
  const archivedBody = (await archived.json()).investigation;
  assert.equal(archivedBody.status, 'ARCHIVED');
  assert.ok(archivedBody.archivedAt);
  const archivedAgain = await api('POST', `${base}/${ctx.investigation.id}/archive`, { token: ctx.sec.token });
  assert.equal(archivedAgain.status, 409);
  assert.deepEqual(await archivedAgain.json(), { error: 'investigation_already_archived' });
  const archivedPatch = await api('PATCH', `${base}/${ctx.investigation.id}`, {
    token: ctx.sec.token, body: { name: 'Archived edit' },
  });
  assert.equal(archivedPatch.status, 409);
  assert.deepEqual(await archivedPatch.json(), { error: 'investigation_not_editable' });
  const afterArchive = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Late',
      objective: 'Assess.',
      investigationId: ctx.investigation.id,
    },
  });
  assert.equal(afterArchive.status, 409);
  assert.deepEqual(await afterArchive.json(), { error: 'investigation_not_active' });
  const reuseName = await api('POST', base, {
    token: ctx.sec.token, body: { name: 'Suspicious login', objective: 'Name reuse after archive.' },
  });
  assert.equal(reuseName.status, 201);

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type = 'investigation' ORDER BY id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audits.rows.map((a) => `${a.action}:${a.outcome}`));
  for (const expected of [
    'investigation.create:ok',
    'investigation.update:ok',
    'investigation.configure:ok',
    'investigation.activate:ok',
    'investigation.archive:ok',
    'investigation.create:denied',
    'investigation.configure:denied',
    'investigation.access:denied',
  ]) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  assert.ok(audits.rows.every((a) => a.division === 'aegis'));
  const metaText = audits.rows.map((a) => a.metadata).join(' ');
  for (const secret of [
    'failed logins',
    'Updated investigation objective',
    'Suspicious login',
    'forensic',
    'Temp case',
  ]) {
    assert.equal(metaText.includes(secret), false, 'audit metadata must not contain investigation content');
  }
  const deniedReasons = audits.rows.filter((a) => a.outcome === 'denied').map((a) => a.metadata);
  assert.ok(deniedReasons.some((m) => m.includes('division_forbidden')));
  assert.ok(deniedReasons.some((m) => m.includes('insufficient_role')));

  const workflowAudits = await pool.query(
    `SELECT action, outcome, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type = 'workflow' ORDER BY id`,
    [ctx.ws.id],
  );
  const workflowMeta = workflowAudits.rows.map((a) => a.metadata).join(' ');
  assert.ok(workflowMeta.includes(ctx.investigation.id));
  assert.equal(workflowMeta.includes('Analyze the suspicious login events'), false);
});

test('scope, authorization, evidence ingestion and AEGIS workflow gate', async () => {
  const base = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;
  const wfBase = `/api/workspaces/${ctx.ws.id}/workflows`;
  const created = await api('POST', base, {
    token: ctx.sec.token,
    body: { name: 'Scoped identity case', objective: 'Investigate suspicious identity events.' },
  });
  assert.equal(created.status, 201);
  const inv = (await created.json()).investigation;
  assert.equal((await api('PUT', `${base}/${inv.id}/configuration`, {
    token: ctx.sec.token, body: { incidentType: 'identity' },
  })).status, 200);

  const earlyGrant = await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token,
    body: { confirmed: true, authority: 'Security Manager' },
  });
  assert.equal(earlyGrant.status, 409);
  assert.deepEqual(await earlyGrant.json(), { error: 'scope_not_defined' });

  for (const [body, code] of [
    [{ timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' } }, 'invalid_assets'],
    [{ assets: [], timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' } }, 'invalid_assets'],
    [{ assets: ['auth-logs'], timeRange: { from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' } }, 'invalid_time_range'],
    [{ assets: ['auth-logs'], timeRange: { from: '2026-12-01', to: '2026-12-02T00:00:00Z' } }, 'invalid_time_range'],
    [{ assets: ['auth-logs'], timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' }, exclusions: 'admin' }, 'invalid_exclusions'],
  ]) {
    const res = await api('PUT', `${base}/${inv.id}/scope`, { token: ctx.sec.token, body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(await res.json(), { error: code });
  }
  assert.equal((await api('PUT', `${base}/${ctx.investigation.id}/scope`, {
    token: ctx.sec.token,
    body: { assets: ['auth-logs'], timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' } },
  })).status, 409);

  const scoped = await api('PUT', `${base}/${inv.id}/scope`, {
    token: ctx.sec.token,
    body: {
      assets: ['auth-logs'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
      exclusions: [],
    },
  });
  assert.equal(scoped.status, 200);
  assert.deepEqual((await scoped.json()).investigation.scope.assets, ['auth-logs']);

  for (const body of [
    { authority: 'Security Manager' },
    { confirmed: false, authority: 'Security Manager' },
    { confirmed: true },
    { confirmed: true, authority: '' },
  ]) {
    const res = await api('POST', `${base}/${inv.id}/authorization`, { token: ctx.sec.token, body });
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const granted = await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token,
    body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-42' },
  });
  assert.equal(granted.status, 200);
  const grantBody = (await granted.json()).investigation;
  assert.equal(grantBody.authorization.authority, 'Security Manager');
  assert.equal(grantBody.authorization.reference, 'CASE-42');
  assert.equal(grantBody.authorization.grantedByUserId, ctx.sec.id);
  const grantAgain = await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token, body: { confirmed: true, authority: 'Security Manager' },
  });
  assert.equal(grantAgain.status, 409);
  assert.deepEqual(await grantAgain.json(), { error: 'authorization_already_granted' });

  const rescope = await api('PUT', `${base}/${inv.id}/scope`, {
    token: ctx.sec.token,
    body: {
      assets: ['auth-logs', 'vpn.example.test'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
      exclusions: ['Admin console'],
    },
  });
  assert.equal(rescope.status, 200);
  const rescoped = (await rescope.json()).investigation;
  assert.equal(rescoped.authorization, null, 'scope change clears authorization');
  assert.deepEqual(rescoped.scope.exclusions, ['Admin console']);
  const regranted = await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token,
    body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-42' },
  });
  assert.equal(regranted.status, 200);

  assert.equal((await api('POST', `${base}/${inv.id}/activate`, { token: ctx.sec.token })).status, 200);
  const lockedScope = await api('PUT', `${base}/${inv.id}/scope`, {
    token: ctx.sec.token,
    body: { assets: ['auth-logs'], timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' } },
  });
  assert.equal(lockedScope.status, 409);
  assert.deepEqual(await lockedScope.json(), { error: 'scope_locked' });
  assert.equal((await api('PUT', `${base}/${ctx.investigation.id}/scope`, {
    token: ctx.sec.token,
    body: { assets: ['auth-logs'], timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' } },
  }).then((r) => r.status)), 409);

  const content = Buffer.from('2026-12-01T10:00:00Z login failed for alice\n');
  const b64 = content.toString('base64');
  const sha = createHash('sha256').update(content).digest('hex');
  const evidenceBody = {
    filename: 'auth.log',
    kind: 'log',
    source: 'auth-logs',
    collectedAt: '2026-12-01T10:00:00Z',
    contentBase64: b64,
  };
  const earlyEvidence = await api('POST', `${base}/${ctx.draft.id}/evidence`, {
    token: ctx.sec.token, body: evidenceBody,
  });
  assert.equal(earlyEvidence.status, 409);
  assert.deepEqual(await earlyEvidence.json(), { error: 'investigation_not_active' });

  const outsideSource = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token, body: { ...evidenceBody, source: 'unknown-asset' },
  });
  assert.equal(outsideSource.status, 400);
  assert.deepEqual(await outsideSource.json(), { error: 'evidence_source_outside_scope' });
  const outsideTime = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token, body: { ...evidenceBody, collectedAt: '2026-12-05T10:00:00Z' },
  });
  assert.equal(outsideTime.status, 400);
  assert.deepEqual(await outsideTime.json(), { error: 'evidence_time_outside_scope' });
  const badHash = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token, body: { ...evidenceBody, sha256: '0'.repeat(64) },
  });
  assert.equal(badHash.status, 400);
  assert.deepEqual(await badHash.json(), { error: 'evidence_hash_mismatch' });
  for (const [override, code] of [
    [{ filename: '../etc/passwd' }, 'invalid_filename'],
    [{ kind: 'malware' }, 'invalid_evidence_kind'],
    [{ contentBase64: 'not base64!' }, 'invalid_evidence_content'],
  ]) {
    const res = await api('POST', `${base}/${inv.id}/evidence`, {
      token: ctx.sec.token, body: { ...evidenceBody, ...override },
    });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: code });
  }
  const ingested = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token, body: { ...evidenceBody, sha256: sha },
  });
  assert.equal(ingested.status, 201);
  const evidence = (await ingested.json()).evidence;
  assert.equal(evidence.sha256, sha);
  assert.equal(evidence.sizeBytes, content.length);
  assert.equal(evidence.source, 'auth-logs');
  assert.equal('content' in evidence, false);
  const duplicate = await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token, body: evidenceBody,
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { error: 'evidence_duplicate' });
  assert.equal((await api('GET', `${base}/${inv.id}/evidence`, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('GET', `${base}/${inv.id}/evidence`, { token: ctx.dev.token })).status, 403);
  assert.equal((await api('GET', `${base}/${inv.id}/evidence/${evidence.id}`, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('GET', `${base}/${inv.id}/evidence/${MISSING_ID}`, { token: ctx.viewer.token })).status, 404);
  await assert.rejects(
    () => pool.query('UPDATE aegis_evidence SET filename = $1 WHERE id = $2', ['x.log', evidence.id]),
    /aegis evidence is immutable/,
  );

  const detail = await api('GET', `${base}/${inv.id}`, { token: ctx.viewer.token });
  assert.equal(detail.status, 200);
  const detailBody = (await detail.json()).investigation;
  assert.equal(detailBody.evidence.length, 1);
  assert.equal(detailBody.readiness.ready, true);
  assert.equal(JSON.stringify(detailBody).includes(b64), false);

  const agentRes = await api('POST', `/api/workspaces/${ctx.ws.id}/agents`, {
    token: ctx.owner.token,
    body: {
      name: 'AEGIS Analyst',
      slug: 'aegis-analyst',
      division: 'aegis',
      role: 'Security Analyst',
      description: 'Defensive analysis role.',
      version: '1.0.0',
      contractVersion: '1.0',
      capabilities: ['scope.authorization', 'threat.analysis', 'security.reporting'],
      modelPolicy: { taskClass: 'analysis', allowedProviders: [], maxTokens: 4000 },
      toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec', 'network.request'] },
      changelog: 'Initial version',
    },
  });
  assert.equal(agentRes.status, 201);
  const agentId = (await agentRes.json()).agent.id;
  const activated = await api('PATCH', `/api/workspaces/${ctx.ws.id}/agents/${agentId}/status`, {
    token: ctx.owner.token, body: { lifecycleState: 'active' },
  });
  assert.equal(activated.status, 200);

  const wfRes = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Identity analysis',
      objective: 'Analyze identity events for review.',
      investigationId: inv.id,
    },
  });
  assert.equal(wfRes.status, 201);
  const wf = (await wfRes.json()).workflow;
  const approved = await api('POST', `${wfBase}/${wf.id}/plan`, { token: ctx.sec.token, body: {} });
  assert.equal(approved.status, 200);
  const approvedBody = (await approved.json()).workflow;
  assert.equal(approvedBody.status, 'AWAITING_APPROVAL');
  assert.equal(approvedBody.approvals.length, 1);

  const revoke = await api('DELETE', `${base}/${inv.id}/authorization`, { token: ctx.sec.token });
  assert.equal(revoke.status, 200);
  assert.equal((await revoke.json()).investigation.authorization, null);
  assert.equal((await api('GET', `${base}/${inv.id}`, { token: ctx.sec.token })).status, 200);
  const notAuthorized = await api('POST', `${wfBase}/${wf.id}/approvals/${approvedBody.approvals[0].id}/decision`, {
    token: ctx.sec.token, body: { decision: 'approved' },
  });
  assert.equal(notAuthorized.status, 409);
  assert.deepEqual(await notAuthorized.json(), { error: 'authorization_required' });
  assert.equal((await api('POST', `${base}/${inv.id}/evidence`, {
    token: ctx.sec.token, body: { ...evidenceBody, filename: 'second.log', contentBase64: Buffer.from('second').toString('base64') },
  })).status, 409);
  assert.equal((await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token, body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-42' },
  })).status, 200);
  const approvedDecision = await api('POST', `${wfBase}/${wf.id}/approvals/${approvedBody.approvals[0].id}/decision`, {
    token: ctx.sec.token, body: { decision: 'approved' },
  });
  assert.equal(approvedDecision.status, 200);
  assert.equal((await approvedDecision.json()).workflow.status, 'RUNNING');

  const wf2Res = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Identity analysis two',
      objective: 'Analyze identity events again.',
      investigationId: inv.id,
    },
  });
  assert.equal(wf2Res.status, 201);
  const wf2 = (await wf2Res.json()).workflow;
  const planned = await api('POST', `${wfBase}/${wf2.id}/plan`, {
    token: ctx.sec.token, body: { requireApproval: false },
  });
  assert.equal(planned.status, 200);
  assert.equal((await planned.json()).workflow.status, 'PLANNED');
  assert.equal((await api('DELETE', `${base}/${inv.id}/authorization`, { token: ctx.sec.token })).status, 200);
  const startDenied = await api('POST', `${wfBase}/${wf2.id}/start`, { token: ctx.sec.token });
  assert.equal(startDenied.status, 409);
  assert.deepEqual(await startDenied.json(), { error: 'authorization_required' });
  assert.equal((await api('POST', `${base}/${inv.id}/authorization`, {
    token: ctx.sec.token, body: { confirmed: true, authority: 'Security Manager', reference: 'CASE-42' },
  })).status, 200);
  const started = await api('POST', `${wfBase}/${wf2.id}/start`, { token: ctx.sec.token });
  assert.equal(started.status, 200);
  assert.equal((await started.json()).workflow.status, 'RUNNING');

  const wf3Res = await api('POST', wfBase, {
    token: ctx.sec.token,
    body: {
      division: 'aegis',
      title: 'Identity analysis three',
      objective: 'Analyze identity events third time.',
      investigationId: inv.id,
    },
  });
  assert.equal(wf3Res.status, 201);
  const wf3 = (await wf3Res.json()).workflow;
  assert.equal((await api('DELETE', `${base}/${inv.id}/authorization`, { token: ctx.sec.token })).status, 200);
  const planDenied = await api('POST', `${wfBase}/${wf3.id}/plan`, { token: ctx.sec.token, body: {} });
  assert.equal(planDenied.status, 409);
  assert.deepEqual(await planDenied.json(), { error: 'authorization_required' });

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type IN ('investigation', 'evidence') ORDER BY id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audits.rows.map((a) => `${a.action}:${a.outcome}`));
  for (const expected of [
    'investigation.scope:ok',
    'investigation.authorize:ok',
    'investigation.authorization_revoke:ok',
    'evidence.ingest:ok',
    'evidence.ingest:denied',
    'evidence.access:denied',
  ]) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  assert.ok(audits.rows.every((a) => a.division === 'aegis'));
  const metaText = audits.rows.map((a) => a.metadata).join(' ');
  for (const secret of [
    'auth-logs', 'vpn.example.test', 'Admin console', 'Security Manager',
    'CASE-42', 'auth.log', 'login failed', 'second',
  ]) {
    assert.equal(metaText.includes(secret), false, 'audit metadata must not contain scope, authorization or evidence content');
  }
  const workflowAudits = await pool.query(
    `SELECT action, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_type = 'workflow' AND action = 'workflow.plan' ORDER BY id`,
    [ctx.ws.id],
  );
  assert.ok(workflowAudits.rows.some((r) => r.metadata.includes('aegisGate') && r.metadata.includes(inv.id)));
  assert.equal(workflowAudits.rows.map((r) => r.metadata).join(' ').includes('Analyze identity events'), false);
});
