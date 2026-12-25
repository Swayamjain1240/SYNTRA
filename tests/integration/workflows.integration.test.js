// Integration test for CORE-09 orchestration, workflow engine and scoped memory.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:workflows
// Uses a scratch database (syntra_workflows_test), created and dropped by this test.
// The local syntra database is not changed. The Python runtime is faked in-process.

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
import { createRunService, createRunStore } from '../../apps/api/src/runs/index.js';
import { createWorkflowService, createWorkflowStore } from '../../apps/api/src/workflows/index.js';
import { createWorkflowEngineStore, createWorkflowEngine } from '../../apps/api/src/workflows/index.js';
import { createMemoryService, createMemoryStore } from '../../apps/api/src/memory/index.js';
import {
  createJobStore,
  createJobWorker,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
  createWorkflowTickHandler,
} from '../../apps/api/src/jobs/index.js';

const SCRATCH_DB = 'syntra_workflows_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;
let workflowStore;
let engine;
let worker;
const runtimeState = { calls: [], handler: null };
const runtimeClient = {
  async executeAgentTask(task) {
    runtimeState.calls.push(task);
    return runtimeState.handler(task);
  },
};
const ctx = {};

function validResult(task, overrides = {}) {
  return {
    contractVersion: task.contractVersion,
    taskId: task.taskId,
    workspaceId: task.workspaceId,
    agentId: task.agentId,
    status: 'SUCCEEDED',
    summary: `Completed ${task.metadata?.taskKey ?? 'task'}.`,
    outputs: [{ name: 'summary', kind: 'text', summary: task.objective }],
    artifacts: [],
    metadata: { runtime: 'ai-runtime', modelCalled: false, toolCalled: false },
    ...overrides,
  };
}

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
  const runsStore = createRunStore(pool);
  const jobStore = createJobStore(pool);
  const runService = createRunService({ store: runsStore, jobMaxAttempts: 2 });
  workflowStore = createWorkflowStore(pool);
  const engineStore = createWorkflowEngineStore(pool);
  const memoryStore = createMemoryStore(pool);
  const workflowService = createWorkflowService({ store: workflowStore });
  const memoryService = createMemoryService({ store: memoryStore });
  engine = createWorkflowEngine({
    workflowStore,
    engineStore,
    memoryStore,
    jobStore,
    jobMaxAttempts: 2,
    retryDelayMs: 0,
  });
  const app = createApp(config, {
    authService,
    workspaceService,
    agentService,
    runService,
    workflowService,
    memoryService,
  });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  worker = createJobWorker({
    store: jobStore,
    handlers: {
      'agent.run': createAgentRunHandler({
        runsStore,
        runtimeClient,
        onRunFinished: (run) => engine.scheduleForRun(run),
      }),
      'workflow.tick': createWorkflowTickHandler({ workflowEngine: engine }),
    },
    queues: ['genesis', 'aegis'],
    workerId: 'workflows-test-worker',
    leaseMs: 30000,
    backoff: { baseDelayMs: 0, maxDelayMs: 0 },
    onDeadLetter: createAgentRunDeadLetterHandler({
      runsStore,
      onRunFinished: (run) => engine.scheduleForRun(run),
    }),
    logger: { error() {} },
  });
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

function agentPayload(division, slug, capabilities) {
  return {
    name: `${division} agent`,
    slug,
    division,
    role: 'Workflow Agent',
    description: 'Handles workflow tasks.',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities,
    modelPolicy: { taskClass: 'analysis', allowedProviders: [], maxTokens: 4000 },
    toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec'] },
    changelog: 'Initial version',
  };
}

