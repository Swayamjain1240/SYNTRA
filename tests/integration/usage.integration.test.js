// Integration test for LLM usage ledger, quota checks and usage API (CORE-08).
// Needs the Docker stack: docker compose up -d
// Run: npm run test:integration:usage
// Uses a scratch database (syntra_usage_test), created and dropped by this test.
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
  createJobStore,
  createJobWorker,
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
} from '../../apps/api/src/jobs/index.js';

const SCRATCH_DB = 'syntra_usage_test';
const PASSWORD = 'correct-horse-battery';
const MIGRATIONS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../infrastructure/database/migrations',
);
const WF1 = '66666666-6666-4666-8666-666666666661';
const WF2 = '66666666-6666-4666-8666-666666666662';

let adminPool;
let pool;
let server;
let baseUrl;
let runsStore;
let worker;
const calls = [];
const runtimeState = { handler: null };
const runtimeClient = {
  async executeAgentTask(task, options) {
    calls.push({ task, options });
    return runtimeState.handler(task);
  },
};
const ctx = {};

function llm(overrides = {}) {
  return {
    provider: 'bansos',
    model: 'plan-model',
    promptVersion: 'gateway-v2',
    modelVersion: 'served-plan-model',
    fallbackUsed: false,
    fallbackProvider: null,
    taskClass: 'planning',
    status: 'ok',
    promptTokens: 100,
    completionTokens: 40,
    totalTokens: 140,
    tokensEstimated: false,
    latencyMs: 250,
    estimatedCostUsd: 0.001,
    costEstimated: true,
    attempts: 1,
    requestId: 'req-1',
    errorCode: null,
    redacted: false,
    ...overrides,
  };
}

function validResult(task, overrides = {}) {
  return {
    contractVersion: task.contractVersion,
    taskId: task.taskId,
    workspaceId: task.workspaceId,
    agentId: task.agentId,
    status: 'SUCCEEDED',
    summary: 'Gateway answered.',
    outputs: [{ name: 'response', kind: 'text', summary: 'Gateway answered.' }],
    artifacts: [],
    metadata: {
      modelCalled: true,
      toolCalled: false,
      llm: llm(),
      prompt: 'do not store this prompt text',
      apiKey: 'do not store this key',
    },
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
  const jobStore = createJobStore(pool);
  const runService = createRunService({ store: runsStore, jobMaxAttempts: 2 });
  const usageService = createUsageService({
    store: createUsageStore(pool),
    limits: { workspaceDailyRequests: 4, workflowDailyRequests: 2 },
  });
  ctx.usageService = usageService;
  const app = createApp(config, { authService, workspaceService, agentService, runService, usageService });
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
        quotaLimits: { enabled: true },
      }),
    },
    queues: ['genesis', 'aegis'],
    workerId: 'test-usage-worker',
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

function taskPayload(agentId, workflowId, objective) {
  return {
    contractVersion: '1.0',
    taskId: '55555555-5555-4555-8555-555555555555',
    workspaceId: ctx.ws.id,
    workflowId,
    agentId,
    division: 'genesis',
    objective,
    inputs: [],
    constraints: [],
  };
}

async function createRun(workflowId, objective) {
  const res = await api('POST', `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/runs`, {
    token: ctx.dev.token,
    body: { task: taskPayload(ctx.agent.id, workflowId, objective) },
  });
  assert.equal(res.status, 201, `create run ${objective}`);
  return (await res.json()).run;
}

async function runToEnd(workflowId, objective) {
  const run = await createRun(workflowId, objective);
  const result = await worker.runOnce();
  const row = await pool.query('SELECT * FROM agent_runs WHERE id = $1', [run.id]);
  return { outcome: result.outcome, run: row.rows[0] };
}

test('usage ledger migration is idempotent and append-only', async () => {
  const again = await runMigrations(pool, { dir: MIGRATIONS_DIR });
  assert.deepEqual(again.applied, [], 'second migration run must apply nothing');
  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const names = tables.rows.map((r) => r.table_name);
  for (const expected of ['llm_usage', 'agent_runs', 'background_jobs']) {
    assert.ok(names.includes(expected), `missing table ${expected}`);
  }
  const triggers = await pool.query(
    `SELECT tgname FROM pg_trigger WHERE tgrelid = 'llm_usage'::regclass AND NOT tgisinternal`,
  );
  assert.deepEqual(triggers.rows.map((r) => r.tgname), ['llm_usage_no_update']);
});

