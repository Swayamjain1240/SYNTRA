// Integration test for CORE-10 Command Center, observability, notifications and core integration.
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:command-center
// Uses a scratch database (syntra_command_center_test), created and dropped by this test.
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
import { createUsageService, createUsageStore } from '../../apps/api/src/usage/index.js';
import {
  createWorkflowService,
  createWorkflowStore,
  createWorkflowEngineStore,
  createWorkflowEngine,
} from '../../apps/api/src/workflows/index.js';
import { createMemoryService, createMemoryStore } from '../../apps/api/src/memory/index.js';
import {
  createNotificationService,
  createNotificationStore,
} from '../../apps/api/src/notifications/index.js';
import { createCommandService, createCommandStore } from '../../apps/api/src/commands/index.js';
import {
  createInvestigationService,
  createInvestigationStore,
} from '../../apps/api/src/aegis/index.js';
import {
  createObservabilityService,
  createObservabilityStore,
  createRequestMetrics,
} from '../../apps/api/src/observability/index.js';
import {
  createJobStore,
  createJobWorker,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
  createWorkflowTickHandler,
} from '../../apps/api/src/jobs/index.js';

const SCRATCH_DB = 'syntra_command_center_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;
let worker;
let usageStore;
let notificationStore;
let notificationService;
let engine;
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
    summary: `Completed ${task.division}:${task.metadata?.taskKey ?? 'task'}.`,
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
  const agentStore = createAgentStore(pool);
  const agentService = createAgentService({ store: agentStore });
  const runsStore = createRunStore(pool);
  const jobStore = createJobStore(pool);
  const runService = createRunService({ store: runsStore, jobMaxAttempts: 2 });
  usageStore = createUsageStore(pool);
  const usageLimits = { workspaceDailyRequests: 500, workflowDailyRequests: 100 };
  const usageService = createUsageService({ store: usageStore, limits: usageLimits });
  notificationStore = createNotificationStore(pool);
  notificationService = createNotificationService({
    store: notificationStore,
    usageStore,
    limits: usageLimits,
  });
  const workflowStore = createWorkflowStore(pool);
  const engineStore = createWorkflowEngineStore(pool);
  const memoryStore = createMemoryStore(pool);
  const workflowService = createWorkflowService({ store: workflowStore, notificationService });
  const investigationService = createInvestigationService({
    store: createInvestigationStore(pool),
    agentStore,
    workflowService,
  });
  const memoryService = createMemoryService({ store: memoryStore });
  const commandService = createCommandService({
    store: createCommandStore(pool),
    notificationService,
  });
  const requestMetrics = createRequestMetrics();
  const observabilityService = createObservabilityService({
    store: createObservabilityStore(pool),
    usageService,
    notificationService,
    requestMetrics,
  });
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
    usageService,
    workflowService,
    memoryService,
    commandService,
    investigationService,
    notificationService,
    observabilityService,
    requestMetrics,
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
        usageService,
        onRunFinished: (run) => engine.scheduleForRun(run),
        onUsageRecorded: (run) => notificationService.checkQuotaAlerts(run),
      }),
      'workflow.tick': createWorkflowTickHandler({ workflowEngine: engine, notificationService }),
    },
    queues: ['genesis', 'aegis'],
    workerId: 'command-center-test-worker',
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
    role: 'Command Agent',
    description: 'Handles command workflows.',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities,
    modelPolicy: { taskClass: 'analysis', allowedProviders: [], maxTokens: 4000 },
    toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec'] },
    changelog: 'Initial version',
  };
}

async function drain(maxSteps = 160) {
  for (let step = 0; step < maxSteps; step += 1) {
    const result = await worker.runOnce();
    if (!result.worked) return step;
  }
  throw new Error('worker did not drain');
}

