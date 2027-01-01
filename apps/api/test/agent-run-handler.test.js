import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createAgentRunHandler,
  createAgentRunDeadLetterHandler,
} from '../src/jobs/index.js';
import { JobError } from '../src/jobs/worker.js';

const RUN_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WS_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const AGENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TASK_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function task() {
  return {
    contractVersion: '1.0',
    taskId: TASK_ID,
    workspaceId: WS_ID,
    workflowId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
    agentId: AGENT_ID,
    division: 'genesis',
    objective: 'Plan the backend work.',
    inputs: [],
    constraints: [],
  };
}

function result(overrides = {}) {
  return {
    contractVersion: '1.0',
    taskId: TASK_ID,
    workspaceId: WS_ID,
    agentId: AGENT_ID,
    status: 'SUCCEEDED',
    summary: 'Done.',
    outputs: [],
    artifacts: [],
    metadata: {},
    ...overrides,
  };
}

function createRunStore(runOverrides = {}) {
  const state = {
    run: {
      id: RUN_ID,
      workspace_id: WS_ID,
      workflow_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      agent_id: AGENT_ID,
      task_id: TASK_ID,
      correlation_id: 'corr-1',
      division: 'genesis',
      status: 'CREATED',
      task: task(),
      ...runOverrides,
    },
    policy: { taskClass: 'planning', allowedProviders: ['bansos'], maxTokens: 4000 },
    active: 0,
    finished: null,
    audits: [],
  };
  return {
    state,
    async getRunById(id) {
      return id === RUN_ID ? { ...state.run } : null;
    },
    async markActive(id) {
      state.active += 1;
      state.run.status = 'ACTIVE';
      return { ...state.run };
    },
    async finishRun(payload) {
      state.finished = payload;
      state.run.status = payload.status;
      return { ...state.run };
    },
    async getRunModelPolicy() {
      return state.policy;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
}

test('handler marks the run active, saves a valid result and audits completion', async () => {
  const runsStore = createRunStore();
  const handler = createAgentRunHandler({
    runsStore,
    runtimeClient: { async executeAgentTask() { return result(); } },
  });
  await handler({ workspace_id: WS_ID, payload: { runId: RUN_ID } });
  assert.equal(runsStore.state.active, 1);
  assert.equal(runsStore.state.finished.status, 'SUCCEEDED');
  assert.equal(runsStore.state.finished.result.status, 'SUCCEEDED');
  assert.equal(runsStore.state.audits[0].action, 'agent.run.complete');
  assert.equal(runsStore.state.audits[0].outcome, 'ok');
});

test('handler rejects invalid or mismatched results without retry', async () => {
  for (const [clientResult, code] of [
    [{ status: 'SUCCEEDED' }, 'invalid_agent_result'],
    [result({ agentId: '99999999-9999-4999-8999-999999999999' }), 'result_mismatch'],
    [result({ taskId: '99999999-9999-4999-8999-999999999999' }), 'result_mismatch'],
  ]) {
    const runsStore = createRunStore();
    const handler = createAgentRunHandler({
      runsStore,
      runtimeClient: { async executeAgentTask() { return clientResult; } },
    });
    await assert.rejects(
      () => handler({ workspace_id: WS_ID, payload: { runId: RUN_ID } }),
      (err) => {
        assert.ok(err instanceof JobError);
        assert.equal(err.code, code);
        assert.equal(err.retryable, false);
        return true;
      },
    );
    assert.equal(runsStore.state.finished, null);
  }
});

test('handler maps runtime errors and skips cancelled runs', async () => {
  const runsStore = createRunStore();
  const handler = createAgentRunHandler({
    runsStore,
    runtimeClient: {
      async executeAgentTask() {
        throw Object.assign(new Error('down'), { code: 'runtime_unavailable', retryable: true });
      },
    },
  });
  await assert.rejects(
    () => handler({ payload: { runId: RUN_ID } }),
    (err) => err.code === 'runtime_unavailable' && err.retryable === true,
  );

  const cancelled = createRunStore({ status: 'CANCELLED' });
  const skipped = createAgentRunHandler({
    runsStore: cancelled,
    runtimeClient: { async executeAgentTask() { throw new Error('must not run'); } },
  });
  await skipped({ payload: { runId: RUN_ID } });
  assert.equal(cancelled.state.active, 0);
  assert.equal(cancelled.state.finished, null);

  const missing = createAgentRunHandler({
    runsStore,
    runtimeClient: { async executeAgentTask() { return result(); } },
  });
  await assert.rejects(
    () => missing({ payload: { runId: '99999999-9999-4999-8999-999999999999' } }),
    (err) => err.code === 'run_not_found' && err.retryable === false,
  );
});

test('handler passes model policy, records llm usage and ignores write failures', async () => {
  const runsStore = createRunStore();
  const seen = [];
  const recorded = [];
  const llm = {
    provider: 'bansos',
    model: 'plan-model',
    taskClass: 'planning',
    status: 'ok',
    promptTokens: 10,
    completionTokens: 5,
    totalTokens: 15,
    attempts: 1,
  };
  const handler = createAgentRunHandler({
    runsStore,
    runtimeClient: {
      async executeAgentTask(task, options) {
        seen.push({ task, options });
        return result({ metadata: { modelCalled: true, toolCalled: false, llm } });
      },
    },
    usageService: {
      async checkQuota() {
        return { allowed: true };
      },
      async recordLlmUsage(input) {
        recorded.push(input);
        return input.llm;
      },
    },
    quotaLimits: { enabled: true },
  });
  await handler({ workspace_id: WS_ID, payload: { runId: RUN_ID } });
  assert.deepEqual(seen[0].options, { modelPolicy: runsStore.state.policy });
  assert.equal(recorded.length, 1);
  assert.equal(recorded[0].run.id, RUN_ID);
  assert.deepEqual(recorded[0].llm, llm);
  assert.equal(runsStore.state.finished.status, 'SUCCEEDED');

  const baseStore = createRunStore();
  const noPolicy = createAgentRunHandler({
    runsStore: baseStore,
    runtimeClient: {
      async executeAgentTask(task, options) {
        assert.equal(options, undefined);
        return result({ metadata: { llm } });
      },
    },
    usageService: {
      async checkQuota() {
        return { allowed: true };
      },
      async recordLlmUsage() {
        throw new Error('database secret detail');
      },
    },
    quotaLimits: { enabled: true },
  });
  baseStore.state.policy = null;
  const originalError = console.error;
  console.error = () => {};
  try {
    await noPolicy({ payload: { runId: RUN_ID } });
  } finally {
    console.error = originalError;
  }
  assert.equal(baseStore.state.finished.status, 'SUCCEEDED');
});

test('handler denies run when workspace or workflow quota is exceeded', async () => {
  for (const [scope, code, quotaCode] of [
    ['workspace', 'workspace_quota_exceeded', null],
    ['workflow', 'workflow_quota_exceeded', null],
    ['workflow', 'workflow_cost_budget_exceeded', 'workflow_cost_budget_exceeded'],
  ]) {
    const runsStore = createRunStore();
    let runtimeCalled = false;
    const handler = createAgentRunHandler({
      runsStore,
      runtimeClient: {
        async executeAgentTask() {
          runtimeCalled = true;
          return result();
        },
      },
      usageService: {
        async checkQuota() {
          return { allowed: false, scope, ...(quotaCode ? { code: quotaCode, used: 0.2, limit: 0.1 } : { used: 10, limit: 10 }) };
        },
      },
      quotaLimits: { enabled: true },
    });
    await assert.rejects(
      () => handler({ payload: { runId: RUN_ID } }),
      (err) => err instanceof JobError && err.code === code && err.retryable === false,
    );
    assert.equal(runsStore.state.active, 0);
    assert.equal(runtimeCalled, false);
  }
});

test('dead-letter handler fails open runs and marks timeouts as TIMED_OUT', async () => {
  const failedStore = createRunStore({ status: 'ACTIVE' });
  const onDead = createAgentRunDeadLetterHandler({ runsStore: failedStore });
  await onDead({
    job_type: 'agent.run',
    payload: { runId: RUN_ID },
    last_error_code: 'runtime_error',
  });
  assert.equal(failedStore.state.run.status, 'FAILED');
  assert.equal(failedStore.state.finished.errorCode, 'runtime_error');
  assert.equal(failedStore.state.finished.result, null);

  const timeoutStore = createRunStore({ status: 'ACTIVE' });
  await createAgentRunDeadLetterHandler({ runsStore: timeoutStore })({
    job_type: 'agent.run',
    payload: { runId: RUN_ID },
    last_error_code: 'runtime_timeout',
  });
  assert.equal(timeoutStore.state.run.status, 'TIMED_OUT');
  assert.equal(timeoutStore.state.audits[0].outcome, 'error');
});

test('handler calls onRunFinished for completed and dead-lettered runs and hides callback errors', async () => {
  const notified = [];
  const runsStore = createRunStore();
  const handler = createAgentRunHandler({
    runsStore,
    runtimeClient: { async executeAgentTask() { return result(); } },
    onRunFinished: async (run) => notified.push(run.id),
  });
  await handler({ payload: { runId: RUN_ID } });
  assert.deepEqual(notified, [RUN_ID]);

  const deadStore = createRunStore({ status: 'ACTIVE' });
  const deadNotify = [];
  const original = console.error;
  console.error = () => {};
  try {
    await createAgentRunDeadLetterHandler({
      runsStore: deadStore,
      onRunFinished: async (run) => { deadNotify.push(run.id); throw new Error('details'); },
    })({ job_type: 'agent.run', payload: { runId: RUN_ID }, last_error_code: 'runtime_error' });
  } finally {
    console.error = original;
  }
  assert.deepEqual(deadNotify, [RUN_ID]);
  assert.equal(deadStore.state.run.status, 'FAILED');
});

test('handler calls onUsageRecorded after usage is saved and hides alert errors', async () => {
  const llm = { provider: 'bansos', model: 'plan-model', taskClass: 'planning', status: 'ok' };
  const seen = [];
  const runsStore = createRunStore();
  const handler = createAgentRunHandler({
    runsStore,
    runtimeClient: { async executeAgentTask() { return result({ metadata: { llm } }); } },
    usageService: {
      async checkQuota() { return { allowed: true }; },
      async recordLlmUsage() { return llm; },
    },
    quotaLimits: { enabled: true },
    onUsageRecorded: async (run) => { seen.push(run.id); },
  });
  await handler({ workspace_id: WS_ID, payload: { runId: RUN_ID } });
  assert.deepEqual(seen, [RUN_ID]);

  const failedRecord = [];
  const original = console.error;
  console.error = () => {};
  try {
    const recordFails = createAgentRunHandler({
      runsStore: createRunStore(),
      runtimeClient: { async executeAgentTask() { return result({ metadata: { llm } }); } },
      usageService: {
        async checkQuota() { return { allowed: true }; },
        async recordLlmUsage() { throw new Error('write down'); },
      },
      quotaLimits: { enabled: true },
      onUsageRecorded: async (run) => { failedRecord.push(run.id); },
    });
    await recordFails({ payload: { runId: RUN_ID } });
    assert.deepEqual(failedRecord, [], 'usage alert callback runs only after a saved row');

    const alertFails = createAgentRunHandler({
      runsStore: createRunStore(),
      runtimeClient: { async executeAgentTask() { return result({ metadata: { llm } }); } },
      usageService: {
        async checkQuota() { return { allowed: true }; },
        async recordLlmUsage() { return llm; },
      },
      quotaLimits: { enabled: true },
      onUsageRecorded: async () => { throw new Error('alert down'); },
    });
    await alertFails({ payload: { runId: RUN_ID } });
  } finally {
    console.error = original;
  }
});