async function createWorkflow(token, body) {
  const res = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows`, { token, body });
  return { res, body: await res.json() };
}

async function planAndStart(token, workflowId, plan) {
  const planned = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows/${workflowId}/plan`, {
    token,
    body: plan,
  });
  assert.equal(planned.status, 200, 'plan workflow');
  const started = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows/${workflowId}/start`, {
    token,
  });
  return { planned, started };
}

async function drain(maxSteps = 60) {
  for (let step = 0; step < maxSteps; step += 1) {
    const result = await worker.runOnce();
    if (!result.worked) return step;
  }
  throw new Error('worker did not drain');
}

test('migration 0007, workflow roles, validation, planning and approval rejection', async () => {
  ctx.owner = await register('c09-owner@example.test', 'Owner User');
  ctx.dev = await register('c09-dev@example.test', 'Developer User');
  ctx.sec = await register('c09-sec@example.test', 'Security User');
  ctx.viewer = await register('c09-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('c09-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Workflow Lab' },
  });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['c09-dev@example.test', 'developer'],
    ['c09-sec@example.test', 'security_analyst'],
    ['c09-viewer@example.test', 'viewer'],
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
  const names = tables.rows.map((r) => r.table_name);
  for (const expected of [
    'workflows',
    'workflow_tasks',
    'workflow_task_dependencies',
    'workflow_approvals',
    'workflow_checkpoints',
    'memory_records',
  ]) {
    assert.ok(names.includes(expected), `missing table ${expected}`);
  }

  const genesisCaps = ['project.planning', 'code.implementation', 'quality.verification'];
  const aegisCaps = ['scope.authorization', 'threat.analysis', 'security.reporting'];
  for (const [division, slug, caps] of [
    ['genesis', 'genesis-worker', genesisCaps],
    ['aegis', 'aegis-worker', aegisCaps],
  ]) {
    const created = await api('POST', `/api/workspaces/${ctx.ws.id}/agents`, {
      token: ctx.owner.token,
      body: agentPayload(division, slug, caps),
    });
    assert.equal(created.status, 201);
    const agent = (await created.json()).agent;
    const active = await api('PATCH', `/api/workspaces/${ctx.ws.id}/agents/${agent.id}/status`, {
      token: ctx.owner.token,
      body: { lifecycleState: 'active' },
    });
    assert.equal(active.status, 200);
    ctx[division === 'genesis' ? 'genesisAgent' : 'aegisAgent'] = agent;
  }

  const base = `/api/workspaces/${ctx.ws.id}/workflows`;
  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('GET', base, { token: ctx.outsider.token })).status, 404);

  const created = await createWorkflow(ctx.owner.token, {
    division: 'genesis',
    title: ' Build the API ',
    objective: ' Build a local-first API. ',
    maxParallelTasks: 2,
    idempotencyKey: 'wf-key-1',
  });
  assert.equal(created.res.status, 201);
  ctx.wf = created.body.workflow;
  assert.equal(ctx.wf.status, 'DRAFT');
  assert.equal(ctx.wf.title, 'Build the API');
  assert.equal(ctx.wf.maxParallelTasks, 2);
  const replay = await createWorkflow(ctx.owner.token, {
    division: 'genesis',
    title: 'Build the API',
    objective: 'Build a local-first API.',
    idempotencyKey: 'wf-key-1',
  });
  assert.equal(replay.res.status, 200);
  assert.equal(replay.body.workflow.id, ctx.wf.id);

  for (const [body, status, code] of [
    [{ division: 'core', title: 'A', objective: 'B' }, 400, 'invalid_division'],
    [{ division: 'genesis', title: '', objective: 'B' }, 400, 'invalid_title'],
    [{ division: 'genesis', title: 'A', objective: '' }, 400, 'invalid_objective'],
    [{ division: 'genesis', title: 'A', objective: 'B', maxParallelTasks: 99 }, 400, 'invalid_max_parallel_tasks'],
    [{ division: 'genesis', title: 'A', objective: 'B', idempotencyKey: 'bad key!' }, 400, 'invalid_idempotency_key'],
    [{ division: 'aegis', title: 'A', objective: 'B' }, 403, 'forbidden'],
  ]) {
    const res = await createWorkflow(ctx.dev.token, body);
    assert.equal(res.res.status, status, JSON.stringify(body));
    assert.deepEqual(res.body, { error: code });
  }
  assert.equal((await createWorkflow(ctx.viewer.token, { division: 'genesis', title: 'A', objective: 'B' })).res.status, 403);

  const aegisWf = await createWorkflow(ctx.sec.token, { division: 'aegis', title: 'Assess', objective: 'Assess scope.' });
  assert.equal(aegisWf.res.status, 201);
  ctx.aegisWf = aegisWf.body.workflow;
  assert.equal((await createWorkflow(ctx.sec.token, { division: 'genesis', title: 'A', objective: 'B' })).res.status, 403);
  assert.equal((await createWorkflow(ctx.dev.token, { division: 'genesis', title: 'Dev WF', objective: 'Do dev work.' })).res.status, 201);

  const devList = await api('GET', base, { token: ctx.dev.token });
  assert.equal(devList.status, 200);
  const devWorkflows = (await devList.json()).workflows;
  assert.ok(devWorkflows.length >= 2);
  assert.ok(devWorkflows.every((w) => w.division === 'genesis'));
  assert.equal((await api('GET', `${base}?division=aegis`, { token: ctx.dev.token })).status, 403);
  assert.equal((await api('GET', `${base}/${ctx.aegisWf.id}`, { token: ctx.dev.token })).status, 403);
  assert.equal((await api('GET', `${base}/${ctx.aegisWf.id}`, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('GET', `${base}/${ctx.wf.id}`, { token: ctx.viewer.token })).status, 200);

  assert.equal((await api('POST', `${base}/${ctx.wf.id}/plan`, {
    token: ctx.dev.token,
    body: { unknown: true },
  })).status, 400);
  const cycle = await api('POST', `${base}/${ctx.wf.id}/plan`, {
    token: ctx.dev.token,
    body: {
      requireApproval: false,
      tasks: [
        { key: 'a', title: 'A', capability: 'project.planning', dependsOn: ['b'] },
        { key: 'b', title: 'B', capability: 'code.implementation', dependsOn: ['a'] },
      ],
    },
  });
  assert.equal(cycle.status, 400);
  assert.deepEqual(await cycle.json(), { error: 'plan_cycle' });

  const planned = await api('POST', `${base}/${ctx.wf.id}/plan`, { token: ctx.dev.token, body: {} });
  assert.equal(planned.status, 200);
  const plannedBody = (await planned.json()).workflow;
  assert.equal(plannedBody.status, 'AWAITING_APPROVAL');
  assert.equal(plannedBody.tasks.length, 3);
  assert.deepEqual(plannedBody.tasks.map((t) => t.taskKey), ['requirements', 'implementation', 'verification']);
  assert.equal(plannedBody.tasks[0].agentId, ctx.genesisAgent.id);
  assert.equal(plannedBody.approvals.length, 1);
  assert.equal(plannedBody.approvals[0].status, 'PENDING');
  assert.deepEqual(plannedBody.checkpoints.map((c) => c.label), ['planned']);
  assert.equal((await api('POST', `${base}/${ctx.wf.id}/start`, { token: ctx.dev.token })).status, 409);
  assert.equal((await api('POST', `${base}/${ctx.wf.id}/plan`, { token: ctx.dev.token, body: {} })).status, 409);

  const rejectWf = await createWorkflow(ctx.owner.token, { division: 'genesis', title: 'Reject me', objective: 'Test rejection.' });
  const rejectPlan = await api('POST', `${base}/${rejectWf.body.workflow.id}/plan`, {
    token: ctx.owner.token,
    body: {},
  });
  assert.equal(rejectPlan.status, 200);
  const rejectApproval = (await rejectPlan.json()).workflow.approvals[0];
  const rejected = await api(
    'POST',
    `${base}/${rejectWf.body.workflow.id}/approvals/${rejectApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'rejected', note: 'Not now.' } },
  );
  assert.equal(rejected.status, 200);
  const rejectedBody = (await rejected.json()).workflow;
  assert.equal(rejectedBody.status, 'CANCELLED');
  assert.ok(rejectedBody.tasks.every((t) => t.status === 'CANCELLED'));
  assert.equal((await api(
    'POST',
    `${base}/${rejectWf.body.workflow.id}/approvals/${rejectApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'approved' } },
  )).status, 409);
  await assert.rejects(
    () => pool.query("UPDATE workflow_approvals SET status = 'PENDING' WHERE id = $1", [rejectApproval.id]),
    /final/,
  );
  await assert.rejects(
    () => pool.query("UPDATE workflow_checkpoints SET label = 'tamper' WHERE workflow_id = $1", [ctx.wf.id]),
    /append-only/,
  );
  await assert.rejects(
    () => pool.query('DELETE FROM workflow_checkpoints WHERE workflow_id = $1', [ctx.wf.id]),
    /append-only/,
  );
});

test('approval starts the workflow; worker completes DAG and injects scoped memory', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const token = ctx.dev.token;
  const base = `/api/workspaces/${ctx.ws.id}/workflows`;

  const memory = await api('POST', `/api/workspaces/${ctx.ws.id}/memory`, {
    token,
    body: {
      division: 'genesis',
      workflowId: ctx.wf.id,
      key: 'architecture',
      kind: 'fact',
      content: 'Use vanilla JavaScript and PostgreSQL.',
    },
  });
  assert.equal(memory.status, 201);
  await pool.query(
    `INSERT INTO memory_records (workspace_id, division, workflow_id, key, content, expires_at)
     VALUES ($1, 'genesis', $2, 'expired-note', 'Old secret.', now() - interval '1 minute')`,
    [ctx.ws.id, ctx.wf.id],
  );

  const approvalId = (await (await api('GET', `${base}/${ctx.wf.id}`, { token })).json()).workflow.approvals[0].id;
  const approved = await api('POST', `${base}/${ctx.wf.id}/approvals/${approvalId}/decision`, {
    token,
    body: { decision: 'approved' },
  });
  assert.equal(approved.status, 200);
  const running = (await approved.json()).workflow;
  assert.equal(running.status, 'RUNNING');
  assert.equal(running.approvals[0].status, 'APPROVED');
  assert.equal(running.tasks[0].status, 'READY');
  assert.equal(running.tasks[1].status, 'PENDING');

  await drain();
  const done = (await (await api('GET', `${base}/${ctx.wf.id}`, { token: ctx.viewer.token })).json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.ok(done.tasks.every((t) => t.status === 'SUCCEEDED'));
  assert.ok(done.tasks.every((t) => t.attemptCount === 1 && t.runId));
  assert.ok(done.finishedAt);
  const labels = done.checkpoints.map((c) => c.label);
  for (const expected of ['planned', 'approval_approved', 'verifying', 'completed']) {
    assert.ok(labels.includes(expected), `missing checkpoint ${expected}`);
  }
  assert.equal(runtimeState.calls.length, 3);
  assert.deepEqual(runtimeState.calls.map((c) => c.metadata.taskKey), ['requirements', 'implementation', 'verification']);
  const implInputs = runtimeState.calls[1].inputs.map((i) => i.name);
  assert.ok(implInputs.includes('workflow_objective'));
  assert.ok(implInputs.includes('memory.architecture'));
  assert.equal(implInputs.includes('memory.expired-note'), false, 'expired memory must not be injected');
  assert.ok(implInputs.includes('dependency.requirements'));
  assert.equal(runtimeState.calls[0].workflowId, ctx.wf.id);
  assert.equal(runtimeState.calls[0].division, 'genesis');

  const runs = await pool.query(
    `SELECT id, task_id, task, status, idempotency_key FROM agent_runs
     WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY created_at, id`,
    [ctx.ws.id, ctx.wf.id],
  );
  assert.equal(runs.rowCount, 3);
  assert.ok(runs.rows.every((r) => r.status === 'SUCCEEDED'));
  for (const run of runs.rows) {
    assert.equal(run.idempotency_key, `wf:${ctx.wf.id}:${run.task_id}:1`);
    assert.equal(run.task.workflowId, ctx.wf.id);
  }
  const taskRows = await pool.query(
    'SELECT id, run_id FROM workflow_tasks WHERE workspace_id = $1 AND workflow_id = $2',
    [ctx.ws.id, ctx.wf.id],
  );
  for (const row of taskRows.rows) assert.ok(runs.rows.some((r) => r.id === row.run_id));

  const audits = await pool.query(
    `SELECT action, outcome, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND action LIKE 'workflow.%' ORDER BY id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audits.rows.map((a) => `${a.action}:${a.outcome}`));
  for (const expected of [
    'workflow.create:ok',
    'workflow.plan:ok',
    'workflow.approval:ok',
    'workflow.task_dispatch:ok',
    'workflow.task_complete:ok',
    'workflow.complete:ok',
  ]) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  const allMeta = audits.rows.map((a) => a.metadata).join(' ');
  assert.equal(allMeta.includes('PostgreSQL'), false, 'audit metadata must not contain memory content');
  assert.equal(allMeta.includes('Not now.'), false, 'audit metadata must not contain approval notes');
});