test('migration 0008, Command Center classification, plan gates, handoff boundary and rejection', async () => {
  ctx.owner = await register('c10-owner@example.test', 'Owner User');
  ctx.dev = await register('c10-dev@example.test', 'Developer User');
  ctx.sec = await register('c10-sec@example.test', 'Security User');
  ctx.viewer = await register('c10-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('c10-outsider@example.test', 'Outsider User');

  const wsRes = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Command Lab' },
  });
  assert.equal(wsRes.status, 201);
  ctx.ws = (await wsRes.json()).workspace;
  for (const [email, role] of [
    ['c10-dev@example.test', 'developer'],
    ['c10-sec@example.test', 'security_analyst'],
    ['c10-viewer@example.test', 'viewer'],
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
  for (const expected of ['command_requests', 'command_workflows', 'command_approvals', 'notifications']) {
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

  const base = `/api/workspaces/${ctx.ws.id}/commands`;
  assert.equal((await api('GET', base)).status, 401);
  assert.equal((await api('GET', base, { token: ctx.outsider.token })).status, 404);
  assert.equal((await api('GET', base, { token: ctx.viewer.token })).status, 200);

  const forbidden = await api('POST', base, {
    token: ctx.viewer.token,
    body: { title: 'Build', objective: 'Build an API.' },
  });
  assert.equal(forbidden.status, 403);
  const devCombined = await api('POST', base, {
    token: ctx.dev.token,
    body: { title: 'Build and assess', objective: 'Build an app and perform a security assessment.' },
  });
  assert.equal(devCombined.status, 403);
  assert.deepEqual(await devCombined.json(), { error: 'forbidden' });
  const devAegis = await api('POST', base, {
    token: ctx.dev.token,
    body: { title: 'Assess', objective: 'Analyze incident logs.', divisions: ['aegis'] },
  });
  assert.equal(devAegis.status, 403);
  const devGenesis = await api('POST', base, {
    token: ctx.dev.token,
    body: { title: 'Build helper', objective: 'Build a local CLI tool.' },
  });
  assert.equal(devGenesis.status, 201);
  ctx.devCommand = (await devGenesis.json()).command;
  assert.deepEqual(ctx.devCommand.classification.divisions, ['genesis']);
  assert.equal(ctx.devCommand.status, 'DRAFT');

  const created = await api('POST', base, {
    token: ctx.owner.token,
    body: {
      title: 'Build and assess',
      objective: 'Build an application with internal-roadmap-phrase and perform a security assessment.',
      idempotencyKey: 'cmd-key-1',
    },
  });
  assert.equal(created.status, 201);
  ctx.command = (await created.json()).command;
  assert.equal(ctx.command.status, 'DRAFT');
  assert.deepEqual(ctx.command.classification.divisions, ['genesis', 'aegis']);
  assert.equal(ctx.command.classification.source, 'classifier');
  const replay = await api('POST', base, {
    token: ctx.owner.token,
    body: { title: 'Build and assess', objective: 'Build an application and perform a security assessment.', idempotencyKey: 'cmd-key-1' },
  });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).command.id, ctx.command.id);

  for (const [body, code] of [
    [{ title: '', objective: 'Build.' }, 'invalid_title'],
    [{ title: 'A', objective: '' }, 'invalid_objective'],
    [{ title: 'A', objective: 'Build.', divisions: ['core'] }, 'invalid_divisions'],
    [{ title: 'A', objective: 'Build.', idempotencyKey: 'bad key!' }, 'invalid_idempotency_key'],
  ]) {
    const res = await api('POST', base, { token: ctx.owner.token, body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(await res.json(), { error: code });
  }

  // AEGIS command requires an explicit handoff; GENESIS-only must not send one.
  assert.equal((await api('POST', `${base}/${ctx.devCommand.id}/plan`, {
    token: ctx.dev.token, body: { handoff: { target: 't', scope: 's' } },
  })).status, 400);
  const noHandoff = await api('POST', `${base}/${ctx.command.id}/plan`, {
    token: ctx.owner.token, body: {},
  });
  assert.equal(noHandoff.status, 400);
  assert.deepEqual(await noHandoff.json(), { error: 'invalid_handoff' });
  for (const handoff of [
    { target: '', scope: 's' },
    { target: 'https://app.example.test', scope: '', artifactRefs: [] },
    { target: 'https://app.example.test', scope: 'ok', extra: true },
  ]) {
    const bad = await api('POST', `${base}/${ctx.command.id}/plan`, {
      token: ctx.owner.token, body: { handoff },
    });
    assert.equal(bad.status, 400, JSON.stringify(handoff));
    assert.deepEqual(await bad.json(), { error: 'invalid_handoff' });
  }

  const handoff = {
    target: 'https://staging.example.test',
    scope: 'Authorized staging assessment only.',
    artifactRefs: ['artifact://genesis/build-report'],
  };
  const planned = await api('POST', `${base}/${ctx.command.id}/plan`, {
    token: ctx.owner.token, body: { handoff },
  });
  assert.equal(planned.status, 200);
  const plannedBody = (await planned.json()).command;
  assert.equal(plannedBody.status, 'AWAITING_APPROVAL');
  assert.deepEqual(plannedBody.approvals.map((a) => a.gate), ['command_plan', 'aegis_handoff']);
  assert.ok(plannedBody.approvals.every((a) => a.status === 'PENDING'));
  assert.deepEqual(plannedBody.workflows.map((w) => [w.division, w.status]), [
    ['genesis', 'PLANNED'],
    ['aegis', 'PLANNED'],
  ]);
  ctx.planned = plannedBody;
  assert.equal((await api('POST', `${base}/${ctx.command.id}/plan`, {
    token: ctx.owner.token, body: { handoff },
  })).status, 409);

  const workflowRows = await pool.query(
    `SELECT id, division, status, objective, correlation_id FROM workflows
     WHERE workspace_id = $1 AND id = ANY($2::uuid[]) ORDER BY division`,
    [ctx.ws.id, plannedBody.workflows.map((w) => w.id)],
  );
  assert.equal(workflowRows.rowCount, 2);
  const aegisRow = workflowRows.rows.find((r) => r.division === 'aegis');
  const genesisRow = workflowRows.rows.find((r) => r.division === 'genesis');
  assert.ok(aegisRow.objective.includes('https://staging.example.test'));
  assert.ok(aegisRow.objective.includes('Authorized staging assessment only.'));
  assert.ok(aegisRow.objective.includes('artifact://genesis/build-report'));
  assert.equal(aegisRow.objective.includes('internal-roadmap-phrase'), false, 'AEGIS must not receive the GENESIS objective');
  assert.ok(genesisRow.objective.includes('internal-roadmap-phrase'));
  assert.equal(aegisRow.correlation_id, ctx.command.correlationId);
  assert.equal(genesisRow.correlation_id, ctx.command.correlationId);

  const taskCounts = await pool.query(
    `SELECT workflow_id, count(*)::int AS n FROM workflow_tasks
     WHERE workspace_id = $1 AND workflow_id = ANY($2::uuid[]) GROUP BY workflow_id`,
    [ctx.ws.id, [aegisRow.id, genesisRow.id]],
  );
  assert.equal(taskCounts.rowCount, 2);
  assert.ok(taskCounts.rows.every((r) => r.n === 3));

  // Plan approval notices are deduplicated per gate and go only to eligible approvers.
  const ownerNotices = await pool.query(
    `SELECT kind, dedupe_key, payload, count(*)::int AS n FROM notifications
     WHERE workspace_id = $1 AND user_id = $2 AND kind LIKE 'command.%'
     GROUP BY kind, dedupe_key, payload ORDER BY kind`,
    [ctx.ws.id, ctx.owner.id],
  );
  assert.deepEqual(ownerNotices.rows.map((r) => r.kind), [
    'command.approval_required',
    'command.handoff_required',
  ]);
  assert.ok(ownerNotices.rows.every((r) => r.n === 1));
  const devCommandNotices = await pool.query(
    `SELECT count(*)::int AS n FROM notifications
     WHERE workspace_id = $1 AND user_id = $2 AND kind LIKE 'command.%'`,
    [ctx.ws.id, ctx.dev.id],
  );
  assert.equal(devCommandNotices.rows[0].n, 0);
  const noticeText = ownerNotices.rows.map((r) => JSON.stringify(r.payload)).join(' ');
  assert.equal(noticeText.includes('internal-roadmap-phrase'), false);
  assert.equal(noticeText.includes('staging.example.test'), false);

  // Workflow plan approval notice reaches GENESIS managers (owner and developer).
  const devWf = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows`, {
    token: ctx.dev.token,
    body: { division: 'genesis', title: 'Dev workflow', objective: 'Build the helper module.' },
  });
  assert.equal(devWf.status, 201);
  const devWfId = (await devWf.json()).workflow.id;
  const devPlan = await api('POST', `/api/workspaces/${ctx.ws.id}/workflows/${devWfId}/plan`, {
    token: ctx.dev.token, body: {},
  });
  assert.equal(devPlan.status, 200);
  const wfNotices = await pool.query(
    `SELECT user_id, kind, dedupe_key FROM notifications
     WHERE workspace_id = $1 AND dedupe_key = $2 ORDER BY user_id`,
    [ctx.ws.id, `workflow_approval:${devWfId}`],
  );
  assert.equal(wfNotices.rowCount, 2);
  assert.ok(wfNotices.rows.every((r) => r.kind === 'workflow.approval_required'));
  assert.deepEqual(
    wfNotices.rows.map((r) => r.user_id).sort(),
    [ctx.owner.id, ctx.dev.id].sort(),
  );
  assert.equal((await api('POST', `/api/workspaces/${ctx.ws.id}/workflows/${devWfId}/cancel`, {
    token: ctx.dev.token,
  })).status, 200);

  // Rejection path: approve one gate, reject the handoff, everything cancels.
  const second = await api('POST', base, {
    token: ctx.owner.token,
    body: { title: 'Reject me', objective: 'Build an app and assess security.' },
  });
  assert.equal(second.status, 201);
  ctx.rejectCommand = (await second.json()).command;
  const rejectPlan = await api('POST', `${base}/${ctx.rejectCommand.id}/plan`, {
    token: ctx.owner.token, body: { handoff },
  });
  assert.equal(rejectPlan.status, 200);
  const rejectBody = (await rejectPlan.json()).command;
  const planApproval = rejectBody.approvals.find((a) => a.gate === 'command_plan');
  const handoffApproval = rejectBody.approvals.find((a) => a.gate === 'aegis_handoff');
  const approveOne = await api(
    'POST',
    `${base}/${ctx.rejectCommand.id}/approvals/${planApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'approved' } },
  );
  assert.equal(approveOne.status, 200);
  const afterOne = (await approveOne.json()).command;
  assert.equal(afterOne.status, 'AWAITING_APPROVAL');
  assert.ok(afterOne.workflows.every((w) => w.status === 'PLANNED'));

  const rejected = await api(
    'POST',
    `${base}/${ctx.rejectCommand.id}/approvals/${handoffApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'rejected', note: 'Private rejection note.' } },
  );
  assert.equal(rejected.status, 200);
  const rejectedBody = (await rejected.json()).command;
  assert.equal(rejectedBody.status, 'CANCELLED');
  assert.equal(rejectedBody.error.code, 'approval_rejected');
  assert.ok(rejectedBody.workflows.every((w) => w.status === 'CANCELLED'));
  assert.equal(rejectedBody.approvals.find((a) => a.gate === 'command_plan').status, 'APPROVED');
  assert.equal(rejectedBody.approvals.find((a) => a.gate === 'aegis_handoff').status, 'REJECTED');
  const rejectedTasks = await pool.query(
    `SELECT status FROM workflow_tasks WHERE workspace_id = $1 AND workflow_id = ANY($2::uuid[])`,
    [ctx.ws.id, rejectedBody.workflows.map((w) => w.id)],
  );
  assert.ok(rejectedTasks.rows.every((r) => r.status === 'CANCELLED'));
  const decided = await api(
    'POST',
    `${base}/${ctx.rejectCommand.id}/approvals/${planApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'approved' } },
  );
  assert.equal(decided.status, 409);
  assert.deepEqual(await decided.json(), { error: 'command_not_awaiting_approval' });
  await assert.rejects(
    () => pool.query("UPDATE command_approvals SET status = 'PENDING' WHERE id = $1", [planApproval.id]),
    /final/,
  );
  const commandAudits = await pool.query(
    `SELECT action, outcome, metadata::text AS metadata FROM audit_events
     WHERE workspace_id = $1 AND action LIKE 'command.%'`,
    [ctx.ws.id],
  );
  const auditText = commandAudits.rows.map((a) => `${a.action}:${a.outcome} ${a.metadata}`).join(' ');
  for (const expected of ['command.create:ok', 'command.plan:ok', 'command.approval:ok']) {
    assert.ok(auditText.includes(expected), `missing audit ${expected}`);
  }
  for (const secret of ['Private rejection note.', 'internal-roadmap-phrase', 'staging.example.test', 'Authorized staging']) {
    assert.equal(auditText.includes(secret), false, `audit metadata must not contain ${secret}`);
  }
  assert.equal((await api('GET', `${base}/${ctx.command.id}`, { token: ctx.dev.token })).status, 403);
});

