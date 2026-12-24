// Integration test for agent runtime runs, contracts and background jobs (CORE-07).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:runtime
// Uses a scratch database (syntra_runtime_test), created and dropped by this test.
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
import {
  createJobStore,
  createJobWorker,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
} from '../../apps/api/src/jobs/index.js';

const SCRATCH_DB = 'syntra_runtime_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);

let adminPool;
let pool;
let server;
let baseUrl;
let runsStore;
let jobStore;
let worker;
const runtimeState = { calls: 0, handler: null };
const runtimeClient = {
  async executeAgentTask(task) {
    runtimeState.calls += 1;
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
    summary: 'Base runtime accepted the task.',
    outputs: [{ name: 'objective', kind: 'text', summary: task.objective }],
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
  runsStore = createRunStore(pool);
  jobStore = createJobStore(pool);
  const runService = createRunService({ store: runsStore, jobMaxAttempts: 2 });
  const app = createApp(config, { authService, workspaceService, agentService, runService });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  worker = createJobWorker({
    store: jobStore,
    handlers: { 'agent.run': createAgentRunHandler({ runsStore, runtimeClient }) },
    queues: ['genesis', 'aegis'],
    workerId: 'test-worker',
    leaseMs: 30000,
    backoff: { baseDelayMs: 0, maxDelayMs: 0 },
    onDeadLetter: createAgentRunDeadLetterHandler({ runsStore }),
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

function agentPayload(overrides = {}) {
  return {
    name: 'Genesis Project Manager',
    slug: 'genesis-project-manager',
    division: 'genesis',
    role: 'Project Manager',
    description: 'Plans work and dependencies.',
    version: '1.0.0',
    contractVersion: '1.0',
    capabilities: ['project.planning'],
    modelPolicy: { taskClass: 'planning', allowedProviders: [], maxTokens: 4000 },
    toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec'] },
    ...overrides,
  };
}

function taskPayload(agentId, overrides = {}) {
  return {
    contractVersion: '1.0',
    taskId: '55555555-5555-4555-8555-555555555555',
    workspaceId: ctx.ws.id,
    workflowId: '66666666-6666-4666-8666-666666666666',
    agentId,
    division: 'genesis',
    objective: 'Plan the backend work.',
    inputs: [],
    constraints: [],
    ...overrides,
  };
}

async function createRunId(agentId, key, overrides = {}) {
  const res = await api('POST', `/api/workspaces/${ctx.ws.id}/agents/${agentId}/runs`, {
    token: ctx.dev.token,
    body: { task: taskPayload(agentId, overrides), idempotencyKey: key },
  });
  assert.equal(res.status, 201, `create run ${key}`);
  return (await res.json()).run;
}

test('run creation validates contracts, roles and idempotency', async () => {
  ctx.owner = await register('c07-owner@example.test', 'Owner User');
  ctx.dev = await register('c07-dev@example.test', 'Developer User');
  ctx.viewer = await register('c07-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('c07-outsider@example.test', 'Outsider User');

  const ws = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Runtime Lab' },
  });
  assert.equal(ws.status, 201);
  ctx.ws = (await ws.json()).workspace;

  for (const [email, role] of [
    ['c07-dev@example.test', 'developer'],
    ['c07-viewer@example.test', 'viewer'],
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
  for (const expected of ['agent_runs', 'background_jobs']) {
    assert.ok(names.includes(expected), `missing table ${expected}`);
  }

  const created = await api('POST', `/api/workspaces/${ctx.ws.id}/agents`, {
    token: ctx.owner.token,
    body: agentPayload(),
  });
  assert.equal(created.status, 201);
  ctx.agent = (await created.json()).agent;
  const active = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/status`,
    { token: ctx.owner.token, body: { lifecycleState: 'active' } },
  );
  assert.equal(active.status, 200);

  const draftAgentRes = await api('POST', `/api/workspaces/${ctx.ws.id}/agents`, {
    token: ctx.owner.token,
    body: agentPayload({ name: 'Draft Agent', slug: 'draft-agent' }),
  });
  assert.equal(draftAgentRes.status, 201);
  ctx.draftAgent = (await draftAgentRes.json()).agent;

  const runsPath = `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/runs`;
  const noAuth = await api('POST', runsPath, { body: { task: taskPayload(ctx.agent.id) } });
  assert.equal(noAuth.status, 401);
  assert.deepEqual(await noAuth.json(), { error: 'unauthorized' });

  const outsider = await api('POST', runsPath, {
    token: ctx.outsider.token,
    body: { task: taskPayload(ctx.agent.id) },
  });
  assert.equal(outsider.status, 404);
  assert.deepEqual(await outsider.json(), { error: 'workspace_not_found' });

  const viewer = await api('POST', runsPath, {
    token: ctx.viewer.token,
    body: { task: taskPayload(ctx.agent.id) },
  });
  assert.equal(viewer.status, 403);
  assert.deepEqual(await viewer.json(), { error: 'forbidden' });

  const invalidTask = await api('POST', runsPath, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id, { objective: '' }) },
  });
  assert.equal(invalidTask.status, 400);
  assert.deepEqual(await invalidTask.json(), { error: 'invalid_agent_task' });

  const mismatch = await api('POST', runsPath, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id, { agentId: ctx.draftAgent.id }) },
  });
  assert.equal(mismatch.status, 400);
  assert.deepEqual(await mismatch.json(), { error: 'task_mismatch' });

  const divisionMismatch = await api('POST', runsPath, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id, { division: 'aegis' }) },
  });
  assert.equal(divisionMismatch.status, 400);
  assert.deepEqual(await divisionMismatch.json(), { error: 'task_mismatch' });

  const draftRun = await api('POST', `/api/workspaces/${ctx.ws.id}/agents/${ctx.draftAgent.id}/runs`, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.draftAgent.id) },
  });
  assert.equal(draftRun.status, 409);
  assert.deepEqual(await draftRun.json(), { error: 'agent_not_active' });

  const badKey = await api('POST', runsPath, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id), idempotencyKey: 'bad key!' },
  });
  assert.equal(badKey.status, 400);
  assert.deepEqual(await badKey.json(), { error: 'invalid_idempotency_key' });

  const first = await api('POST', runsPath, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id), idempotencyKey: 'run-key-1' },
  });
  assert.equal(first.status, 201);
  ctx.run1 = (await first.json()).run;
  assert.equal(ctx.run1.status, 'CREATED');
  assert.equal(ctx.run1.taskId, '55555555-5555-4555-8555-555555555555');
  assert.equal(ctx.run1.agentVersionId, ctx.agent.currentVersion.id);
  assert.equal(ctx.run1.result, null);
  assert.equal(ctx.run1.error, null);
  assert.ok(ctx.run1.correlationId);
  assert.equal(JSON.stringify(ctx.run1).includes(PASSWORD), false);

  const replay = await api('POST', runsPath, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id), idempotencyKey: 'run-key-1' },
  });
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).run.id, ctx.run1.id);

  const counts = await pool.query(
    `SELECT (SELECT count(*)::int FROM agent_runs) AS runs,
            (SELECT count(*)::int FROM background_jobs) AS jobs`,
  );
  assert.deepEqual(counts.rows[0], { runs: 1, jobs: 1 });
  const job = await pool.query('SELECT * FROM background_jobs');
  assert.equal(job.rows[0].queue, 'genesis');
  assert.equal(job.rows[0].job_type, 'agent.run');
  assert.equal(job.rows[0].status, 'pending');
  assert.equal(job.rows[0].max_attempts, 2);
  assert.equal(job.rows[0].payload.runId, ctx.run1.id);

  const listed = await api('GET', `${runsPath}?status=CREATED`, { token: ctx.viewer.token });
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).runs.length, 1);
  const empty = await api('GET', `${runsPath}?status=FAILED`, { token: ctx.viewer.token });
  assert.deepEqual((await empty.json()).runs, []);
  const badStatus = await api('GET', `${runsPath}?status=RUNNING`, { token: ctx.viewer.token });
  assert.equal(badStatus.status, 400);
  assert.deepEqual(await badStatus.json(), { error: 'invalid_status' });

  const detail = await api('GET', `${runsPath}/${ctx.run1.id}`, { token: ctx.viewer.token });
  assert.equal(detail.status, 200);
  assert.equal((await detail.json()).run.id, ctx.run1.id);

  const ws2Res = await api('POST', '/api/workspaces', {
    token: ctx.outsider.token,
    body: { name: 'Other Runtime Lab' },
  });
  ctx.ws2 = (await ws2Res.json()).workspace;
  const ws2Run = await api(
    'GET',
    `/api/workspaces/${ctx.ws2.id}/agents/${ctx.agent.id}/runs/${ctx.run1.id}`,
    { token: ctx.outsider.token },
  );
  assert.equal(ws2Run.status, 404);
  assert.deepEqual(await ws2Run.json(), { error: 'agent_not_found' });
});

test('worker completes runs, retries with a cap and dead-letters bad results', async () => {
  runtimeState.handler = async (task) => validResult(task);
  let result = await worker.runOnce();
  assert.equal(result.outcome, 'succeeded');
  let run = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [ctx.run1.id]);
  assert.equal(run.rows[0].status, 'SUCCEEDED');
  assert.equal(run.rows[0].result.status, 'SUCCEEDED');
  assert.equal(run.rows[0].error_code, null);
  assert.ok(run.rows[0].started_at);
  assert.ok(run.rows[0].finished_at);
  const job = await pool.query("SELECT * FROM background_jobs WHERE job_type = 'agent.run'");
  assert.equal(job.rows[0].status, 'succeeded');
  assert.equal(job.rows[0].attempts, 1);

  let retryCalls = 0;
  runtimeState.handler = async (task) => {
    retryCalls += 1;
    if (retryCalls === 1) {
      throw Object.assign(new Error('down'), { code: 'runtime_unavailable', retryable: true });
    }
    return validResult(task);
  };
  const retryRun = await createRunId(ctx.agent.id, 'run-retry', {
    taskId: '55555555-5555-4555-8555-555555555556',
  });
  assert.equal((await worker.runOnce()).outcome, 'retry');
  let row = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [retryRun.id]);
  assert.equal(row.rows[0].status, 'ACTIVE');
  let retryJob = await pool.query("SELECT * FROM background_jobs WHERE payload->>'runId' = $1", [retryRun.id]);
  assert.equal(retryJob.rows[0].status, 'pending');
  assert.equal(retryJob.rows[0].attempts, 1);
  assert.equal(retryJob.rows[0].last_error_code, 'runtime_unavailable');
  assert.equal((await worker.runOnce()).outcome, 'succeeded');
  row = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [retryRun.id]);
  assert.equal(row.rows[0].status, 'SUCCEEDED');
  retryJob = await pool.query("SELECT * FROM background_jobs WHERE payload->>'runId' = $1", [retryRun.id]);
  assert.equal(retryJob.rows[0].attempts, 2);

  runtimeState.handler = async () => ({ status: 'SUCCEEDED' });
  const badRun = await createRunId(ctx.agent.id, 'run-invalid', {
    taskId: '55555555-5555-4555-8555-555555555557',
  });
  assert.equal((await worker.runOnce()).outcome, 'dead_letter');
  row = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [badRun.id]);
  assert.equal(row.rows[0].status, 'FAILED');
  assert.equal(row.rows[0].error_code, 'invalid_agent_result');
  const badJob = await pool.query("SELECT * FROM background_jobs WHERE payload->>'runId' = $1", [badRun.id]);
  assert.equal(badJob.rows[0].status, 'dead_letter');
  assert.equal(badJob.rows[0].attempts, 1);

  runtimeState.handler = async () => {
    throw Object.assign(new Error('timeout'), { code: 'runtime_timeout', retryable: true });
  };
  const timeoutRun = await createRunId(ctx.agent.id, 'run-timeout', {
    taskId: '55555555-5555-4555-8555-555555555558',
  });
  assert.equal((await worker.runOnce()).outcome, 'retry');
  assert.equal((await worker.runOnce()).outcome, 'dead_letter');
  row = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [timeoutRun.id]);
  assert.equal(row.rows[0].status, 'TIMED_OUT');
  assert.equal(row.rows[0].error_code, 'runtime_timeout');
  const timeoutJob = await pool.query("SELECT * FROM background_jobs WHERE payload->>'runId' = $1", [timeoutRun.id]);
  assert.equal(timeoutJob.rows[0].status, 'dead_letter');
  assert.equal(timeoutJob.rows[0].attempts, 2);
});

test('cancellation, stale lease recovery and audit trail', async () => {
  const cancelRun = await createRunId(ctx.agent.id, 'run-cancel', {
    taskId: '55555555-5555-4555-8555-555555555559',
  });
  const viewerCancel = await api(
    'POST',
    `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/runs/${cancelRun.id}/cancel`,
    { token: ctx.viewer.token },
  );
  assert.equal(viewerCancel.status, 403);

  const cancelled = await api(
    'POST',
    `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/runs/${cancelRun.id}/cancel`,
    { token: ctx.dev.token },
  );
  assert.equal(cancelled.status, 200);
  const cancelledBody = (await cancelled.json()).run;
  assert.equal(cancelledBody.status, 'CANCELLED');
  assert.ok(cancelledBody.finishedAt);
  const cancelJob = await pool.query("SELECT * FROM background_jobs WHERE payload->>'runId' = $1", [cancelRun.id]);
  assert.equal(cancelJob.rows[0].status, 'cancelled');

  const again = await api(
    'POST',
    `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/runs/${cancelRun.id}/cancel`,
    { token: ctx.dev.token },
  );
  assert.equal(again.status, 409);
  assert.deepEqual(await again.json(), { error: 'run_not_cancellable' });

  const missingRun = await api(
    'GET',
    `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/runs/99999999-9999-4999-8999-999999999999`,
    { token: ctx.dev.token },
  );
  assert.equal(missingRun.status, 404);
  assert.deepEqual(await missingRun.json(), { error: 'run_not_found' });

  assert.equal((await worker.runOnce()).worked, false, 'cancelled job must not be claimed');

  const staleRun = await createRunId(ctx.agent.id, 'run-stale', {
    taskId: '55555555-5555-4555-8555-555555555560',
  });
  await pool.query("UPDATE agent_runs SET status = 'ACTIVE', started_at = now() WHERE id = $1", [staleRun.id]);
  await pool.query(
    `UPDATE background_jobs
     SET status = 'running', attempts = max_attempts, lease_owner = 'lost-worker',
         lease_expires_at = now() - interval '1 minute'
     WHERE payload->>'runId' = $1`,
    [staleRun.id],
  );
  const reaped = await worker.runOnce();
  assert.equal(reaped.reaped, 1);
  const staleRow = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [staleRun.id]);
  assert.equal(staleRow.rows[0].status, 'FAILED');
  assert.equal(staleRow.rows[0].error_code, 'lease_expired');
  const staleJob = await pool.query("SELECT * FROM background_jobs WHERE payload->>'runId' = $1", [staleRun.id]);
  assert.equal(staleJob.rows[0].status, 'dead_letter');
  assert.equal(staleJob.rows[0].last_error_code, 'lease_expired');

  const audits = await pool.query(
    `SELECT action, outcome, division, metadata::text AS metadata
     FROM audit_events WHERE action LIKE 'agent.run.%' ORDER BY id`,
  );
  const pairs = new Set(audits.rows.map((r) => `${r.action}:${r.outcome}`));
  for (const expected of [
    'agent.run.create:ok',
    'agent.run.create:denied',
    'agent.run.access:denied',
    'agent.run.complete:ok',
    'agent.run.complete:error',
    'agent.run.cancel:ok',
  ]) {
    assert.ok(pairs.has(expected), `missing audit event ${expected}`);
  }
  assert.ok(audits.rows.every((r) => r.division === 'core'));
  const reasons = new Set(audits.rows.map((r) => JSON.parse(r.metadata).reason).filter(Boolean));
  for (const reason of [
    'not_member',
    'insufficient_role',
    'agent_not_found',
    'agent_not_active',
    'task_mismatch',
    'invalid_idempotency_key',
    'run_not_found',
    'run_not_cancellable',
  ]) {
    assert.ok(reasons.has(reason), `missing denied reason ${reason}`);
  }
  const allMeta = audits.rows.map((r) => r.metadata).join(' ');
  assert.equal(allMeta.includes('@example.test'), false, 'audit metadata must not contain emails');
  assert.equal(/password|argon2|bearer|eyJ|correct-horse/.test(allMeta), false);
});