test('parallel cap and dependency order limit safe concurrent dispatch', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const token = ctx.owner.token;
  const base = `/api/workspaces/${ctx.ws.id}/workflows`;
  const wf = (await createWorkflow(token, {
    division: 'genesis',
    title: 'Parallel cap',
    objective: 'Run tasks with a cap of one.',
    maxParallelTasks: 1,
  })).body.workflow;

  const plan = {
    requireApproval: false,
    tasks: [
      { key: 'a', title: 'Task A', capability: 'project.planning' },
      { key: 'b', title: 'Task B', capability: 'code.implementation' },
      { key: 'c', title: 'Task C', capability: 'quality.verification', dependsOn: ['a', 'b'] },
    ],
  };
  const { started } = await planAndStart(token, wf.id, plan);
  assert.equal(started.status, 200);
  assert.equal((await started.json()).workflow.status, 'RUNNING');
  const firstTick = await worker.runOnce();
  assert.equal(firstTick.outcome, 'succeeded');
  let detail = (await (await api('GET', `${base}/${wf.id}`, { token })).json()).workflow;
  const statusOf = (w) => Object.fromEntries(w.tasks.map((t) => [t.taskKey, t.status]));
  assert.deepEqual(statusOf(detail), { a: 'RUNNING', b: 'READY', c: 'PENDING' });
  assert.equal(runtimeState.calls.length, 0, 'no runtime calls before agent run jobs are consumed');

  await drain();
  detail = (await (await api('GET', `${base}/${wf.id}`, { token })).json()).workflow;
  assert.equal(detail.status, 'COMPLETED');
  assert.deepEqual(runtimeState.calls.map((c) => c.metadata.taskKey), ['a', 'b', 'c']);
  const cInputs = runtimeState.calls[2].inputs.map((i) => i.name);
  assert.ok(cInputs.includes('dependency.a'));
  assert.ok(cInputs.includes('dependency.b'));
  const dispatchAudits = await pool.query(
    `SELECT metadata FROM audit_events
     WHERE workspace_id = $1 AND action = 'workflow.task_dispatch' AND resource_id = $2 ORDER BY id`,
    [ctx.ws.id, wf.id],
  );
  assert.equal(dispatchAudits.rowCount, 3);
  assert.deepEqual(
    dispatchAudits.rows.map((r) => r.metadata.taskKey).sort(),
    ['a', 'b', 'c'],
  );
});