test('approved command runs both divisions through the worker, aggregates results, traces, audit and inbox', async () => {
  runtimeState.calls = [];
  runtimeState.handler = async (task) => validResult(task);
  const base = `/api/workspaces/${ctx.ws.id}/commands`;
  const detail = async (token = ctx.owner.token) =>
    (await (await api('GET', `${base}/${ctx.command.id}`, { token })).json()).command;

  const planApproval = ctx.planned.approvals.find((a) => a.gate === 'command_plan');
  const handoffApproval = ctx.planned.approvals.find((a) => a.gate === 'aegis_handoff');
  const approvedPlan = await api(
    'POST',
    `${base}/${ctx.command.id}/approvals/${planApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'approved' } },
  );
  assert.equal(approvedPlan.status, 200);
  assert.equal((await approvedPlan.json()).command.status, 'AWAITING_APPROVAL');
  const approvedHandoff = await api(
    'POST',
    `${base}/${ctx.command.id}/approvals/${handoffApproval.id}/decision`,
    { token: ctx.owner.token, body: { decision: 'approved', note: 'Scope approved.' } },
  );
  assert.equal(approvedHandoff.status, 200);
  const running = (await approvedHandoff.json()).command;
  assert.equal(running.status, 'RUNNING');
  assert.equal(running.handoff.target, 'https://staging.example.test');
  assert.ok(running.workflows.every((w) => w.status === 'RUNNING'));
  ctx.command = running;

  const tickJobs = await pool.query(
    `SELECT queue, status FROM background_jobs
     WHERE workspace_id = $1 AND correlation_id = $2 AND job_type = 'workflow.tick'`,
    [ctx.ws.id, running.correlationId],
  );
  assert.equal(tickJobs.rowCount, 2);
  assert.deepEqual(tickJobs.rows.map((j) => j.queue).sort(), ['aegis', 'genesis']);
  assert.ok(tickJobs.rows.every((j) => j.status === 'pending'));

  await drain();
  const done = await detail();
  assert.equal(done.status, 'COMPLETED');
  assert.ok(done.finishedAt);
  assert.ok(done.workflows.every((w) => w.status === 'COMPLETED'));
  assert.equal(done.results.length, 6);
  assert.ok(done.results.some((r) => r.division === 'genesis' && r.summary.startsWith('Completed genesis:')));
  assert.ok(done.results.some((r) => r.division === 'aegis' && r.summary.startsWith('Completed aegis:')));
  assert.equal(runtimeState.calls.length, 6);
  assert.equal(runtimeState.calls.filter((c) => c.division === 'genesis').length, 3);
  assert.equal(runtimeState.calls.filter((c) => c.division === 'aegis').length, 3);
  const aegisCalls = runtimeState.calls.filter((c) => c.division === 'aegis');
  assert.equal(aegisCalls.length, 3);
  assert.ok(aegisCalls.every((c) => c.objective.includes('Authorized target: https://staging.example.test')));
  assert.ok(aegisCalls.some((c) => c.inputs.some((i) => i.description.includes('https://staging.example.test'))));
  assert.equal(
    JSON.stringify(aegisCalls).includes('internal-roadmap-phrase'),
    false,
    'AEGIS runs must not receive the GENESIS objective',
  );

  const completionNotification = await pool.query(
    `SELECT kind, severity, payload FROM notifications
     WHERE workspace_id = $1 AND user_id = $2 AND dedupe_key = $3`,
    [ctx.ws.id, ctx.owner.id, `command_terminal:${ctx.command.id}:COMPLETED`],
  );
  assert.equal(completionNotification.rowCount, 1);
  assert.equal(completionNotification.rows[0].kind, 'command.completed');
  assert.equal(completionNotification.rows[0].payload.commandId, ctx.command.id);
  const workflowNotifications = await pool.query(
    `SELECT dedupe_key FROM notifications
     WHERE workspace_id = $1 AND user_id = $2 AND kind = 'workflow.completed'`,
    [ctx.ws.id, ctx.owner.id],
  );
  assert.equal(workflowNotifications.rowCount, 2);

  const traceBase = `/api/workspaces/${ctx.ws.id}/observability/traces/${ctx.command.correlationId}`;
  const ownerTraceRes = await api('GET', traceBase, { token: ctx.owner.token });
  assert.equal(ownerTraceRes.status, 200);
  const ownerTrace = (await ownerTraceRes.json()).trace;
  assert.equal(ownerTrace.workflows.length, 2);
  assert.equal(ownerTrace.tasks.length, 6);
  assert.equal(ownerTrace.runs.length, 6);
  assert.ok(ownerTrace.jobs.length >= 8);
  assert.ok(ownerTrace.jobs.every((j) => j.status === 'succeeded' || j.status === 'cancelled'));
  assert.equal(ownerTrace.usage.length, 0);
  assert.equal(JSON.stringify(ownerTrace).includes('payload'), false);

  const devTraceRes = await api('GET', traceBase, { token: ctx.dev.token });
  assert.equal(devTraceRes.status, 200);
  const devTrace = (await devTraceRes.json()).trace;
  assert.equal(devTrace.workflows.length, 1);
  assert.equal(devTrace.workflows[0].division, 'genesis');
  assert.equal(devTrace.tasks.length, 3);
  assert.equal(devTrace.runs.length, 3);
  assert.ok(devTrace.jobs.every((j) => j.queue === 'genesis'));

  const viewerTrace = await api('GET', traceBase, { token: ctx.viewer.token });
  assert.equal(viewerTrace.status, 200);
  assert.equal((await viewerTrace.json()).trace.workflows.length, 2);
  assert.equal((await api('GET', traceBase, { token: ctx.outsider.token })).status, 404);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/observability/traces/bad id!`, {
    token: ctx.owner.token,
  })).status, 400);
  const missingTrace = await api('GET', `/api/workspaces/${ctx.ws.id}/observability/traces/corr-missing`, {
    token: ctx.owner.token,
  });
  assert.equal(missingTrace.status, 404);
  assert.deepEqual(await missingTrace.json(), { error: 'trace_not_found' });

  const overviewRes = await api('GET', `/api/workspaces/${ctx.ws.id}/observability/overview`, {
    token: ctx.owner.token,
  });
  assert.equal(overviewRes.status, 200);
  const overview = (await overviewRes.json()).overview;
  assert.ok(overview.workflows.total >= 2);
  assert.ok((overview.workflows.byStatus.COMPLETED ?? 0) >= 2);
  assert.equal(overview.workflows.avgCompletedDurationMs >= 0, true);
  assert.equal(overview.tasks.total >= 6, true);
  assert.equal(overview.runs.total >= 6, true);
  assert.equal(overview.queue.pending, 0);
  assert.equal(overview.queue.staleLeases, 0);
  assert.equal(overview.approvals.pendingCommand, 0);
  assert.ok(overview.approvals.pendingWorkflow >= 0);
  assert.equal(overview.notifications.unread >= 2, true);
  assert.equal(overview.usage.summary.requests, 0);
  assert.equal(overview.api.requests >= 1, true);
  assert.ok(overview.audit.recent.length >= 1);
  assert.equal(overview.commands.total >= 1, true);

  const devOverviewRes = await api('GET', `/api/workspaces/${ctx.ws.id}/observability/overview`, {
    token: ctx.dev.token,
  });
  assert.equal(devOverviewRes.status, 200);
  const devOverview = (await devOverviewRes.json()).overview;
  assert.deepEqual(devOverview.scope.divisions, ['genesis']);
  assert.ok(devOverview.workflows.recent.every((w) => w.division === 'genesis'));
  assert.ok(devOverview.approvals.items.every((item) => item.division === 'genesis' || Array.isArray(item.divisions)));
  assert.equal(devOverview.api.requests >= 1, true);

  const auditRes = await api(
    'GET',
    `/api/workspaces/${ctx.ws.id}/observability/audit?action=command.approval&outcome=ok&limit=10`,
    { token: ctx.owner.token },
  );
  assert.equal(auditRes.status, 200);
  const events = (await auditRes.json()).events;
  assert.ok(events.length >= 2);
  assert.ok(events.every((e) => e.action === 'command.approval' && e.outcome === 'ok'));
  const auditText = JSON.stringify(events);
  assert.equal(auditText.includes('Scope approved.'), false);
  assert.equal(auditText.includes('staging.example.test'), false);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/observability/audit?division=aegis`, {
    token: ctx.dev.token,
  })).status, 403);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/observability/audit?division=aegis`, {
    token: ctx.owner.token,
  })).status, 200);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/observability/audit?action=Bad%20Action`, {
    token: ctx.owner.token,
  })).status, 400);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/observability/overview`)).status, 401);
  assert.equal((await api('GET', `/api/workspaces/${ctx.ws.id}/observability/overview`, {
    token: ctx.outsider.token,
  })).status, 404);

  const inboxRes = await api('GET', `/api/workspaces/${ctx.ws.id}/notifications`, {
    token: ctx.owner.token,
  });
  assert.equal(inboxRes.status, 200);
  const inbox = await inboxRes.json();
  assert.ok(inbox.unreadCount >= 3);
  const first = inbox.notifications.find((n) => !n.readAt);
  assert.ok(first);
  const readRes = await api('POST', `/api/workspaces/${ctx.ws.id}/notifications/${first.id}/read`, {
    token: ctx.owner.token,
  });
  assert.equal(readRes.status, 200);
  assert.ok((await readRes.json()).notification.readAt);
  const unreadOnly = await api('GET', `/api/workspaces/${ctx.ws.id}/notifications?status=unread`, {
    token: ctx.owner.token,
  });
  assert.equal((await unreadOnly.json()).notifications.some((n) => n.id === first.id), false);
  const foreignRead = await api(
    'POST',
    `/api/workspaces/${ctx.ws.id}/notifications/${first.id}/read`,
    { token: ctx.dev.token },
  );
  assert.equal(foreignRead.status, 404);
  assert.deepEqual(await foreignRead.json(), { error: 'notification_not_found' });
  const readAll = await api('POST', `/api/workspaces/${ctx.ws.id}/notifications/read-all`, {
    token: ctx.owner.token,
  });
  assert.equal(readAll.status, 200);
  assert.ok((await readAll.json()).updated >= 1);
  const afterRead = await api('GET', `/api/workspaces/${ctx.ws.id}/notifications`, {
    token: ctx.owner.token,
  });
  assert.equal((await afterRead.json()).unreadCount, 0);
});

