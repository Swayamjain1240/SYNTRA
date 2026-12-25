import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkflowEngine } from '../src/workflows/engine.js';
import { createWorkflowTickHandler } from '../src/jobs/workflow-tick-handler.js';
import { JobError } from '../src/jobs/worker.js';

const WF = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';

function fakes() {
  const state = { audits: [], tickCalls: [], memoryCalls: [], enqueued: [] };
  const workflowStore = {
    state,
    async audit(event) { state.audits.push(event); },
    async getTaskByRun({ runId }) { return runId === RUN ? { id: 'task-1', workflow_id: WF } : null; },
  };
  const engineStore = {
    state,
    info: { id: WF, workspace_id: WS, division: 'genesis', status: 'RUNNING', correlation_id: 'corr-1' },
    tickResult: { outcome: 'progress', workflowStatus: 'RUNNING', events: [] },
    async getWorkflowInfo() { return this.info; },
    async tickWorkflow(payload) { state.tickCalls.push(payload); return this.tickResult; },
  };
  const memoryStore = {
    state,
    async listActive(payload) {
      state.memoryCalls.push(payload);
      return [{ key: 'note-1', content: 'Remember this.' }];
    },
  };
  const jobStore = {
    state,
    async enqueue(payload) { state.enqueued.push(payload); return { id: 'job-1' }; },
  };
  return { state, workflowStore, engineStore, memoryStore, jobStore };
}

test('tick no-ops for bad ids, missing workflows and non-running workflows', async () => {
  const f = fakes();
  const engine = createWorkflowEngine({
    workflowStore: f.workflowStore, engineStore: f.engineStore, memoryStore: f.memoryStore, jobStore: f.jobStore,
  });
  assert.deepEqual(await engine.tick('bad'), { outcome: 'noop' });
  f.engineStore.info = null;
  assert.deepEqual(await engine.tick(WF), { outcome: 'noop', workflowStatus: null });
  f.engineStore.info = { ...fakes().engineStore.info, status: 'PAUSED' };
  assert.deepEqual(await engine.tick(WF), { outcome: 'noop', workflowStatus: 'PAUSED' });
  assert.equal(f.state.tickCalls.length, 0);
  assert.equal(f.state.memoryCalls.length, 0);
});

test('tick loads scoped memory, passes options and audits safe events', async () => {
  const f = fakes();
  f.engineStore.tickResult = {
    outcome: 'progress',
    workflowStatus: 'RUNNING',
    events: [
      { action: 'workflow.task_dispatch', outcome: 'ok', taskKey: 'a', attempt: 1 },
      { action: 'workflow.task_complete', outcome: 'error', taskKey: 'a', errorCode: 'runtime_error', attempt: 1 },
    ],
  };
  const engine = createWorkflowEngine({
    workflowStore: f.workflowStore,
    engineStore: f.engineStore,
    memoryStore: f.memoryStore,
    jobStore: f.jobStore,
    jobMaxAttempts: 4,
    retryDelayMs: 250,
  });
  const result = await engine.tick(WF);
  assert.equal(result.outcome, 'progress');
  assert.deepEqual(f.state.memoryCalls[0], { workspaceId: WS, division: 'genesis', workflowId: WF, limit: 5 });
  assert.deepEqual(f.state.tickCalls[0], {
    workflowId: WF,
    memoryEntries: [{ key: 'note-1', content: 'Remember this.' }],
    jobMaxAttempts: 4,
    retryDelayMs: 250,
  });
  assert.equal(f.state.audits.length, 2);
  assert.equal(f.state.audits[0].action, 'workflow.task_dispatch');
  assert.equal(f.state.audits[0].outcome, 'ok');
  assert.equal(f.state.audits[0].resourceId, WF);
  assert.deepEqual(f.state.audits[0].metadata, { taskKey: 'a', errorCode: null, attempt: 1 });
  assert.deepEqual(f.state.audits[1].metadata, { taskKey: 'a', errorCode: 'runtime_error', attempt: 1 });
});

