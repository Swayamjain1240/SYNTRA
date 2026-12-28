// Integration test for GEN-04 GENESIS System Architect and Database Architect design proposals.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:genesis-designs
// Uses a scratch database (syntra_gen04_test), created and dropped by this test.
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
import { createAgentStore } from '../../apps/api/src/agents/index.js';
import { createProjectService, createProjectStore } from '../../apps/api/src/genesis/index.js';

const SCRATCH_DB = 'syntra_gen04_test';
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
  const projectService = createProjectService({
    store: createProjectStore(pool),
    agentStore: createAgentStore(pool),
  });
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

function validArchitecture(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'system_architect',
    mode: 'llm',
    summary: 'Architecture proposal for a shop API.',
    components: [
      { name: 'Application', responsibility: 'Serve the shop catalogue.', technology: 'Node.js' },
      { name: 'PostgreSQL', responsibility: 'Store products and orders.', technology: 'PostgreSQL' },
    ],
    decisions: [
      { title: 'Technology stack', choice: 'Node.js, PostgreSQL', rationale: 'Given stack preference.' },
    ],
    dependencies: [
      { from: 'Application', to: 'PostgreSQL', description: 'Application stores data in PostgreSQL.' },
    ],
    assumptions: ['Node.js is available.'],
    unresolvedQuestions: ['Which queue is allowed?'],
    ...overrides,
  };
}

