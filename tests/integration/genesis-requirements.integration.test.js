// Integration test for GEN-03 GENESIS requirements analysis, review, approval and versioning.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:genesis-requirements
// Uses a scratch database (syntra_gen03_test), created and dropped by this test.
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
import { createProjectService, createProjectStore } from '../../apps/api/src/genesis/index.js';

const SCRATCH_DB = 'syntra_gen03_test';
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
  const projectService = createProjectService({ store: createProjectStore(pool) });
  const app = createApp(config, { authService, workspaceService, projectService });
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

function validBrief(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'product_manager',
    mode: 'deterministic',
    summary: 'Product brief for a shop API.',
    goals: ['Sell products online.'],
    targetUsers: ['Small shop owners'],
    features: [{ name: 'Product list', priority: 'must', value: 'Shows the catalogue.' }],
    successMetrics: [],
    assumptions: ['Stack preference: Node.js, PostgreSQL'],
    openQuestions: ['Which payment provider?'],
    ...overrides,
  };
}

function validBaseline(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'business_analyst',
    mode: 'llm',
    summary: 'Requirements baseline with 1 functional and 1 non-functional requirements.',
    functionalRequirements: [
      {
        id: 'FR-01',
        title: 'List products',
        description: 'Users can list products.',
        priority: 'must',
        acceptanceCriteria: ['Products are listed.'],
      },
    ],
    nonFunctionalRequirements: [{ id: 'NFR-01', category: 'security', statement: 'No secret in logs.' }],
    constraints: ['No paid APIs'],
    assumptions: ['PostgreSQL is available.'],
    unresolvedQuestions: ['Which payment provider?'],
    ...overrides,
  };
}

async function createProject(token, name, objective, configure = true) {
  const created = await api('POST', `/api/workspaces/${ctx.ws.id}/genesis/projects`, {
    token,
    body: { name, objective },
  });
  assert.equal(created.status, 201, `create project ${name}`);
  const project = (await created.json()).project;
  if (configure) {
    const configured = await api(
      'PUT',
      `/api/workspaces/${ctx.ws.id}/genesis/projects/${project.id}/configuration`,
      { token, body: { stack: ['Node.js', 'PostgreSQL'], constraints: ['No paid APIs'] } },
    );
    assert.equal(configured.status, 200);
  }
  return project;
}