test('runs record normalized usage, enforce quota and expose the usage API', async () => {
  ctx.owner = await register('c08-owner@example.test', 'Owner User');
  ctx.dev = await register('c08-dev@example.test', 'Developer User');
  ctx.viewer = await register('c08-viewer@example.test', 'Viewer User');
  ctx.outsider = await register('c08-outsider@example.test', 'Outsider User');

  const ws = await api('POST', '/api/workspaces', {
    token: ctx.owner.token,
    body: { name: 'Usage Lab' },
  });
  assert.equal(ws.status, 201);
  ctx.ws = (await ws.json()).workspace;
  for (const [email, role] of [['c08-dev@example.test', 'developer'], ['c08-viewer@example.test', 'viewer']]) {
    const added = await api('POST', `/api/workspaces/${ctx.ws.id}/members`, {
      token: ctx.owner.token,
      body: { email, role },
    });
    assert.equal(added.status, 201);
  }

  const agentRes = await api('POST', `/api/workspaces/${ctx.ws.id}/agents`, {
    token: ctx.owner.token,
    body: {
      name: 'Usage Agent',
      slug: 'usage-agent',
      division: 'genesis',
      role: 'Planner',
      description: 'Plans work through the gateway.',
      version: '1.0.0',
      contractVersion: '1.0',
      capabilities: ['project.planning'],
      modelPolicy: { taskClass: 'planning', allowedProviders: ['bansos'], maxTokens: 1000 },
      toolPermissions: { allow: ['artifacts.read'], deny: ['shell.exec'] },
    },
  });
  assert.equal(agentRes.status, 201);
  ctx.agent = (await agentRes.json()).agent;
  const active = await api(
    'PATCH',
    `/api/workspaces/${ctx.ws.id}/agents/${ctx.agent.id}/status`,
    { token: ctx.owner.token, body: { lifecycleState: 'active' } },
  );
  assert.equal(active.status, 200);

  // Run 1: gateway success in workflow 1.
  runtimeState.handler = async (task) => validResult(task);
  const first = await runToEnd(WF1, 'First task');
  assert.equal(first.outcome, 'succeeded');
  assert.equal(first.run.status, 'SUCCEEDED');
  assert.deepEqual(calls[0].options, {
    modelPolicy: { taskClass: 'planning', allowedProviders: ['bansos'], maxTokens: 1000 },
  });
  const rows1 = await pool.query('SELECT * FROM llm_usage');
  assert.equal(rows1.rows.length, 1);
  const stored = rows1.rows[0];
  assert.equal(stored.workspace_id, ctx.ws.id);
  assert.equal(stored.workflow_id, WF1);
  assert.equal(stored.task_id, first.run.task_id);
  assert.equal(stored.run_id, first.run.id);
  assert.equal(stored.agent_id, ctx.agent.id);
  assert.equal(stored.correlation_id, first.run.correlation_id);
  assert.equal(stored.provider, 'bansos');
  assert.equal(stored.model, 'plan-model');
  assert.equal(stored.prompt_version, 'gateway-v2');
  assert.equal(stored.model_version, 'served-plan-model');
  assert.equal(stored.fallback_used, false);
  assert.equal(stored.fallback_provider, null);
  assert.equal(stored.task_class, 'planning');
  assert.equal(stored.status, 'ok');
  assert.equal(stored.total_tokens, 140);
  assert.equal(Number(stored.estimated_cost_usd), 0.001);
  const rowText = JSON.stringify(stored);
  assert.equal(rowText.includes('do not store'), false, 'usage row must not store prompt or key');

  // Run 2: gateway failure result in workflow 1 still records usage.
  runtimeState.handler = async (task) => ({
    contractVersion: task.contractVersion,
    taskId: task.taskId,
    workspaceId: task.workspaceId,
    agentId: task.agentId,
    status: 'FAILED',
    summary: 'Gateway failed.',
    outputs: [],
    artifacts: [],
    error: { code: 'provider_unavailable', message: 'No provider response.' },
    metadata: {
      modelCalled: true,
      toolCalled: false,
      llm: llm({
        status: 'failed',
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        latencyMs: 500,
        estimatedCostUsd: 0,
        attempts: 3,
        errorCode: 'provider_unavailable',
      }),
    },
  });
  const second = await runToEnd(WF1, 'Second task');
  assert.equal(second.outcome, 'succeeded');
  assert.equal(second.run.status, 'FAILED');
  const rows2 = await pool.query('SELECT status, attempts FROM llm_usage ORDER BY created_at, id');
  assert.equal(rows2.rows.length, 2);
  assert.ok(rows2.rows.some((r) => r.status === 'failed' && r.attempts === 3));

  // Run 3: workflow 1 is now over its daily limit of 2. Runtime must not be called.
  const callCountBefore = calls.length;
  runtimeState.handler = async (task) => validResult(task);
  const deniedWf = await runToEnd(WF1, 'Workflow quota');
  assert.equal(deniedWf.outcome, 'dead_letter');
  assert.equal(deniedWf.run.status, 'FAILED');
  assert.equal(deniedWf.run.error_code, 'workflow_quota_exceeded');
  assert.equal(calls.length, callCountBefore, 'quota denial must not call the runtime');

  // Runs 4-5: workflow 2 succeeds twice, hitting the workspace limit of 4.
  for (const label of ['Third task', 'Fourth task']) {
    const done = await runToEnd(WF2, label);
    assert.equal(done.outcome, 'succeeded', label);
    assert.equal(done.run.status, 'SUCCEEDED', label);
  }
  const deniedWs = await runToEnd(WF2, 'Workspace quota');
  assert.equal(deniedWs.outcome, 'dead_letter');
  assert.equal(deniedWs.run.status, 'FAILED');
  assert.equal(deniedWs.run.error_code, 'workspace_quota_exceeded');
  assert.equal(calls.length, 4, 'only the four allowed runs call the runtime');

  const totals = await pool.query(
    `SELECT count(*)::int AS rows,
            count(*) FILTER (WHERE status = 'ok')::int AS ok,
            count(*) FILTER (WHERE status = 'failed')::int AS failed,
            sum(total_tokens)::int AS tokens
     FROM llm_usage WHERE workspace_id = $1`,
    [ctx.ws.id],
  );
  assert.deepEqual(totals.rows[0], { rows: 4, ok: 3, failed: 1, tokens: 420 });

  // Append-only trigger blocks updates and deletes.
  await assert.rejects(() => pool.query("UPDATE llm_usage SET status = 'ok'"), /append-only/);
  await assert.rejects(() => pool.query('DELETE FROM llm_usage'), /append-only/);

  // Usage API: auth, workspace membership and viewer read permission.
  const usagePath = `/api/workspaces/${ctx.ws.id}/usage`;
  assert.equal((await api('GET', usagePath)).status, 401);
  const outsider = await api('GET', usagePath, { token: ctx.outsider.token });
  assert.equal(outsider.status, 404);
  assert.deepEqual(await outsider.json(), { error: 'workspace_not_found' });

  const report = await api('GET', usagePath, { token: ctx.viewer.token });
  assert.equal(report.status, 200);
  const usage = (await report.json()).usage;
  assert.equal(usage.summary.requests, 4);
  assert.equal(usage.summary.okRequests, 3);
  assert.equal(usage.summary.failedRequests, 1);
  assert.equal(usage.summary.deniedRequests, 0);
  assert.equal(usage.summary.totalTokens, 420);
  assert.equal(usage.summary.estimatedCostUsd, 0.003);
  assert.equal(usage.quota.window, 'UTC day');
  assert.deepEqual(usage.quota.workspace, { limit: 4, used: 4, remaining: 0, status: 'exceeded' });
  assert.equal(usage.quota.workflow, null);
  assert.deepEqual(usage.byModel, [{
    provider: 'bansos',
    model: 'plan-model',
    requests: 4,
    totalTokens: 420,
    estimatedCostUsd: 0.003,
  }]);
  assert.equal(usage.byWorkflow.length, 2);
  assert.equal(usage.byWorkflow.find((w) => w.workflowId === WF1).requests, 2);
  assert.equal(usage.byWorkflow.find((w) => w.workflowId === WF2).requests, 2);
  assert.equal(usage.recent.length, 4);
  assert.equal(usage.recent[0].workspaceId, ctx.ws.id);
  assert.equal(usage.recent[0].status, 'ok');
  assert.equal(usage.recent[0].promptVersion, 'gateway-v2');
  assert.equal(usage.recent[0].modelVersion, 'served-plan-model');
  assert.equal(usage.recent[0].fallbackUsed, false);
  assert.equal(usage.quota.costBudget, null);
  assert.equal('prompt' in usage.recent[0], false);
  assert.equal('apiKey' in usage.recent[0], false);

  const filtered = await api(
    'GET',
    `${usagePath}?workflowId=${WF1}&provider=bansos&limit=1`,
    { token: ctx.viewer.token },
  );
  assert.equal(filtered.status, 200);
  const f = (await filtered.json()).usage;
  assert.equal(f.summary.requests, 2);
  assert.deepEqual(f.filters, { workflowId: WF1, provider: 'bansos', limit: 1 });
  assert.equal(f.recent.length, 1);
  assert.deepEqual(f.quota.workflow, { limit: 2, used: 2, remaining: 0, status: 'exceeded' });

  const otherProvider = await api('GET', `${usagePath}?provider=other`, { token: ctx.viewer.token });
  assert.equal((await otherProvider.json()).usage.summary.requests, 0);
  assert.equal((await api('GET', `${usagePath}?limit=101`, { token: ctx.viewer.token })).status, 400);
  assert.equal((await api('GET', `${usagePath}?workflowId=bad`, { token: ctx.viewer.token })).status, 400);

  const audits = await pool.query(
    `SELECT metadata::text AS metadata FROM audit_events WHERE action LIKE 'agent.run.%'`,
  );
  const meta = audits.rows.map((r) => r.metadata).join(' ');
  assert.equal(meta.includes('do not store'), false);
  assert.equal(/provider key|Bearer|eyJ/.test(meta), false);
});