test('tick continues when memory or audit stores fail', async () => {
  const f = fakes();
  f.memoryStore.listActive = async () => { throw new Error('memory down'); };
  f.workflowStore.audit = async () => { throw new Error('audit down'); };
  f.engineStore.tickResult = {
    outcome: 'waiting', workflowStatus: 'RUNNING',
    events: [{ action: 'workflow.complete', outcome: 'ok' }],
  };
  const engine = createWorkflowEngine({
    workflowStore: f.workflowStore, engineStore: f.engineStore, memoryStore: f.memoryStore,
  });
  const original = console.error;
  console.error = () => {};
  try {
    const result = await engine.tick(WF);
    assert.equal(result.outcome, 'waiting');
    assert.deepEqual(f.state.tickCalls[0].memoryEntries, []);
  } finally {
    console.error = original;
  }
});

test('scheduleForRun only enqueues ticks for workflow tasks', async () => {
  const f = fakes();
  const engine = createWorkflowEngine({
    workflowStore: f.workflowStore, engineStore: f.engineStore, jobStore: f.jobStore,
  });
  const run = { id: RUN, workspace_id: WS, workflow_id: WF, division: 'genesis', correlation_id: 'corr-1' };
  assert.equal(await engine.scheduleForRun(run), true);
  assert.deepEqual(f.state.enqueued[0], {
    workspaceId: WS,
    queue: 'genesis',
    jobType: 'workflow.tick',
    payload: { workflowId: WF },
    maxAttempts: 3,
    correlationId: 'corr-1',
  });
  assert.equal(await engine.scheduleForRun({ ...run, id: 'not-a-task-run' }), false);
  assert.equal(f.state.enqueued.length, 1);
  const noJobStore = createWorkflowEngine({ workflowStore: f.workflowStore, engineStore: f.engineStore });
  assert.equal(await noJobStore.scheduleForRun(run), false);
});

test('workflow tick handler validates payload and maps engine errors', async () => {
  const calls = [];
  const handler = createWorkflowTickHandler({ workflowEngine: { async tick(id) { calls.push(id); } } });
  await handler({ payload: { workflowId: WF } });
  assert.deepEqual(calls, [WF]);
  for (const payload of [null, {}, { workflowId: 'bad' }]) {
    await assert.rejects(
      () => handler({ payload }),
      (err) => err instanceof JobError && err.code === 'invalid_job_payload' && err.retryable === false,
    );
  }
  const failing = createWorkflowTickHandler({
    workflowEngine: { async tick() { throw new Error('db down secret'); } },
  });
  await assert.rejects(
    () => failing({ payload: { workflowId: WF } }),
    (err) => err instanceof JobError && err.code === 'workflow_tick_failed' && err.retryable === true,
  );
});

test('workflow tick handler notifies terminal outcomes and hides notification errors', async () => {
  const finished = [];
  const completed = createWorkflowTickHandler({
    workflowEngine: {
      async tick() {
        return { outcome: 'completed', workflowStatus: 'COMPLETED', events: [{ action: 'workflow.complete', outcome: 'ok' }] };
      },
    },
    notificationService: {
      async notifyWorkflowFinished(input) {
        finished.push(input);
        return 1;
      },
    },
  });
  await completed({ workspace_id: WS, payload: { workflowId: WF } });
  assert.deepEqual(finished, [{ workspaceId: WS, workflowId: WF, outcome: 'completed' }]);

  const failed = createWorkflowTickHandler({
    workflowEngine: {
      async tick() {
        return { outcome: 'failed', workflowStatus: 'FAILED', events: [{ action: 'workflow.failed', outcome: 'error' }] };
      },
    },
    notificationService: {
      async notifyWorkflowFinished(input) {
        finished.push(input);
        return 1;
      },
    },
  });
  await failed({ payload: { workflowId: WF } });
  assert.deepEqual(finished[1], { workspaceId: null, workflowId: WF, outcome: 'failed' });

  const running = createWorkflowTickHandler({
    workflowEngine: {
      async tick() {
        return { outcome: 'progress', workflowStatus: 'RUNNING', events: [{ action: 'workflow.task_dispatch', outcome: 'ok' }] };
      },
    },
    notificationService: {
      async notifyWorkflowFinished() {
        throw new Error('must not be called');
      },
    },
  });
  await running({ payload: { workflowId: WF } });

  const original = console.error;
  console.error = () => {};
  try {
    const broken = createWorkflowTickHandler({
      workflowEngine: {
        async tick() {
          return { outcome: 'completed', events: [{ action: 'workflow.complete' }] };
        },
      },
      notificationService: {
        async notifyWorkflowFinished() {
          throw new Error('notification down');
        },
      },
    });
    await broken({ workspace_id: WS, payload: { workflowId: WF } });
  } finally {
    console.error = original;
  }
});