test('Command Center handoff links an authorized investigation and enforces readiness', async () => {
  const invBase = `/api/workspaces/${ctx.ws.id}/aegis/investigations`;
  const commandsBase = `/api/workspaces/${ctx.ws.id}/commands`;
  const invRes = await api('POST', invBase, {
    token: ctx.sec.token,
    body: { name: 'Command Linked Case', objective: 'Investigate logs for the handoff case.' },
  });
  assert.equal(invRes.status, 201);
  const inv = (await invRes.json()).investigation;
  assert.equal((await api('PUT', `${invBase}/${inv.id}/configuration`, {
    token: ctx.sec.token, body: { incidentType: 'incident' },
  })).status, 200);
  assert.equal((await api('PUT', `${invBase}/${inv.id}/scope`, {
    token: ctx.sec.token,
    body: {
      assets: ['auth-logs'],
      timeRange: { from: '2026-12-01T00:00:00Z', to: '2026-12-02T00:00:00Z' },
      exclusions: [],
    },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/authorization`, {
    token: ctx.sec.token, body: { confirmed: true, authority: 'Security Manager' },
  })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/activate`, { token: ctx.sec.token })).status, 200);
  assert.equal((await api('POST', `${invBase}/${inv.id}/evidence`, {
    token: ctx.sec.token,
    body: {
      filename: 'auth.log',
      kind: 'log',
      source: 'auth-logs',
      collectedAt: '2026-12-01T10:00:00Z',
      contentBase64: Buffer.from('COMMAND-EVIDENCE-SECRET\n').toString('base64'),
    },
  })).status, 201);

  const createCommand = async (title) => {
    const res = await api('POST', commandsBase, {
      token: ctx.owner.token,
      body: { title, objective: 'Analyze security logs for the linked investigation.', divisions: ['aegis'] },
    });
    assert.equal(res.status, 201);
    return (await res.json()).command;
  };
  const handoff = {
    target: 'https://staging.example.test',
    scope: 'Authorized staging assessment only.',
    artifactRefs: ['artifact://genesis/build-report'],
    investigationId: inv.id,
  };
  const command = await createCommand('Assess linked');
  const bad = await api('POST', `${commandsBase}/${command.id}/plan`, {
    token: ctx.owner.token,
    body: { handoff: { ...handoff, investigationId: 'not-a-uuid' } },
  });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'invalid_handoff' });
  const planned = await api('POST', `${commandsBase}/${command.id}/plan`, {
    token: ctx.owner.token, body: { handoff },
  });
  assert.equal(planned.status, 200);
  const plannedBody = (await planned.json()).command;
  assert.equal(plannedBody.handoff.investigationId, inv.id);
  const linkedWorkflowId = plannedBody.workflows.find((w) => w.division === 'aegis').id;
  const linkedWorkflow = await pool.query(
    'SELECT investigation_id FROM workflows WHERE workspace_id = $1 AND id = $2',
    [ctx.ws.id, linkedWorkflowId],
  );
  assert.equal(linkedWorkflow.rows[0].investigation_id, inv.id);
  const handoffApproval = await pool.query(
    `SELECT scope FROM command_approvals
     WHERE workspace_id = $1 AND command_id = $2 AND gate = 'aegis_handoff'`,
    [ctx.ws.id, command.id],
  );
  assert.equal(handoffApproval.rows[0].scope.investigationId, inv.id);

  const missing = await createCommand('Assess missing case');
  const missingRes = await api('POST', `${commandsBase}/${missing.id}/plan`, {
    token: ctx.owner.token,
    body: {
      handoff: { ...handoff, investigationId: '99999999-9999-4999-8999-999999999999' },
    },
  });
  assert.equal(missingRes.status, 404);
  assert.deepEqual(await missingRes.json(), { error: 'investigation_not_found' });

  const draftRes = await api('POST', invBase, {
    token: ctx.sec.token,
    body: { name: 'Command Draft Case', objective: 'Not active yet.' },
  });
  assert.equal(draftRes.status, 201);
  const draftInv = (await draftRes.json()).investigation;
  const draftCommand = await createCommand('Assess draft case');
  const inactiveRes = await api('POST', `${commandsBase}/${draftCommand.id}/plan`, {
    token: ctx.owner.token,
    body: { handoff: { ...handoff, investigationId: draftInv.id } },
  });
  assert.equal(inactiveRes.status, 409);
  assert.deepEqual(await inactiveRes.json(), { error: 'investigation_not_active' });
});