test('memory API enforces division scope, workflow scope, uniqueness and expiry', async () => {
  const token = ctx.dev.token;
  const secToken = ctx.sec.token;
  const base = `/api/workspaces/${ctx.ws.id}/memory`;
  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('GET', `${base}?division=genesis`, { token: ctx.outsider.token })).status, 404);

  const shared = await api('POST', base, {
    token,
    body: { division: 'genesis', key: 'shared-rule', kind: 'note', content: 'Keep modules small.', metadata: { source: 'plan' } },
  });
  assert.equal(shared.status, 201);
  const sharedBody = (await shared.json()).memory;
  assert.equal(sharedBody.scope, 'division');
  assert.equal(sharedBody.workflowId, null);

  const scoped = await api('POST', base, {
    token,
    body: { division: 'genesis', workflowId: ctx.wf.id, key: 'wf-note', content: 'Workflow context.' },
  });
  assert.equal(scoped.status, 201);
  assert.equal((await scoped.json()).memory.scope, 'workflow');

  const duplicate = await api('POST', base, {
    token,
    body: { division: 'genesis', key: 'shared-rule', content: 'Duplicate.' },
  });
  assert.equal(duplicate.status, 409);
  assert.deepEqual(await duplicate.json(), { error: 'memory_key_taken' });

  const expiresAt = new Date(Date.now() + 60000).toISOString();
  const expiring = await api('POST', base, {
    token,
    body: { division: 'genesis', key: 'soon-gone', content: 'Temporary note.', expiresAt },
  });
  assert.equal(expiring.status, 201);
  await pool.query(
    `INSERT INTO memory_records (workspace_id, division, key, content, expires_at)
     VALUES ($1, 'genesis', 'already-gone', 'Expired note.', now() - interval '1 minute')`,
    [ctx.ws.id],
  );

  const allGenesis = await api('GET', `${base}?division=genesis`, { token });
  assert.equal(allGenesis.status, 200);
  const genesisKeys = (await allGenesis.json()).memory.map((m) => m.key);
  assert.ok(genesisKeys.includes('shared-rule'));
  assert.ok(genesisKeys.includes('soon-gone'));
  assert.equal(genesisKeys.includes('already-gone'), false);
  assert.equal(genesisKeys.includes('wf-note'), false, 'division listing hides workflow-scoped records');

  const forWorkflow = await api('GET', `${base}?division=genesis&workflowId=${ctx.wf.id}`, { token });
  const workflowKeys = (await forWorkflow.json()).memory.map((m) => m.key);
  assert.ok(workflowKeys.includes('wf-note'));
  assert.ok(workflowKeys.includes('shared-rule'));
  assert.ok(workflowKeys.includes('architecture'));

  const searched = await api(
    'GET',
    `${base}?division=genesis&workflowId=${ctx.wf.id}&q=PostgreSQL&kind=fact`,
    { token },
  );
  assert.equal(searched.status, 200);
  assert.ok((await searched.json()).memory.some((m) => m.key === 'architecture'));
  const limited = await api('GET', `${base}?division=genesis&limit=1`, { token });
  assert.equal((await limited.json()).memory.length, 1);
  for (const [query, status, code] of [
    ['', 400, 'invalid_division'],
    ['?division=core', 400, 'invalid_division'],
    ['?division=genesis&kind=secret', 400, 'invalid_kind'],
    ['?division=genesis&limit=0', 400, 'invalid_limit'],
    [`?division=genesis&workflowId=${ctx.aegisWf.id}`, 404, 'workflow_not_found'],
  ]) {
    const res = await api('GET', `${base}${query}`, { token });
    assert.equal(res.status, status, query);
    assert.deepEqual(await res.json(), { error: code });
  }

  const aegisMemory = await api('POST', base, {
    token: secToken,
    body: { division: 'aegis', key: 'aegis-note', content: 'Authorized scope only.' },
  });
  assert.equal(aegisMemory.status, 201);
  assert.equal((await api('GET', `${base}?division=aegis`, { token })).status, 403);
  assert.equal((await api('GET', `${base}?division=genesis`, { token: secToken })).status, 403);
  assert.equal((await api('GET', `${base}?division=aegis`, { token: ctx.viewer.token })).status, 200);
  assert.equal((await api('POST', base, {
    token: ctx.viewer.token,
    body: { division: 'genesis', key: 'viewer-note', content: 'No write.' },
  })).status, 403);
  assert.equal((await api('POST', base, {
    token,
    body: { division: 'aegis', key: 'wrong-division', content: 'No.' },
  })).status, 403);
  assert.equal((await api('POST', base, {
    token,
    body: { division: 'genesis', workflowId: ctx.aegisWf.id, key: 'wrong-wf', content: 'No.' },
  })).status, 404);

  const audits = await pool.query(
    `SELECT action, outcome, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND action LIKE 'memory.%' ORDER BY id`,
    [ctx.ws.id],
  );
  const pairs = new Set(audits.rows.map((a) => `${a.action}:${a.outcome}`));
  for (const expected of ['memory.create:ok', 'memory.read:ok', 'memory.create:denied', 'memory.access:denied']) {
    assert.ok(pairs.has(expected), `missing audit ${expected}`);
  }
  const allMeta = audits.rows.map((a) => a.metadata).join(' ');
  for (const content of ['Keep modules small', 'Authorized scope', 'PostgreSQL']) {
    assert.equal(allMeta.includes(content), false, 'audit metadata must not contain memory content');
  }
});

