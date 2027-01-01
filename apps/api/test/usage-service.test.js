import test from 'node:test';
import assert from 'node:assert/strict';
import { createUsageService, UsageError } from '../src/usage/service.js';

const WS_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const WF_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const TASK_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const RUN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OUTSIDER = 'ffffffff-ffff-4fff-8fff-ffffffffffff';

function run() {
  return {
    id: RUN_ID,
    workspace_id: WS_ID,
    workflow_id: WF_ID,
    task_id: TASK_ID,
    agent_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    correlation_id: 'corr-1',
  };
}

function llm(overrides = {}) {
  return {
    provider: 'bansos',
    model: 'plan-model',
    taskClass: 'planning',
    status: 'ok',
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
    tokensEstimated: false,
    latencyMs: 250,
    estimatedCostUsd: 0.02,
    costEstimated: true,
    attempts: 1,
    requestId: 'req-1',
    errorCode: null,
    redacted: false,
    ...overrides,
  };
}

function createFakeStore({ role = 'viewer', wsUsed = 0, wfUsed = 0, costUsd = 0 } = {}) {
  const state = { inserted: [], listLimit: null, scope: null };
  const row = (input) => ({
    id: 'usage-1',
    workspace_id: input.workspaceId,
    workflow_id: input.workflowId,
    task_id: input.taskId,
    run_id: input.runId,
    agent_id: input.agentId,
    correlation_id: input.correlationId,
    provider: input.provider,
    model: input.model,
    prompt_version: input.promptVersion ?? null,
    model_version: input.modelVersion ?? input.model ?? null,
    fallback_used: input.fallbackUsed === true,
    fallback_provider: input.fallbackProvider ?? null,
    task_class: input.taskClass,
    status: input.status,
    prompt_tokens: input.promptTokens,
    completion_tokens: input.completionTokens,
    total_tokens: input.totalTokens,
    tokens_estimated: input.tokensEstimated,
    latency_ms: input.latencyMs,
    estimated_cost_usd: input.estimatedCostUsd,
    cost_estimated: input.costEstimated,
    attempts: input.attempts,
    request_id: input.requestId,
    error_code: input.errorCode,
    created_at: '2026-01-01T00:00:00.000Z',
  });
  const totals = {
    requests: 3,
    ok_requests: 2,
    failed_requests: 1,
    denied_requests: 0,
    prompt_tokens: 60,
    completion_tokens: 30,
    total_tokens: 90,
    total_latency_ms: 750,
    estimated_cost_usd: 0.06,
  };
  return {
    state,
    async insert(input) {
      state.inserted.push(input);
      return row(input);
    },
    async getMembership(workspaceId, userId) {
      return workspaceId === WS_ID && userId !== OUTSIDER ? role : null;
    },
    async countToday({ workspaceId, workflowId = null }) {
      if (workspaceId !== WS_ID) return 0;
      return workflowId ? wfUsed : wsUsed;
    },
    async getWorkflowCost({ workspaceId, workflowId }) {
      return workspaceId === WS_ID && workflowId === WF_ID ? costUsd : 0;
    },
    async getTotals(scope) {
      state.scope = scope;
      return totals;
    },
    async getByModel() {
      return [{ provider: 'bansos', model: 'plan-model', requests: 3, total_tokens: 90, estimated_cost_usd: 0.06 }];
    },
    async getByWorkflow() {
      return [{ workflow_id: WF_ID, requests: 3, total_tokens: 90, estimated_cost_usd: 0.06 }];
    },
    async list(options) {
      state.listLimit = options.limit;
      return [row({
        workspaceId: WS_ID,
        workflowId: WF_ID,
        taskId: TASK_ID,
        runId: RUN_ID,
        agentId: null,
        correlationId: 'corr-1',
        provider: 'bansos',
        model: 'plan-model',
        taskClass: 'planning',
        status: 'ok',
        promptTokens: 10,
        completionTokens: 5,
        totalTokens: 15,
        tokensEstimated: false,
        latencyMs: 250,
        estimatedCostUsd: 0.02,
        costEstimated: true,
        attempts: 1,
        requestId: 'req-1',
        errorCode: null,
      })];
    },
  };
}