test('quota alerts create one deduplicated notification per owner and admin with safe payloads', async () => {
  const workflowId = ctx.command.workflows[0].id;
  const tasks = await pool.query(
    'SELECT id FROM workflow_tasks WHERE workspace_id = $1 AND workflow_id = $2 ORDER BY position LIMIT 1',
    [ctx.ws.id, workflowId],
  );
  const runId = ctx.command.workflows[0].id;
  await usageStore.insert({
    workspaceId: ctx.ws.id,
    workflowId,
    taskId: tasks.rows[0].id,
    runId,
    agentId: ctx.genesisAgent.id,
    correlationId: ctx.command.correlationId,
    provider: 'bansos',
    model: 'test-model',
    taskClass: 'analysis',
    status: 'ok',
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
    tokensEstimated: false,
    latencyMs: 50,
    estimatedCostUsd: 0,
    costEstimated: false,
    attempts: 1,
    requestId: null,
    errorCode: null,
  });
  const tight = createNotificationService({
    store: notificationStore,
    usageStore,
    limits: { workspaceDailyRequests: 1, workflowDailyRequests: 1 },
  });
  const run = { workspace_id: ctx.ws.id, workflow_id: workflowId };
  const created = await tight.checkQuotaAlerts(run);
  assert.equal(created, 2, 'owner gets one workspace alert and one workflow alert');
  assert.equal(await tight.checkQuotaAlerts(run), 0, 'alerts are deduplicated');
  const rows = await pool.query(
    `SELECT user_id, kind, severity, payload, dedupe_key FROM notifications
     WHERE workspace_id = $1 AND kind LIKE 'usage.quota_%'
     ORDER BY payload->>'scope' DESC`,
    [ctx.ws.id],
  );
  assert.equal(rows.rowCount, 2);
  assert.ok(rows.rows.every((r) => r.user_id === ctx.owner.id));
  assert.ok(rows.rows.every((r) => r.kind === 'usage.quota_exceeded' && r.severity === 'critical'));
  assert.deepEqual(rows.rows.map((r) => r.payload.scope), ['workspace', 'workflow']);
  const date = new Date().toISOString().slice(0, 10);
  assert.equal(rows.rows[0].payload.date, date);
  assert.equal(rows.rows[0].payload.window, 'UTC day');
  assert.equal(rows.rows[1].payload.workflowId, workflowId);
  assert.equal(rows.rows[0].payload.used, 1);
  assert.equal(rows.rows[0].payload.limit, 1);
  assert.ok(rows.rows[0].dedupe_key.includes(`:workspace:${ctx.ws.id}:${date}:exceeded`));
  assert.equal(JSON.stringify(rows.rows).includes('test-model'), false);
  const otherRecipients = await pool.query(
    `SELECT count(*)::int AS n FROM notifications
     WHERE workspace_id = $1 AND kind LIKE 'usage.quota_%' AND user_id <> $2`,
    [ctx.ws.id, ctx.owner.id],
  );
  assert.equal(otherRecipients.rows[0].n, 0);
});