test('task retry succeeds within max attempts and failing tasks fail the workflow', async () => {
  const token = ctx.owner.token;
  const base = `/api/workspaces/${ctx.ws.id}/workflows`;
  runtimeState.calls = [];
  let attemptOne = true;
  runtimeState.handler = async (task) => {
    if (attemptOne) {
      attemptOne = false;
      return validResult(task, {
        status: 'FAILED',
        summary: 'First attempt failed.',
        error: { code: 'task_failed', message: 'Transient failure.' },
      });
    }
    return validResult(task);
  };

  const retryWf = (await createWorkflow(token, {
    division: 'genesis',
    title: 'Retry workflow',
    objective: 'Retry one task.',
  })).body.workflow;
  await planAndStart(token, retryWf.id, {
    requireApproval: false,
    tasks: [{ key: 'only', title: 'Only task', capability: 'project.planning', maxAttempts: 2 }],
  });
  await drain();
  const retried = (await (await api('GET', `${base}/${retryWf.id}`, { token })).json()).workflow;
  assert.equal(retried.status, 'COMPLETED');
  assert.equal(retried.tasks[0].attemptCount, 2);
  assert.equal(runtimeState.calls.length, 2);
  const retryRuns = await pool.query(
    `SELECT idempotency_key FROM agent_runs WHERE workflow_id = $1 ORDER BY idempotency_key`,
    [retryWf.id],
  );
  assert.equal(retryRuns.rowCount, 2);
  assert.ok(retryRuns.rows.some((r) => r.idempotency_key.endsWith(':1')));
  assert.ok(retryRuns.rows.some((r) => r.idempotency_key.endsWith(':2')));
  assert.equal((await api('POST', `${base}/${retryWf.id}/cancel`, { token })).status, 409);

  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task, {
    status: 'FAILED',
    summary: 'Always fails.',
    error: { code: 'task_failed', message: 'Permanent failure.' },
  });
  const failWf = (await createWorkflow(token, {
    division: 'genesis',
    title: 'Failing workflow',
    objective: 'Fail after one attempt.',
  })).body.workflow;
  await planAndStart(token, failWf.id, {
    requireApproval: false,
    tasks: [
      { key: 'first', title: 'First task', capability: 'project.planning', maxAttempts: 1 },
      { key: 'second', title: 'Second task', capability: 'code.implementation', dependsOn: ['first'] },
    ],
  });
  await drain();
  const failed = (await (await api('GET', `${base}/${failWf.id}`, { token })).json()).workflow;
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.error.code, 'task_failed');
  assert.equal(failed.tasks[0].status, 'FAILED');
  assert.equal(failed.tasks[1].status, 'CANCELLED');
  assert.ok(failed.checkpoints.some((c) => c.label === 'workflow_failed'));
  assert.equal(runtimeState.calls.length, 1);

  const audits = await pool.query(
    `SELECT action, outcome, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND resource_id = ANY($2::text[])`,
    [ctx.ws.id, [retryWf.id, failWf.id]],
  );
  assert.ok(audits.rows.some((a) => a.action === 'workflow.failed' && a.outcome === 'error'));
  assert.ok(audits.rows.some((a) => a.action === 'workflow.task_retry'));
  const failureMeta = audits.rows.filter((a) => a.action === 'workflow.failed').map((a) => a.metadata).join(' ');
  assert.equal(failureMeta.includes('Permanent failure'), false);
});