test('recordLlmUsage stores safe normalized fields only', async () => {
  const store = createFakeStore();
  const service = createUsageService({ store });
  const saved = await service.recordLlmUsage({
    run: run(),
    llm: llm({ estimatedCostUsd: 0.1234567, prompt: 'secret prompt', apiKey: 'leak' }),
  });
  assert.equal(saved.id, 'usage-1');
  assert.equal(saved.estimatedCostUsd, 0.123457);
  assert.equal('prompt' in saved, false);
  assert.equal('apiKey' in saved, false);
  const stored = store.state.inserted[0];
  assert.equal(stored.workspaceId, WS_ID);
  assert.equal(stored.runId, RUN_ID);
  assert.equal(stored.agentId, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
  assert.equal(stored.totalTokens, 15);
  assert.equal(stored.status, 'ok');
  assert.equal('prompt' in stored, false);
  assert.equal(JSON.stringify(stored).includes('secret'), false);
});

test('recordLlmUsage ignores missing or invalid gateway metadata', async () => {
  const store = createFakeStore();
  const service = createUsageService({ store });
  const bad = [
    null,
    'text',
    [],
    llm({ provider: '' }),
    llm({ provider: 'x'.repeat(81) }),
    llm({ model: '' }),
    llm({ taskClass: '' }),
    llm({ status: 'unknown' }),
  ];
  for (const value of bad) {
    assert.equal(await service.recordLlmUsage({ run: run(), llm: value }), null);
  }
  assert.equal(store.state.inserted.length, 0);
});

test('recordLlmUsage clamps numeric fields and drops unsafe strings', async () => {
  const store = createFakeStore();
  const service = createUsageService({ store });
  await service.recordLlmUsage({
    run: run(),
    llm: llm({
      promptTokens: -5,
      completionTokens: 2,
      totalTokens: 1,
      latencyMs: 99_999_999,
      attempts: 99,
      requestId: 'bad id with spaces',
      errorCode: 'a'.repeat(200),
      estimatedCostUsd: -10,
    }),
  });
  const stored = store.state.inserted[0];
  assert.equal(stored.promptTokens, 0);
  assert.equal(stored.totalTokens, 2);
  assert.equal(stored.latencyMs, 3_600_000);
  assert.equal(stored.attempts, 10);
  assert.equal(stored.requestId, null);
  assert.equal(stored.errorCode, null);
  assert.equal(stored.estimatedCostUsd, 0);
});

test('recordLlmUsage stores prompt/model version tags and fallback attribution', async () => {
  const store = createFakeStore();
  const service = createUsageService({ store });
  const saved = await service.recordLlmUsage({
    run: run(),
    llm: llm({
      promptVersion: 'gateway-v2',
      modelVersion: 'served-model-2026',
      fallbackUsed: true,
      fallbackProvider: 'openai_compatible',
    }),
  });
  assert.equal(saved.promptVersion, 'gateway-v2');
  assert.equal(saved.modelVersion, 'served-model-2026');
  assert.equal(saved.fallbackUsed, true);
  assert.equal(saved.fallbackProvider, 'openai_compatible');
  const stored = store.state.inserted[0];
  assert.equal(stored.promptVersion, 'gateway-v2');
  assert.equal(stored.modelVersion, 'served-model-2026');
  assert.equal(stored.fallbackUsed, true);
  assert.equal(stored.fallbackProvider, 'openai_compatible');

  await service.recordLlmUsage({
    run: run(),
    llm: llm({ promptVersion: 'bad tag!', modelVersion: 'x'.repeat(200), fallbackUsed: false, fallbackProvider: 'bansos' }),
  });
  const fallbackRow = store.state.inserted[1];
  assert.equal(fallbackRow.promptVersion, 'legacy');
  assert.equal(fallbackRow.modelVersion, 'plan-model');
  assert.equal(fallbackRow.fallbackUsed, false);
  assert.equal(fallbackRow.fallbackProvider, null);
});

test('checkQuota enforces workspace and workflow daily request ceilings', async () => {
  const wsStore = createFakeStore({ wsUsed: 5 });
  const wsService = createUsageService({
    store: wsStore,
    limits: { workspaceDailyRequests: 5, workflowDailyRequests: 10 },
  });
  assert.deepEqual(await wsService.checkQuota(run()), {
    allowed: false,
    scope: 'workspace',
    used: 5,
    limit: 5,
  });

  const wfStore = createFakeStore({ wsUsed: 2, wfUsed: 3 });
  const wfService = createUsageService({
    store: wfStore,
    limits: { workspaceDailyRequests: 10, workflowDailyRequests: 3 },
  });
  assert.deepEqual(await wfService.checkQuota(run()), {
    allowed: false,
    scope: 'workflow',
    used: 3,
    limit: 3,
  });

  const okService = createUsageService({
    store: createFakeStore({ wsUsed: 1, wfUsed: 1 }),
    limits: { workspaceDailyRequests: 10, workflowDailyRequests: 5 },
  });
  assert.deepEqual(await okService.checkQuota(run()), { allowed: true, scope: null });

  const unlimited = createUsageService({
    store: createFakeStore({ wsUsed: 1000, wfUsed: 1000 }),
    limits: { workspaceDailyRequests: 0, workflowDailyRequests: 0 },
  });
  assert.deepEqual(await unlimited.checkQuota(run()), { allowed: true, scope: null });
});

test('checkQuota enforces the per-workflow cumulative cost budget', async () => {
  const over = createUsageService({
    store: createFakeStore({ costUsd: 0.125 }),
    limits: { workflowCostBudgetUsd: 0.1 },
  });
  assert.deepEqual(await over.checkQuota(run()), {
    allowed: false,
    scope: 'workflow',
    code: 'workflow_cost_budget_exceeded',
    used: 0.125,
    limit: 0.1,
  });

  const under = createUsageService({
    store: createFakeStore({ costUsd: 0.05 }),
    limits: { workflowCostBudgetUsd: 0.1 },
  });
  assert.deepEqual(await under.checkQuota(run()), { allowed: true, scope: null });

  const noBudget = createUsageService({
    store: createFakeStore({ costUsd: 100 }),
    limits: { workflowCostBudgetUsd: 0 },
  });
  assert.deepEqual(await noBudget.checkQuota(run()), { allowed: true, scope: null });
});

test('getUsage returns summary, quota, breakdowns and recent rows', async () => {
  const store = createFakeStore({ role: 'viewer', wsUsed: 8, wfUsed: 4 });
  const service = createUsageService({
    store,
    limits: { workspaceDailyRequests: 10, workflowDailyRequests: 5 },
  });
  const usage = await service.getUsage('user-1', WS_ID, {
    workflowId: WF_ID,
    provider: 'bansos',
    limit: '10',
  });
  assert.equal(usage.summary.requests, 3);
  assert.equal(usage.summary.totalTokens, 90);
  assert.equal(usage.summary.estimatedCostUsd, 0.06);
  assert.equal(usage.quota.window, 'UTC day');
  assert.deepEqual(usage.quota.workspace, {
    limit: 10,
    used: 8,
    remaining: 2,
    status: 'warning',
  });
  assert.deepEqual(usage.quota.workflow, {
    limit: 5,
    used: 4,
    remaining: 1,
    status: 'warning',
  });
  assert.equal(usage.byModel[0].model, 'plan-model');
  assert.equal(usage.byWorkflow[0].workflowId, WF_ID);
  assert.equal(usage.recent[0].provider, 'bansos');
  assert.deepEqual(usage.filters, { workflowId: WF_ID, provider: 'bansos', limit: 10 });
  assert.equal(store.state.listLimit, 10);
  assert.deepEqual(store.state.scope, { workspaceId: WS_ID, workflowId: WF_ID, provider: 'bansos' });

  const noFilter = await service.getUsage('user-1', WS_ID, {});
  assert.equal(noFilter.quota.workflow, null);
  assert.deepEqual(noFilter.filters, { workflowId: null, provider: null, limit: 50 });

  const exceeded = createUsageService({ store: createFakeStore({ wsUsed: 10 }), limits: { workspaceDailyRequests: 10 } });
  assert.equal((await exceeded.getUsage('user-1', WS_ID)).quota.workspace.status, 'exceeded');
  const inactive = createUsageService({ store: createFakeStore({ wsUsed: 4 }), limits: { workspaceDailyRequests: 10 } });
  assert.equal((await inactive.getUsage('user-1', WS_ID)).quota.workspace.status, 'ok');

  const budgeted = createUsageService({
    store: createFakeStore({ costUsd: 3.5 }),
    limits: { workspaceDailyRequests: 10, workflowDailyRequests: 5, workflowCostBudgetUsd: 4 },
  });
  const budgetUsage = await budgeted.getUsage('user-1', WS_ID, { workflowId: WF_ID });
  assert.deepEqual(budgetUsage.quota.costBudget, {
    limitUsd: 4,
    usedUsd: 3.5,
    remainingUsd: 0.5,
    status: 'warning',
  });
  assert.equal(noFilter.quota.costBudget, null);
});

test('getUsage denies outsiders, bad ids and bad filters', async () => {
  const service = createUsageService({ store: createFakeStore(), limits: {} });
  await assert.rejects(
    () => service.getUsage(OUTSIDER, WS_ID),
    (err) => err instanceof UsageError && err.code === 'workspace_not_found' && err.status === 404,
  );
  await assert.rejects(
    () => service.getUsage('user-1', 'not-a-uuid'),
    (err) => err.code === 'workspace_not_found' && err.status === 404,
  );
  await assert.rejects(
    () => service.getUsage('user-1', WS_ID, { workflowId: 'bad' }),
    (err) => err.code === 'invalid_workflow_id' && err.status === 400,
  );
  await assert.rejects(
    () => service.getUsage('user-1', WS_ID, { provider: 'Bad Provider!' }),
    (err) => err.code === 'invalid_provider' && err.status === 400,
  );
  await assert.rejects(
    () => service.getUsage('user-1', WS_ID, { limit: '101' }),
    (err) => err.code === 'invalid_limit' && err.status === 400,
  );
  await assert.rejects(
    () => service.getUsage('user-1', WS_ID, { limit: '0' }),
    (err) => err.code === 'invalid_limit' && err.status === 400,
  );
});