test('migration 0010, requirement roles, analysis inputs, validation and project boundary', async () => {
  ctx.owner = await register('gen03-owner@example.test', 'Owner User');
  ctx.dev = await register('gen03-dev@example.test', 'Developer User');
  ctx.sec = await register('gen03-sec@example.test', 'Security User');
  ctx.viewer = await register('gen03-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('gen03-outsider@example.test', 'Outsider User');
  ctx.owner2 = await register('gen03-owner2@example.test', 'Owner Two');

  const wsRes = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Requirements Lab' } });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['gen03-dev@example.test', 'developer'],
    ['gen03-sec@example.test', 'security_analyst'],
    ['gen03-viewer@example.test', 'viewer'],
  ]) {
    const added = await api('POST', `/api/workspaces/${ctx.ws.id}/members`, {
      token: ctx.owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }
  const ws2Res = await api('POST', '/api/workspaces', { token: ctx.owner2.token, body: { name: 'Other Lab' } });
  assert.equal(ws2Res.status, 201);
  const ws2 = (await ws2Res.json()).workspace;

  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');
  const table = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'genesis_requirements'",
  );
  assert.equal(table.rowCount, 1, 'genesis_requirements must exist');
  const triggers = await pool.query(
    "SELECT tgname FROM pg_trigger WHERE tgrelid = 'genesis_requirements'::regclass AND NOT tgisinternal",
  );
  const triggerNames = triggers.rows.map((r) => r.tgname);
  assert.ok(triggerNames.includes('genesis_requirements_guard'));
  assert.ok(triggerNames.includes('genesis_requirements_set_updated_at'));
  const indexes = await pool.query(
    "SELECT indexname FROM pg_indexes WHERE tablename = 'genesis_requirements'",
  );
  assert.ok(indexes.rows.some((r) => r.indexname === 'genesis_requirements_one_approved'));

  ctx.p1 = await createProject(ctx.owner.token, 'Shop API', 'Build a shop API. Track orders.');
  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects/${ctx.p1.id}/requirements`;

  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('GET', base, { token: ctx.outsider.token })).status, 404);
  assert.equal((await api('GET', base, { token: ctx.sec.token })).status, 403);
  const empty = await api('GET', base, { token: ctx.viewer.token });
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { requirements: [] });
  assert.equal((await api('POST', `${base}/analyze`, { token: ctx.viewer.token, body: {} })).status, 403);
  assert.equal((await api('POST', `${base}/analyze`, { token: ctx.sec.token, body: {} })).status, 403);

  const deterministic = await api('POST', `${base}/analyze`, { token: ctx.dev.token, body: {} });
  assert.equal(deterministic.status, 201);
  const v1 = (await deterministic.json()).requirement;
  assert.equal(v1.version, 1);
  assert.equal(v1.status, 'DRAFT');
  assert.equal(v1.projectId, ctx.p1.id);
  assert.equal(v1.workspaceId, ctx.ws.id);
  assert.equal(v1.analysisMode, 'deterministic');
  assert.equal(v1.derivedFromVersion, null);
  assert.equal(v1.productBrief, null);
  assert.deepEqual(v1.functionalRequirements.map((f) => f.id), ['FR-01', 'FR-02']);
  assert.deepEqual(v1.functionalRequirements.map((f) => f.title), ['Build a shop API.', 'Track orders.']);
  assert.deepEqual(v1.functionalRequirements.map((f) => f.priority), ['must', 'should']);
  assert.equal(v1.functionalRequirements[0].acceptanceCriteria.length, 2);
  assert.deepEqual(v1.nonFunctionalRequirements, []);
  assert.deepEqual(v1.constraints, ['No paid APIs']);
  assert.deepEqual(v1.assumptions, ['Stack preference: Node.js, PostgreSQL']);
  assert.deepEqual(v1.unresolvedQuestions, [
    'Which non-functional requirements (security, performance, reliability) apply?',
  ]);
  assert.equal(v1.submittedAt, null);
  assert.equal(v1.reviewedAt, null);
  assert.equal(v1.createdByUserId, ctx.dev.id);
  assert.ok(v1.correlationId);
  ctx.v1 = v1;

  const brief = validBrief();
  const baseline = validBaseline();
  const withRoles = await api('POST', `${base}/analyze`, {
    token: ctx.owner.token,
    body: { productBrief: brief, requirementsBaseline: baseline },
  });
  assert.equal(withRoles.status, 201);
  const v2 = (await withRoles.json()).requirement;
  assert.equal(v2.version, 2);
  assert.equal(v2.status, 'DRAFT');
  assert.equal(v2.analysisMode, 'llm');
  assert.deepEqual(v2.productBrief, brief);
  assert.equal(v2.summary, baseline.summary);
  assert.deepEqual(v2.functionalRequirements, baseline.functionalRequirements);
  assert.deepEqual(v2.nonFunctionalRequirements, baseline.nonFunctionalRequirements);
  assert.deepEqual(v2.unresolvedQuestions, baseline.unresolvedQuestions);
  const stored = await pool.query(
    'SELECT product_brief, analysis_mode, status FROM genesis_requirements WHERE id = $1',
    [v2.id],
  );
  assert.equal(stored.rows[0].analysis_mode, 'llm');
  assert.equal(stored.rows[0].status, 'DRAFT');
  assert.deepEqual(stored.rows[0].product_brief, brief);

  for (const body of [
    { extra: true },
    { productBrief: validBrief({ role: 'business_analyst' }) },
    { requirementsBaseline: validBaseline({ functionalRequirements: [{ id: 'REQ-1' }] }) },
    { requirementsBaseline: validBaseline({ role: 'product_manager' }) },
  ]) {
    const bad = await api('POST', `${base}/analyze`, { token: ctx.owner.token, body });
    assert.equal(bad.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await bad.json(), { error: 'invalid_requirements' });
  }
  const count = await pool.query('SELECT count(*)::int AS n FROM genesis_requirements WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(count.rows[0].n, 2, 'invalid analysis must not create versions');

  assert.equal((await api('GET', `${base}?status=PUBLISHED`, { token: ctx.viewer.token })).status, 400);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/genesis/projects/bad-id/requirements`, { token: ctx.viewer.token })).status, 404);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/genesis/projects/${MISSING_ID}/requirements`, { token: ctx.viewer.token })).status, 404);
  assert.equal((await api('GET', `${base}/${MISSING_ID}`, { token: ctx.viewer.token })).status, 404);
  assert.equal((await api('GET', `${base}/bad-id`, { token: ctx.viewer.token })).status, 404);
  const approved = await api('GET', `${base}/approved`, { token: ctx.viewer.token });
  assert.equal(approved.status, 200);
  assert.deepEqual(await approved.json(), { requirement: null });

  // Archived projects stay readable but take no requirement writes.
  const archived = await createProject(ctx.owner.token, 'Archived Project', 'Old scope.');
  const archivedBase = `/api/workspaces/${ctx.ws.id}/genesis/projects/${archived.id}/requirements`;
  const archivedV1 = await api('POST', `${archivedBase}/analyze`, { token: ctx.owner.token, body: {} });
  assert.equal(archivedV1.status, 201);
  const archivedV1Id = (await archivedV1.json()).requirement.id;
  const archivedRes = await api('POST', `/api/workspaces/${ctx.ws.id}/genesis/projects/${archived.id}/archive`, {
    token: ctx.owner.token,
  });
  assert.equal(archivedRes.status, 200);
  const blockedAnalyze = await api('POST', `${archivedBase}/analyze`, { token: ctx.owner.token, body: {} });
  assert.equal(blockedAnalyze.status, 409);
  assert.deepEqual(await blockedAnalyze.json(), { error: 'project_archived' });
  for (const [method, suffix, body] of [
    ['PATCH', `/${archivedV1Id}`, { summary: 'Blocked.' }],
    ['POST', `/${archivedV1Id}/submit`, {}],
    ['POST', `/${archivedV1Id}/review`, { decision: 'approved' }],
  ]) {
    const res = await api(method, archivedBase + suffix, { token: ctx.owner.token, body });
    assert.equal(res.status, 409, `${method} ${suffix}`);
    assert.deepEqual(await res.json(), { error: 'project_archived' });
  }
  assert.equal((await api('GET', archivedBase, { token: ctx.viewer.token })).status, 200);

  // Project boundary: a project from another workspace is invisible.
  const otherCreated = await api('POST', `/api/workspaces/${ws2.id}/genesis/projects`, {
    token: ctx.owner2.token,
    body: { name: 'Other Project', objective: 'Other objective.' },
  });
  assert.equal(otherCreated.status, 201);
  const otherProject = (await otherCreated.json()).project;
  const cross = await api('GET', `/api/workspaces/${ctx.ws.id}/genesis/projects/${otherProject.id}/requirements`, {
    token: ctx.owner.token,
  });
  assert.equal(cross.status, 404);
  assert.deepEqual(await cross.json(), { error: 'project_not_found' });
  const outsider2 = await api('GET', base, { token: ctx.owner2.token });
  assert.equal(outsider2.status, 404);
  assert.deepEqual(await outsider2.json(), { error: 'workspace_not_found' });
  ctx.otherProject = otherProject;
});

test('review flow: draft edits, submit, approve, reject, revise, supersede and DB guards', async () => {
  const project = await createProject(ctx.owner.token, 'Flow Project', 'Sell products online.');
  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects/${project.id}/requirements`;
  const devToken = ctx.dev.token;
  const ownerToken = ctx.owner.token;

  const analyzed = await api('POST', `${base}/analyze`, { token: devToken, body: {} });
  assert.equal(analyzed.status, 201);
  const v1 = (await analyzed.json()).requirement;
  assert.equal(v1.version, 1);

  const patched = await api('PATCH', `${base}/${v1.id}`, {
    token: devToken,
    body: {
      summary: 'MARKER-SUMMARY shop scope.',
      functionalRequirements: [
        { ...v1.functionalRequirements[0], title: 'List products', description: 'Users list products.' },
      ],
    },
  });
  assert.equal(patched.status, 200);
  const patchedBody = (await patched.json()).requirement;
  assert.equal(patchedBody.summary, 'MARKER-SUMMARY shop scope.');
  assert.deepEqual(patchedBody.functionalRequirements.map((f) => f.title), ['List products']);
  assert.deepEqual(patchedBody.constraints, ['No paid APIs']);
  assert.equal(patchedBody.assumptions[0], 'Stack preference: Node.js, PostgreSQL');
  assert.equal(patchedBody.status, 'DRAFT');

  for (const body of [
    {},
    { extra: true },
    { summary: '' },
    { summary: 'x'.repeat(4001) },
    { functionalRequirements: [{ ...v1.functionalRequirements[0], id: 'FR-1' }] },
    { nonFunctionalRequirements: [{ id: 'NFR-01', category: 'speed', statement: 'Fast.' }] },
  ]) {
    const bad = await api('PATCH', `${base}/${v1.id}`, { token: devToken, body });
    assert.equal(bad.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await bad.json(), { error: 'invalid_requirements' });
  }
  const still = await pool.query('SELECT summary FROM genesis_requirements WHERE id = $1', [v1.id]);
  assert.equal(still.rows[0].summary, 'MARKER-SUMMARY shop scope.');

  const submitted = await api('POST', `${base}/${v1.id}/submit`, { token: devToken, body: {} });
  assert.equal(submitted.status, 200);
  const submittedBody = (await submitted.json()).requirement;
  assert.equal(submittedBody.status, 'IN_REVIEW');
  assert.ok(submittedBody.submittedAt);
  assert.equal((await api('POST', `${base}/${v1.id}/submit`, { token: devToken, body: {} })).status, 409);
  assert.equal((await api('PATCH', `${base}/${v1.id}`, { token: devToken, body: { summary: 'Late.' } })).status, 409);
  const reviseInReview = await api('POST', `${base}/${v1.id}/revise`, { token: devToken, body: {} });
  assert.equal(reviseInReview.status, 409);
  assert.deepEqual(await reviseInReview.json(), { error: 'requirement_not_revisable' });

  for (const body of [
    {},
    { decision: 'approve' },
    { decision: 'rejected', extra: 1 },
    { decision: 'approved', note: 'x'.repeat(1001) },
    { decision: 'approved', note: 'line\nbreak' },
  ]) {
    const bad = await api('POST', `${base}/${v1.id}/review`, { token: ownerToken, body });
    assert.equal(bad.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await bad.json(), { error: 'invalid_review_decision' });
  }
  const missingReview = await api('POST', `${base}/${MISSING_ID}/review`, {
    token: ownerToken,
    body: { decision: 'approved' },
  });
  assert.equal(missingReview.status, 404);
  assert.deepEqual(await missingReview.json(), { error: 'requirement_not_found' });

  const rejected = await api('POST', `${base}/${v1.id}/review`, {
    token: ownerToken,
    body: { decision: 'rejected', note: ' MARKER-NOTE missing scope. ' },
  });
  assert.equal(rejected.status, 200);
  const rejectedBody = (await rejected.json()).requirement;
  assert.equal(rejectedBody.status, 'REJECTED');
  assert.equal(rejectedBody.reviewNote, 'MARKER-NOTE missing scope.');
  assert.equal(rejectedBody.reviewedByUserId, ctx.owner.id);
  assert.ok(rejectedBody.reviewedAt);
  assert.equal((await api('POST', `${base}/${v1.id}/review`, { token: ownerToken, body: { decision: 'approved' } })).status, 409);

  const revised = await api('POST', `${base}/${v1.id}/revise`, { token: devToken, body: {} });
  assert.equal(revised.status, 201);
  const v2 = (await revised.json()).requirement;
  assert.equal(v2.version, 2);
  assert.equal(v2.status, 'DRAFT');
  assert.equal(v2.derivedFromVersion, 1);
  assert.equal(v2.summary, 'MARKER-SUMMARY shop scope.');
  assert.deepEqual(v2.functionalRequirements.map((f) => f.title), ['List products']);
  assert.equal(v2.submittedAt, null);
  assert.equal(v2.reviewedAt, null);
  assert.equal(v2.reviewNote, null);
  const reviseDraft = await api('POST', `${base}/${v2.id}/revise`, { token: devToken, body: {} });
  assert.equal(reviseDraft.status, 409);
  assert.deepEqual(await reviseDraft.json(), { error: 'requirement_not_revisable' });
  const reviseExtra = await api('POST', `${base}/${v2.id}/revise`, { token: devToken, body: { note: 'x' } });
  assert.equal(reviseExtra.status, 400);
  assert.deepEqual(await reviseExtra.json(), { error: 'invalid_requirements' });

  assert.equal((await api('PATCH', `${base}/${v2.id}`, { token: devToken, body: { summary: 'MARKER-SUMMARY final.' } })).status, 200);
  assert.equal((await api('POST', `${base}/${v2.id}/submit`, { token: devToken, body: {} })).status, 200);
  const approved1 = await api('POST', `${base}/${v2.id}/review`, {
    token: ownerToken,
    body: { decision: 'approved', note: 'Looks good.' },
  });
  assert.equal(approved1.status, 200);
  const approvedBody = (await approved1.json()).requirement;
  assert.equal(approvedBody.status, 'APPROVED');
  assert.equal(approvedBody.reviewedByUserId, ctx.owner.id);
  assert.equal(approvedBody.reviewNote, 'Looks good.');
  assert.equal((await api('GET', `${base}/approved`, { token: ctx.viewer.token }).then((r) => r.json())).requirement.id, v2.id);

  const v3res = await api('POST', `${base}/analyze`, { token: devToken, body: {} });
  assert.equal(v3res.status, 201);
  const v3 = (await v3res.json()).requirement;
  assert.equal(v3.version, 3);
  assert.equal((await api('POST', `${base}/${v3.id}/submit`, { token: devToken, body: {} })).status, 200);
  const approved2 = await api('POST', `${base}/${v3.id}/review`, {
    token: devToken,
    body: { decision: 'approved' },
  });
  assert.equal(approved2.status, 200);
  assert.equal((await approved2.json()).requirement.status, 'APPROVED');

  const rows = await pool.query(
    'SELECT id, version, status, reviewed_by_user_id FROM genesis_requirements WHERE project_id = $1 ORDER BY version',
    [project.id],
  );
  assert.deepEqual(rows.rows.map((r) => [r.version, r.status]), [
    [1, 'REJECTED'],
    [2, 'SUPERSEDED'],
    [3, 'APPROVED'],
  ]);
  const approvedRows = rows.rows.filter((r) => r.status === 'APPROVED');
  assert.equal(approvedRows.length, 1);
  assert.equal(approvedRows[0].id, v3.id);
  assert.equal(approvedRows[0].reviewed_by_user_id, ctx.dev.id);

  const listApproved = await api('GET', `${base}?status=APPROVED`, { token: ctx.viewer.token });
  assert.equal(listApproved.status, 200);
  assert.deepEqual((await listApproved.json()).requirements.map((r) => r.version), [3]);
  const listSuperseded = await api('GET', `${base}?status=SUPERSEDED`, { token: ctx.viewer.token });
  assert.deepEqual((await listSuperseded.json()).requirements.map((r) => r.version), [2]);

  const revisedApproved = await api('POST', `${base}/${v3.id}/revise`, { token: ownerToken, body: {} });
  assert.equal(revisedApproved.status, 201);
  const v4 = (await revisedApproved.json()).requirement;
  assert.equal(v4.version, 4);
  assert.equal(v4.derivedFromVersion, 3);
  const listAll = await api('GET', base, { token: ctx.viewer.token });
  assert.deepEqual((await listAll.json()).requirements.map((r) => r.version), [4, 3, 2, 1]);

  const audit = await pool.query(
    `SELECT action, outcome, resource_type, division, metadata::text AS metadata
     FROM audit_events
     WHERE workspace_id = $1 AND action LIKE 'requirements.%' ORDER BY id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audit.rows.map((r) => `${r.action}:${r.outcome}`));
  for (const expected of [
    'requirements.analyze:ok',
    'requirements.update:ok',
    'requirements.submit:ok',
    'requirements.review:ok',
    'requirements.revise:ok',
  ]) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  assert.ok(audit.rows.some((r) => r.outcome === 'denied'));
  assert.ok(audit.rows.every((r) => r.resource_type === 'requirements'));
  assert.ok(audit.rows.every((r) => r.division === 'genesis'));
  const metadata = audit.rows.map((r) => r.metadata).join(' ');
  for (const marker of ['MARKER', 'List products', 'Sell products online', 'Looks good', 'No paid APIs']) {
    assert.equal(metadata.includes(marker), false, `audit metadata must not contain ${marker}`);
  }
  const reviewAudit = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'requirements.review' AND outcome = 'ok'
     ORDER BY created_at, id`,
    [ctx.ws.id],
  );
  const byVersion = new Map(reviewAudit.rows.map((r) => [r.metadata.version, r.metadata]));
  assert.equal(reviewAudit.rowCount, 3);
  assert.deepEqual(byVersion.get(1), {
    projectId: project.id,
    version: 1,
    decision: 'rejected',
    status: 'REJECTED',
    supersededVersions: [],
  });
  assert.equal(byVersion.get(2).decision, 'approved');
  assert.deepEqual(byVersion.get(2).supersededVersions, []);
  assert.equal(byVersion.get(3).decision, 'approved');
  assert.deepEqual(byVersion.get(3).supersededVersions, [2]);

  // Direct SQL guards: content is fixed after DRAFT, decisions are final, one APPROVED per project.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SAVEPOINT tamper_content');
    await assert.rejects(
      () => client.query("UPDATE genesis_requirements SET summary = 'tamper' WHERE id = $1", [v1.id]),
      /immutable after draft/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_content');
    await client.query('SAVEPOINT tamper_rejected');
    await assert.rejects(
      () => client.query("UPDATE genesis_requirements SET status = 'APPROVED' WHERE id = $1", [v1.id]),
      /decision is final/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_rejected');
    await client.query('SAVEPOINT tamper_superseded');
    await assert.rejects(
      () => client.query("UPDATE genesis_requirements SET status = 'APPROVED' WHERE id = $1", [v2.id]),
      /decision is final/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_superseded');
    await client.query('SAVEPOINT tamper_identity');
    await assert.rejects(
      () => client.query('UPDATE genesis_requirements SET version = 99 WHERE id = $1', [v3.id]),
      /identity is immutable/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_identity');
    await client.query('SAVEPOINT tamper_stage');
    await assert.rejects(
      () => client.query("UPDATE genesis_requirements SET status = 'APPROVED' WHERE id = $1", [v4.id]),
      /status transition is not allowed/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_stage');
    await client.query('SAVEPOINT duplicate_version');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_requirements
             (workspace_id, project_id, version, summary, correlation_id)
           VALUES ($1, $2, 1, 'Duplicate.', 'corr-dup')`,
          [ctx.ws.id, project.id],
        ),
      (err) => err.code === '23505',
    );
    await client.query('ROLLBACK TO SAVEPOINT duplicate_version');
    await client.query('SAVEPOINT second_approved');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_requirements
             (workspace_id, project_id, version, status, summary, correlation_id, submitted_at, reviewed_by_user_id, reviewed_at)
           VALUES ($1, $2, 50, 'APPROVED', 'Second approved.', 'corr-approved', now(), $3, now())`,
          [ctx.ws.id, project.id, ctx.owner.id],
        ),
      (err) => err.code === '23505' && err.constraint === 'genesis_requirements_one_approved',
    );
    await client.query('ROLLBACK TO SAVEPOINT second_approved');
    await client.query('SAVEPOINT cross_project');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_requirements (workspace_id, project_id, version, summary, correlation_id)
           VALUES ($1, $2, 1, 'Cross workspace.', 'corr-cross')`,
          [ctx.ws.id, ctx.otherProject.id],
        ),
      (err) => err.code === '23503',
    );
    await client.query('ROLLBACK TO SAVEPOINT cross_project');
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }
});