function validDatabase(overrides = {}) {
  return {
    contractVersion: '1.0',
    role: 'database_architect',
    mode: 'llm',
    summary: 'Database proposal for a shop API.',
    entities: [
      {
        name: 'Product',
        description: 'A catalogue product.',
        fields: [{ name: 'id', type: 'uuid', nullable: false }],
      },
    ],
    relationships: [],
    integrityRules: ['Every entity has a stable primary key.'],
    queryPatterns: [{ name: 'List products', description: 'Read products for the catalogue.' }],
    assumptions: ['PostgreSQL is available.'],
    unresolvedQuestions: ['Which retention period applies?'],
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

async function approveRequirement(projectId, authorToken, reviewerToken) {
  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects/${projectId}/requirements`;
  const analyzed = await api('POST', `${base}/analyze`, { token: authorToken, body: {} });
  assert.equal(analyzed.status, 201, 'analyze requirement');
  const requirement = (await analyzed.json()).requirement;
  const submitted = await api('POST', `${base}/${requirement.id}/submit`, { token: authorToken, body: {} });
  assert.equal(submitted.status, 200, 'submit requirement');
  const reviewed = await api('POST', `${base}/${requirement.id}/review`, {
    token: reviewerToken,
    body: { decision: 'approved' },
  });
  assert.equal(reviewed.status, 200, 'approve requirement');
  return (await reviewed.json()).requirement;
}

test('migration 0011, roster roles, requirement gate, proposal inputs, validation and project boundary', async () => {
  ctx.owner = await register('gen04-owner@example.test', 'Owner User');
  ctx.dev = await register('gen04-dev@example.test', 'Developer User');
  ctx.sec = await register('gen04-sec@example.test', 'Security User');
  ctx.viewer = await register('gen04-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('gen04-outsider@example.test', 'Outsider User');
  ctx.owner2 = await register('gen04-owner2@example.test', 'Owner Two');

  const wsRes = await api('POST', '/api/workspaces', { token: ctx.owner.token, body: { name: 'Design Lab' } });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['gen04-dev@example.test', 'developer'],
    ['gen04-sec@example.test', 'security_analyst'],
    ['gen04-viewer@example.test', 'viewer'],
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
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'genesis_designs'",
  );
  assert.equal(table.rowCount, 1, 'genesis_designs must exist');
  const triggers = await pool.query(
    "SELECT tgname FROM pg_trigger WHERE tgrelid = 'genesis_designs'::regclass AND NOT tgisinternal",
  );
  const triggerNames = triggers.rows.map((r) => r.tgname);
  assert.ok(triggerNames.includes('genesis_designs_guard'));
  assert.ok(triggerNames.includes('genesis_designs_set_updated_at'));
  const indexes = await pool.query("SELECT indexname FROM pg_indexes WHERE tablename = 'genesis_designs'");
  assert.ok(indexes.rows.some((r) => r.indexname === 'genesis_designs_one_approved'));
  const constraint = await pool.query(
    "SELECT conname FROM pg_constraint WHERE conname = 'genesis_requirements_project_id_key'",
  );
  assert.equal(constraint.rowCount, 1, 'requirement project link constraint must exist');
  const constraints = await pool.query(
    "SELECT conname FROM pg_constraint WHERE conrelid = 'genesis_designs'::regclass AND contype = 'c'",
  );
  assert.ok(constraints.rows.length >= 5, 'design checks must exist');

  const roster = await api('POST', `/api/workspaces/${ctx.ws.id}/genesis/roster/install`, {
    token: ctx.owner.token,
    body: {},
  });
  assert.equal(roster.status, 201);
  const rosterBody = (await roster.json()).roster;
  assert.deepEqual(rosterBody.roles, ['product_manager', 'business_analyst', 'system_architect', 'database_architect', 'frontend_engineer', 'backend_engineer', 'ai_engineer', 'data_engineer', 'devops_engineer', 'cloud_engineer', 'security_engineer', 'qa_engineer', 'performance_engineer', 'code_reviewer', 'documentation_engineer', 'ceo_coordinator', 'project_manager', 'release_manager']);
  assert.deepEqual(rosterBody.created, ['product-manager', 'business-analyst', 'system-architect', 'database-architect', 'frontend-engineer', 'backend-engineer', 'ai-engineer', 'data-engineer', 'devops-engineer', 'cloud-engineer', 'security-engineer', 'qa-engineer', 'performance-engineer', 'code-reviewer', 'documentation-engineer', 'ceo-coordinator', 'project-manager', 'release-manager']);
  const sa = rosterBody.agents.find((a) => a.slug === 'system-architect');
  const da = rosterBody.agents.find((a) => a.slug === 'database-architect');
  assert.equal(sa.role, 'System Architect');
  assert.deepEqual(sa.capabilities, ['architecture.design']);
  assert.equal(da.role, 'Database Architect');
  assert.deepEqual(da.capabilities, ['database.design']);

  ctx.p1 = await createProject(ctx.owner.token, 'Shop API', 'Build a shop API. Track orders.');
  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects/${ctx.p1.id}/designs`;

  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('POST', base, { body: { kind: 'architecture' } })).status, 401);
  assert.equal((await api('GET', base, { token: ctx.outsider.token })).status, 404);
  assert.equal((await api('GET', base, { token: ctx.sec.token })).status, 403);
  assert.equal((await api('POST', base, { token: ctx.viewer.token, body: { kind: 'architecture' } })).status, 403);
  const empty = await api('GET', base, { token: ctx.viewer.token });
  assert.equal(empty.status, 200);
  assert.deepEqual(await empty.json(), { designs: [] });
  const emptyApproved = await api('GET', `${base}/approved`, { token: ctx.viewer.token });
  assert.equal(emptyApproved.status, 200);
  assert.deepEqual(await emptyApproved.json(), { designs: [] });

  // No approved requirements version yet: creating a design is blocked.
  for (const token of [ctx.owner.token, ctx.dev.token]) {
    const blocked = await api('POST', base, { token, body: { kind: 'architecture' } });
    assert.equal(blocked.status, 409);
    assert.deepEqual(await blocked.json(), { error: 'requirement_not_approved' });
  }
  const noRows = await pool.query('SELECT count(*)::int AS n FROM genesis_designs WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(noRows.rows[0].n, 0, 'blocked creation must not store designs');

  const reqV1 = await approveRequirement(ctx.p1.id, ctx.dev.token, ctx.owner.token);
  ctx.p1Req = reqV1;

  const arch = await api('POST', base, { token: ctx.dev.token, body: { kind: 'architecture' } });
  assert.equal(arch.status, 201);
  const a1 = (await arch.json()).design;
  assert.equal(a1.kind, 'architecture');
  assert.equal(a1.version, 1);
  assert.equal(a1.status, 'DRAFT');
  assert.equal(a1.requirementId, reqV1.id);
  assert.equal(a1.requirementVersion, 1);
  assert.equal(a1.analysisMode, 'deterministic');
  assert.equal(a1.proposal.role, 'system_architect');
  assert.equal(a1.proposal.mode, 'deterministic');
  assert.deepEqual(a1.proposal.components.map((c) => c.name), ['Application', 'Node.js', 'PostgreSQL']);
  assert.equal(a1.proposal.components[0].responsibility, 'Build a shop API.');
  assert.equal(a1.proposal.components[0].technology, 'Node.js, PostgreSQL');
  assert.deepEqual(a1.proposal.dependencies.map((d) => d.to), ['Node.js', 'PostgreSQL']);
  assert.equal(a1.proposal.decisions.length, 2);
  assert.ok(a1.proposal.assumptions.includes('Stack preference: Node.js, PostgreSQL'));
  assert.ok(a1.proposal.unresolvedQuestions.includes('Which interfaces and data flows connect the components?'));
  assert.ok(a1.proposal.unresolvedQuestions.includes('Which non-functional requirements constrain the architecture?'));
  assert.equal(a1.submittedAt, null);
  assert.equal(a1.reviewedAt, null);
  assert.equal(a1.createdByUserId, ctx.dev.id);
  assert.ok(a1.correlationId);

  const db = await api('POST', base, { token: ctx.owner.token, body: { kind: 'database' } });
  assert.equal(db.status, 201);
  const d1 = (await db.json()).design;
  assert.equal(d1.kind, 'database');
  assert.equal(d1.version, 1);
  assert.equal(d1.requirementId, reqV1.id);
  assert.equal(d1.proposal.role, 'database_architect');
  assert.deepEqual(d1.proposal.entities, []);
  assert.deepEqual(d1.proposal.relationships, []);
  assert.deepEqual(d1.proposal.queryPatterns, []);
  assert.equal(d1.proposal.integrityRules.length, 2);
  assert.ok(d1.proposal.assumptions.includes('Database engine from stack preference: PostgreSQL'));
  assert.ok(d1.proposal.unresolvedQuestions.includes('Which entities and fields does the data model need?'));

  const archLlm = validArchitecture();
  const dbLlm = validDatabase();
  const arch2Res = await api('POST', base, {
    token: ctx.owner.token,
    body: { kind: 'architecture', architectureProposal: archLlm },
  });
  assert.equal(arch2Res.status, 201);
  const a2 = (await arch2Res.json()).design;
  assert.equal(a2.version, 2);
  assert.equal(a2.analysisMode, 'llm');
  assert.deepEqual(a2.proposal, archLlm);
  const db2Res = await api('POST', base, {
    token: ctx.owner.token,
    body: { kind: 'database', databaseProposal: dbLlm },
  });
  assert.equal(db2Res.status, 201);
  const d2 = (await db2Res.json()).design;
  assert.equal(d2.version, 2);
  assert.equal(d2.analysisMode, 'llm');
  assert.deepEqual(d2.proposal, dbLlm);
  ctx.stored = { a2, d2 };
  const stored = await pool.query(
    'SELECT kind, version, status, analysis_mode, proposal, requirement_version FROM genesis_designs WHERE id = $1',
    [a2.id],
  );
  assert.equal(stored.rows[0].analysis_mode, 'llm');
  assert.equal(stored.rows[0].status, 'DRAFT');
  assert.equal(stored.rows[0].requirement_version, 1);
  assert.deepEqual(stored.rows[0].proposal, archLlm);

  for (const body of [
    {},
    { kind: 'frontend' },
    { kind: 'architecture', extra: true },
    { kind: 'architecture', databaseProposal: dbLlm },
    { kind: 'database', architectureProposal: archLlm },
    { kind: 'architecture', architectureProposal: validArchitecture({ role: 'database_architect' }) },
    { kind: 'architecture', architectureProposal: validArchitecture({ components: [] }) },
    { kind: 'database', databaseProposal: validDatabase({ role: 'system_architect' }) },
    { kind: 'database', databaseProposal: validDatabase({ relationships: [{ from: 'A', to: 'B' }] }) },
    { kind: 'database', databaseProposal: 'not-an-object' },
  ]) {
    const bad = await api('POST', base, { token: ctx.owner.token, body });
    assert.equal(bad.status, 400, JSON.stringify(body).slice(0, 80));
    assert.deepEqual(await bad.json(), { error: 'invalid_design_proposal' });
  }
  const count = await pool.query('SELECT count(*)::int AS n FROM genesis_designs WHERE workspace_id = $1', [ctx.ws.id]);
  assert.equal(count.rows[0].n, 4, 'invalid designs must not create rows');

  assert.equal((await api('GET', `${base}?kind=ui`, { token: ctx.viewer.token })).status, 400);
  assert.deepEqual(await (await api('GET', `${base}?kind=ui`, { token: ctx.viewer.token })).json(), { error: 'invalid_kind' });
  assert.equal((await api('GET', `${base}?status=PUBLISHED`, { token: ctx.viewer.token })).status, 400);
  assert.equal((await api('GET', `${base}/approved?kind=ui`, { token: ctx.viewer.token })).status, 400);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/genesis/projects/bad-id/designs`, { token: ctx.viewer.token })).status, 404);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/genesis/projects/${MISSING_ID}/designs`, { token: ctx.viewer.token })).status, 404);
  assert.equal((await api('GET', `${base}/${MISSING_ID}`, { token: ctx.viewer.token })).status, 404);
  assert.equal((await api('GET', `${base}/bad-id`, { token: ctx.viewer.token })).status, 404);
  assert.deepEqual(await (await api('GET', `${base}/${MISSING_ID}`, { token: ctx.viewer.token })).json(), { error: 'design_not_found' });

  const listArch = await api('GET', `${base}?kind=architecture`, { token: ctx.viewer.token });
  assert.equal(listArch.status, 200);
  assert.deepEqual((await listArch.json()).designs.map((d) => d.version), [2, 1]);
  const listDraft = await api('GET', `${base}?status=DRAFT`, { token: ctx.viewer.token });
  assert.deepEqual((await listDraft.json()).designs.map((d) => d.kind + d.version).sort(), [
    'architecture1',
    'architecture2',
    'database1',
    'database2',
  ]);

  // Archived projects stay readable but take no design writes.
  const archivedProject = await createProject(ctx.owner.token, 'Archived Design', 'Old scope.');
  const archivedReq = await approveRequirement(archivedProject.id, ctx.dev.token, ctx.owner.token);
  const archivedBase = `/api/workspaces/${ctx.ws.id}/genesis/projects/${archivedProject.id}/designs`;
  const archivedDraft = await api('POST', archivedBase, {
    token: ctx.owner.token,
    body: { kind: 'architecture', architectureProposal: archLlm },
  });
  assert.equal(archivedDraft.status, 201);
  const archivedDraftId = (await archivedDraft.json()).design.id;
  const archivedRes = await api('POST', `/api/workspaces/${ctx.ws.id}/genesis/projects/${archivedProject.id}/archive`, {
    token: ctx.owner.token,
  });
  assert.equal(archivedRes.status, 200);
  const blockedCreate = await api('POST', archivedBase, { token: ctx.owner.token, body: { kind: 'database' } });
  assert.equal(blockedCreate.status, 409);
  assert.deepEqual(await blockedCreate.json(), { error: 'project_archived' });
  for (const [suffix, body] of [
    [`/${archivedDraftId}/submit`, {}],
    [`/${archivedDraftId}/review`, { decision: 'approved' }],
  ]) {
    const res = await api('POST', archivedBase + suffix, { token: ctx.owner.token, body });
    assert.equal(res.status, 409, suffix);
    assert.deepEqual(await res.json(), { error: 'project_archived' });
  }
  assert.equal((await api('GET', archivedBase, { token: ctx.viewer.token })).status, 200);
  ctx.archivedReq = archivedReq;

  // Project boundary: a project from another workspace is invisible.
  const otherCreated = await api('POST', `/api/workspaces/${ws2.id}/genesis/projects`, {
    token: ctx.owner2.token,
    body: { name: 'Other Project', objective: 'Other objective.' },
  });
  assert.equal(otherCreated.status, 201);
  ctx.otherProject = (await otherCreated.json()).project;
  const cross = await api('GET', `/api/workspaces/${ctx.ws.id}/genesis/projects/${ctx.otherProject.id}/designs`, {
    token: ctx.owner.token,
  });
  assert.equal(cross.status, 404);
  assert.deepEqual(await cross.json(), { error: 'project_not_found' });
  const outsider2 = await api('GET', base, { token: ctx.owner2.token });
  assert.equal(outsider2.status, 404);
  assert.deepEqual(await outsider2.json(), { error: 'workspace_not_found' });
});