test('pause, resume, cancel and full failure path keep persisted state consistent', async () => {
  const token = ctx.owner.token;
  const base = `/api/workspaces/${ctx.ws.id}/workflows`;
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);

  const wf = (await createWorkflow(token, {
    division: 'genesis',
    title: 'Pause and resume',
    objective: 'Pause before work starts.',
  })).body.workflow;
  await planAndStart(token, wf.id, { requireApproval: false });
  const paused = await api('POST', `${base}/${wf.id}/pause`, { token });
  assert.equal(paused.status, 200);
  assert.equal((await paused.json()).workflow.status, 'PAUSED');
  await drain();
  assert.equal(runtimeState.calls.length, 0, 'paused workflow must not dispatch tasks');
  const detail = (await (await api('GET', `${base}/${wf.id}`, { token })).json()).workflow;
  assert.equal(detail.tasks[0].status, 'READY');
  assert.equal((await api('POST', `${base}/${wf.id}/start`, { token })).status, 409);

  const resumed = await api('POST', `${base}/${wf.id}/resume`, { token });
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json()).workflow.status, 'RUNNING');
  await drain();
  const done = (await (await api('GET', `${base}/${wf.id}`, { token })).json()).workflow;
  assert.equal(done.status, 'COMPLETED');
  assert.ok(done.checkpoints.some((c) => c.label === 'paused'));
  assert.ok(done.checkpoints.some((c) => c.label === 'resumed'));

  runtimeState.calls = [];
  const cancelWf = (await createWorkflow(token, {
    division: 'genesis',
    title: 'Cancel me',
    objective: 'Cancel dispatched work.',
    maxParallelTasks: 2,
  })).body.workflow;
  await planAndStart(token, cancelWf.id, {
    requireApproval: false,
    tasks: [
      { key: 'a', title: 'Task A', capability: 'project.planning' },
      { key: 'b', title: 'Task B', capability: 'code.implementation' },
    ],
  });
  const tick = await worker.runOnce();
  assert.equal(tick.outcome, 'succeeded');
  const dispatched = (await (await api('GET', `${base}/${cancelWf.id}`, { token })).json()).workflow;
  assert.ok(dispatched.tasks.every((t) => t.status === 'RUNNING'));
  const cancelled = await api('POST', `${base}/${cancelWf.id}/cancel`, { token });
  assert.equal(cancelled.status, 200);
  const cancelledBody = (await cancelled.json()).workflow;
  assert.equal(cancelledBody.status, 'CANCELLED');
  assert.ok(cancelledBody.tasks.every((t) => t.status === 'CANCELLED'));
  const cancelledRuns = await pool.query(
    `SELECT status FROM agent_runs WHERE workflow_id = $1`,
    [cancelWf.id],
  );
  assert.ok(cancelledRuns.rows.every((r) => r.status === 'CANCELLED'));
  const cancelledJobs = await pool.query(
    `SELECT job_type, status FROM background_jobs
     WHERE workspace_id = $1 AND (
       payload->>'workflowId' = $2::text
       OR payload->>'runId' IN (
         SELECT run_id::text FROM workflow_tasks WHERE workflow_id = $2::uuid AND run_id IS NOT NULL
       )
     )`,
    [ctx.ws.id, cancelWf.id],
  );
  const agentJobs = cancelledJobs.rows.filter((j) => j.job_type === 'agent.run');
  assert.equal(agentJobs.length, 2);
  assert.ok(agentJobs.every((j) => j.status === 'cancelled'));
  assert.ok(cancelledJobs.rows.every((j) => !['pending', 'running'].includes(j.status)));
  await drain();
  assert.equal(runtimeState.calls.length, 0, 'cancelled runs must not reach the runtime');

  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const timedOutWf = (await createWorkflow(token, {
    division: 'genesis',
    title: 'Reconcile timeout',
    objective: 'Reconcile an external timeout.',
  })).body.workflow;
  await planAndStart(token, timedOutWf.id, {
    requireApproval: false,
    tasks: [{ key: 'only', title: 'Only task', capability: 'project.planning', maxAttempts: 1 }],
  });
  const first = await worker.runOnce();
  assert.equal(first.outcome, 'succeeded');
  const running = (await (await api('GET', `${base}/${timedOutWf.id}`, { token })).json()).workflow;
  const runId = running.tasks[0].runId;
  await pool.query(
    `UPDATE agent_runs SET status = 'TIMED_OUT', error_code = 'runtime_timeout', finished_at = now() WHERE id = $1`,
    [runId],
  );
  await engine.tick(timedOutWf.id);
  const reconciled = (await (await api('GET', `${base}/${timedOutWf.id}`, { token })).json()).workflow;
  assert.equal(reconciled.status, 'FAILED');
  assert.equal(reconciled.tasks[0].status, 'FAILED');
  assert.equal(reconciled.tasks[0].error.code, 'runtime_timeout');

  const denied = await api('GET', `${base}/${cancelWf.id}`, { token: ctx.outsider.token });
  assert.equal(denied.status, 404);
});