test('design review flow: submit, approve, reject, supersede, DB guards and content-free audit', async () => {
  const project = await createProject(ctx.owner.token, 'Flow Design', 'Sell products online.');
  const reqV1 = await approveRequirement(project.id, ctx.dev.token, ctx.owner.token);
  const base = `/api/workspaces/${ctx.ws.id}/genesis/projects/${project.id}/designs`;
  const ownerToken = ctx.owner.token;
  const devToken = ctx.dev.token;

  const a1Res = await api('POST', base, { token: devToken, body: { kind: 'architecture' } });
  assert.equal(a1Res.status, 201);
  const a1 = (await a1Res.json()).design;
  assert.equal(a1.version, 1);

  assert.equal((await api('GET', `${base}/${a1.id}`, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('POST', `${base}/${a1.id}/submit`, { token: ctx.viewer.token, body: {} })).status, 403);
  assert.equal((await api('POST', `${base}/${a1.id}/submit`, { token: ctx.owner2.token, body: {} })).status, 404);

  const submitted = await api('POST', `${base}/${a1.id}/submit`, { token: devToken, body: {} });
  assert.equal(submitted.status, 200);
  const submittedBody = (await submitted.json()).design;
  assert.equal(submittedBody.status, 'IN_REVIEW');
  assert.ok(submittedBody.submittedAt);
  assert.equal((await api('POST', `${base}/${a1.id}/submit`, { token: devToken, body: {} })).status, 409);
  assert.deepEqual(
    await (await api('POST', `${base}/${a1.id}/submit`, { token: devToken, body: {} })).json(),
    { error: 'design_not_submittable' },
  );
  assert.deepEqual(
    await (await api('POST', `${base}/${a1.id}/submit`, { token: devToken, body: { note: 'x' } })).json(),
    { error: 'invalid_design_proposal' },
  );

  for (const body of [
    {},
    { decision: 'approve' },
    { decision: 'rejected', extra: 1 },
    { decision: 'approved', note: 'x'.repeat(1001) },
    { decision: 'approved', note: 'line\nbreak' },
  ]) {
    const bad = await api('POST', `${base}/${a1.id}/review`, { token: ownerToken, body });
    assert.equal(bad.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await bad.json(), { error: 'invalid_review_decision' });
  }
  const missingReview = await api('POST', `${base}/${MISSING_ID}/review`, {
    token: ownerToken,
    body: { decision: 'approved' },
  });
  assert.equal(missingReview.status, 404);
  assert.deepEqual(await missingReview.json(), { error: 'design_not_found' });

  const rejected = await api('POST', `${base}/${a1.id}/review`, {
    token: ownerToken,
    body: { decision: 'rejected', note: ' MARKER-NOTE missing scope. ' },
  });
  assert.equal(rejected.status, 200);
  const rejectedBody = (await rejected.json()).design;
  assert.equal(rejectedBody.status, 'REJECTED');
  assert.equal(rejectedBody.reviewNote, 'MARKER-NOTE missing scope.');
  assert.equal(rejectedBody.reviewedByUserId, ctx.owner.id);
  assert.ok(rejectedBody.reviewedAt);
  assert.equal((await api('POST', `${base}/${a1.id}/review`, { token: ownerToken, body: { decision: 'approved' } })).status, 409);

  const a2Res = await api('POST', base, { token: ownerToken, body: { kind: 'architecture' } });
  assert.equal(a2Res.status, 201);
  const a2 = (await a2Res.json()).design;
  assert.equal(a2.version, 2);
  assert.equal((await api('POST', `${base}/${a2.id}/submit`, { token: devToken, body: {} })).status, 200);
  const approvedA2 = await api('POST', `${base}/${a2.id}/review`, {
    token: ownerToken,
    body: { decision: 'approved', note: 'Looks good.' },
  });
  assert.equal(approvedA2.status, 200);
  assert.equal((await approvedA2.json()).design.status, 'APPROVED');

  const d1Res = await api('POST', base, {
    token: devToken,
    body: { kind: 'database', databaseProposal: validDatabase() },
  });
  assert.equal(d1Res.status, 201);
  const d1 = (await d1Res.json()).design;
  assert.equal(d1.version, 1);
  assert.equal((await api('POST', `${base}/${d1.id}/submit`, { token: devToken, body: {} })).status, 200);
  const approvedD1 = await api('POST', `${base}/${d1.id}/review`, { token: devToken, body: { decision: 'approved' } });
  assert.equal(approvedD1.status, 200);
  assert.equal((await approvedD1.json()).design.status, 'APPROVED');

  const archLlm = validArchitecture({ summary: 'MARKER-SUMMARY shop architecture.' });
  const a3Res = await api('POST', base, {
    token: devToken,
    body: { kind: 'architecture', architectureProposal: archLlm },
  });
  assert.equal(a3Res.status, 201);
  const a3 = (await a3Res.json()).design;
  assert.equal(a3.version, 3);
  assert.equal((await api('POST', `${base}/${a3.id}/submit`, { token: devToken, body: {} })).status, 200);
  const approvedA3 = await api('POST', `${base}/${a3.id}/review`, { token: ownerToken, body: { decision: 'approved' } });
  assert.equal(approvedA3.status, 200);
  assert.equal((await approvedA3.json()).design.status, 'APPROVED');

  const rows = await pool.query(
    `SELECT id, kind, version, status, reviewed_by_user_id FROM genesis_designs
     WHERE project_id = $1 ORDER BY kind, version`,
    [project.id],
  );
  assert.deepEqual(rows.rows.map((r) => [r.kind, r.version, r.status]), [
    ['architecture', 1, 'REJECTED'],
    ['architecture', 2, 'SUPERSEDED'],
    ['architecture', 3, 'APPROVED'],
    ['database', 1, 'APPROVED'],
  ]);
  const approvedArchRows = rows.rows.filter((r) => r.kind === 'architecture' && r.status === 'APPROVED');
  assert.equal(approvedArchRows.length, 1);
  assert.equal(approvedArchRows[0].id, a3.id);
  assert.equal(rows.rows.find((r) => r.id === d1.id).reviewed_by_user_id, ctx.dev.id);

  const approvedList = await api('GET', `${base}/approved`, { token: ctx.viewer.token });
  assert.equal(approvedList.status, 200);
  assert.deepEqual(
    (await approvedList.json()).designs.map((d) => [d.kind, d.version]).sort(),
    [
      ['architecture', 3],
      ['database', 1],
    ],
  );
  const approvedArch = await api('GET', `${base}/approved?kind=architecture`, { token: ctx.viewer.token });
  assert.deepEqual((await approvedArch.json()).designs.map((d) => d.version), [3]);

  // A newer approved requirements version becomes the link for new design proposals.
  const reqV2 = await approveRequirement(project.id, ctx.owner.token, ctx.owner.token);
  assert.equal(reqV2.version, 2);
  assert.notEqual(reqV2.id, reqV1.id);
  const a5Res = await api('POST', base, { token: devToken, body: { kind: 'architecture' } });
  assert.equal(a5Res.status, 201);
  const a5 = (await a5Res.json()).design;
  assert.equal(a5.version, 4);
  assert.equal(a5.requirementId, reqV2.id);
  assert.equal(a5.requirementVersion, 2);

  const a4 = a5;
  const d2Res = await api('POST', base, { token: devToken, body: { kind: 'database' } });
  assert.equal(d2Res.status, 201);
  const d2 = (await d2Res.json()).design;
  assert.equal(d2.version, 2);
  assert.equal((await api('POST', `${base}/${d2.id}/submit`, { token: devToken, body: {} })).status, 200);

  const allRows = await pool.query(
    'SELECT id, kind, version, status FROM genesis_designs WHERE project_id = $1 ORDER BY kind, version',
    [project.id],
  );
  const byId = new Map(allRows.rows.map((r) => [r.id, r]));

  const audit = await pool.query(
    `SELECT action, outcome, resource_type, division, metadata::text AS metadata
     FROM audit_events
     WHERE workspace_id = $1 AND action LIKE 'designs.%' ORDER BY created_at, id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audit.rows.map((r) => `${r.action}:${r.outcome}`));
  for (const expected of ['designs.create:ok', 'designs.submit:ok', 'designs.review:ok']) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  assert.ok(audit.rows.some((r) => r.outcome === 'denied'));
  assert.ok(audit.rows.every((r) => r.resource_type === 'designs'));
  assert.ok(audit.rows.every((r) => r.division === 'genesis'));
  const metadata = audit.rows.map((r) => r.metadata).join(' ');
  for (const marker of [
    'MARKER',
    'shop architecture',
    'Sell products online',
    'List products',
    'Looks good',
    'Which queue is allowed',
    'Serve the shop catalogue',
    'catalogue product',
  ]) {
    assert.equal(metadata.includes(marker), false, `audit metadata must not contain ${marker}`);
  }
  const projectReviews = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'designs.review' AND outcome = 'ok' AND metadata->>'projectId' = $2
     ORDER BY created_at, id`,
    [ctx.ws.id, project.id],
  );
  const archReviews = new Map(
    projectReviews.rows
      .map((r) => r.metadata)
      .filter((m) => m.kind === 'architecture')
      .map((m) => [m.version, m]),
  );
  assert.equal(archReviews.get(1).decision, 'rejected');
  assert.deepEqual(archReviews.get(1).supersededVersions, []);
  assert.equal(archReviews.get(2).decision, 'approved');
  assert.deepEqual(archReviews.get(2).supersededVersions, []);
  assert.equal(archReviews.get(3).decision, 'approved');
  assert.deepEqual(archReviews.get(3).supersededVersions, [2]);
  const dbReviewAudit = projectReviews.rows
    .map((r) => r.metadata)
    .find((m) => m.kind === 'database');
  assert.equal(dbReviewAudit.decision, 'approved');
  assert.deepEqual(dbReviewAudit.supersededVersions, []);

  // Direct SQL guards: content is fixed after DRAFT, decisions are final, one APPROVED per kind.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SAVEPOINT tamper_content');
    await assert.rejects(
      () => client.query("UPDATE genesis_designs SET summary = 'tamper' WHERE id = $1", [a1.id]),
      /immutable after draft/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_content');
    await client.query('SAVEPOINT tamper_rejected');
    await assert.rejects(
      () => client.query("UPDATE genesis_designs SET status = 'APPROVED' WHERE id = $1", [a1.id]),
      /decision is final/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_rejected');
    await client.query('SAVEPOINT tamper_superseded');
    await assert.rejects(
      () => client.query("UPDATE genesis_designs SET status = 'APPROVED' WHERE id = $1", [a2.id]),
      /decision is final/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_superseded');
    await client.query('SAVEPOINT tamper_identity');
    await assert.rejects(
      () => client.query('UPDATE genesis_designs SET version = 99 WHERE id = $1', [a3.id]),
      /identity is immutable/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_identity');
    await client.query('SAVEPOINT tamper_stage');
    await assert.rejects(
      () => client.query("UPDATE genesis_designs SET status = 'APPROVED' WHERE id = $1", [a4.id]),
      /status transition is not allowed/,
    );
    await client.query('ROLLBACK TO SAVEPOINT tamper_stage');
    await client.query('SAVEPOINT duplicate_version');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_designs
             (workspace_id, project_id, requirement_id, requirement_version, kind, version,
              analysis_mode, summary, proposal, correlation_id, created_by_user_id)
           VALUES ($1, $2, $3, 2, 'architecture', 1, 'deterministic', 'Duplicate.', $4::jsonb, 'corr-dup', $5)`,
          [
            ctx.ws.id,
            project.id,
            reqV2.id,
            JSON.stringify({
              contractVersion: '1.0',
              role: 'system_architect',
              mode: 'deterministic',
              summary: 'Duplicate.',
            }),
            ctx.dev.id,
          ],
        ),
      (err) => err.code === '23505',
    );
    await client.query('ROLLBACK TO SAVEPOINT duplicate_version');
    await client.query('SAVEPOINT second_approved');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_designs
             (workspace_id, project_id, requirement_id, requirement_version, kind, version, status,
              analysis_mode, summary, proposal, correlation_id, created_by_user_id, submitted_at,
              reviewed_by_user_id, reviewed_at)
           VALUES ($1, $2, $3, 2, 'architecture', 50, 'APPROVED', 'deterministic', 'Second approved.',
             $4::jsonb, 'corr-approved', $5, now(), $6, now())`,
          [
            ctx.ws.id,
            project.id,
            reqV2.id,
            JSON.stringify({
              contractVersion: '1.0',
              role: 'system_architect',
              mode: 'deterministic',
              summary: 'Second approved.',
            }),
            ctx.dev.id,
            ctx.owner.id,
          ],
        ),
      (err) => err.code === '23505' && err.constraint === 'genesis_designs_one_approved',
    );
    await client.query('ROLLBACK TO SAVEPOINT second_approved');
    await client.query('SAVEPOINT cross_project');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_designs
             (workspace_id, project_id, requirement_id, requirement_version, kind, version,
              analysis_mode, summary, proposal, correlation_id, created_by_user_id)
           VALUES ($1, $2, $3, 1, 'architecture', 60, 'deterministic', 'Cross project.', $4::jsonb, 'corr-cross', $5)`,
          [
            ctx.ws.id,
            project.id,
            ctx.p1Req.id,
            JSON.stringify({
              contractVersion: '1.0',
              role: 'system_architect',
              mode: 'deterministic',
              summary: 'Cross project.',
            }),
            ctx.dev.id,
          ],
        ),
      (err) => err.code === '23503',
    );
    await client.query('ROLLBACK TO SAVEPOINT cross_project');
    await client.query('SAVEPOINT kind_mismatch');
    await assert.rejects(
      () =>
        client.query(
          `INSERT INTO genesis_designs
             (workspace_id, project_id, requirement_id, requirement_version, kind, version,
              analysis_mode, summary, proposal, correlation_id, created_by_user_id)
           VALUES ($1, $2, $3, 2, 'database', 70, 'deterministic', 'Kind mismatch.', $4::jsonb, 'corr-kind', $5)`,
          [
            ctx.ws.id,
            project.id,
            reqV2.id,
            JSON.stringify({
              contractVersion: '1.0',
              role: 'system_architect',
              mode: 'deterministic',
              summary: 'Kind mismatch.',
            }),
            ctx.dev.id,
          ],
        ),
      (err) => err.code === '23514',
    );
    await client.query('ROLLBACK TO SAVEPOINT kind_mismatch');
    await client.query('ROLLBACK');
  } finally {
    client.release();
  }

  // Archived project: reads stay, writes are blocked.
  const archived = await api('POST', `/api/workspaces/${ctx.ws.id}/genesis/projects/${project.id}/archive`, {
    token: ownerToken,
  });
  assert.equal(archived.status, 200);
  assert.equal((await api('GET', base, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('GET', `${base}/approved`, { token: ctx.viewer.token })).status, 200);
  const archivedCreate = await api('POST', base, { token: ownerToken, body: { kind: 'architecture' } });
  assert.equal(archivedCreate.status, 409);
  assert.deepEqual(await archivedCreate.json(), { error: 'project_archived' });
  for (const [id, suffix, body] of [
    [a4.id, '/submit', {}],
    [d2.id, '/review', { decision: 'approved' }],
  ]) {
    const res = await api('POST', `${base}/${id}${suffix}`, { token: ownerToken, body });
    assert.equal(res.status, 409, suffix);
    assert.deepEqual(await res.json(), { error: 'project_archived' });
  }
  assert.equal(byId.get(a4.id).status, 'DRAFT');
  assert.equal(byId.get(d2.id).status, 'IN_REVIEW');
});
