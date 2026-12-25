import test from 'node:test';
import assert from 'node:assert/strict';
import { createObservabilityService, ObservabilityError } from '../src/observability/service.js';
import { createRequestMetrics } from '../src/observability/metrics.js';

const WS = '11111111-1111-4111-8111-111111111111';
const WF = '22222222-2222-4222-8222-222222222222';
const CMD = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const RUN = '55555555-5555-4555-8555-555555555555';
const AUDIT = '66666666-6666-4666-8666-666666666666';

function overviewData(overrides = {}) {
  return {
    workflowCounts: [{ status: 'RUNNING', n: 1 }, { status: 'COMPLETED', n: 2 }],
    recentWorkflows: [{
      id: WF, division: 'genesis', title: 'Build API', status: 'COMPLETED', correlation_id: 'corr-1',
      error_code: null, created_at: '2026-01-01T00:00:00.000Z', finished_at: '2026-01-01T00:01:00.000Z',
    }],
    workflowDuration: { completed: 2, avg_duration_ms: 60000 },
    taskCounts: [{ status: 'SUCCEEDED', n: 3, retried: 1 }, { status: 'RUNNING', n: 1, retried: 0 }],
    runCounts: [{ status: 'SUCCEEDED', n: 3 }, { status: 'FAILED', n: 1 }],
    recentFailures: [{
      id: RUN, workflow_id: WF, agent_id: 'agent-1', division: 'genesis', status: 'FAILED',
      error_code: 'task_failed', created_at: '2026-01-01T00:00:00.000Z',
    }],
    jobCounts: [{ queue: 'genesis', status: 'pending', n: 2 }, { queue: 'genesis', status: 'dead_letter', n: 1 }],
    staleLeases: 1,
    workflowApprovals: [{ id: 'appr-1', gate: 'plan', workflow_id: WF, division: 'genesis', title: 'Build API', created_at: '2026-01-01T00:00:00.000Z' }],
    commandApprovals: [{ id: 'cappr-1', gate: 'aegis_handoff', command_id: CMD, title: 'Build and assess', divisions: ['genesis', 'aegis'], created_at: '2026-01-01T00:00:00.000Z' }],
    commandCounts: [{ status: 'RUNNING', n: 1 }],
    recentAudit: [{ id: AUDIT, action: 'workflow.complete', resource_type: 'workflow', resource_id: WF, division: 'core', outcome: 'ok', created_at: '2026-01-01T00:00:00.000Z' }],
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = { role: 'owner', audit: [], trace: { workflows: [], tasks: [], runs: [], usage: [], jobs: [] }, calls: [] };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getOverview(options) {
      state.calls.push(['getOverview', options]);
      return overviewData();
    },
    async listAudit(options) {
      state.calls.push(['listAudit', options]);
      return state.audit;
    },
    async getTrace(options) {
      state.calls.push(['getTrace', options]);
      return state.trace;
    },
  };
  return Object.assign(base, overrides);
}

async function expectObservabilityError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ObservabilityError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('getOverview aggregates persisted counts, approvals, usage, notifications and API metrics', async () => {
  const store = fakeStore();
  const metrics = createRequestMetrics({ now: () => 0 });
  const service = createObservabilityService({
    store,
    usageService: {
      async getUsage() {
        return {
          summary: { requests: 3, estimatedCostUsd: 0 },
          quota: { workspace: { status: 'ok', used: 3, limit: 500 } },
          recent: [],
        };
      },
    },
    notificationService: { async getUnreadCount() { return 4; } },
    requestMetrics: metrics,
  });
  const overview = await service.getOverview(USER, WS);
  assert.deepEqual(store.state.calls[0][1], { workspaceId: WS, divisions: ['genesis', 'aegis'] });
  assert.equal(overview.scope.divisions.length, 2);
  assert.equal(overview.workflows.total, 3);
  assert.equal(overview.workflows.active, 1);
  assert.equal(overview.workflows.byStatus.COMPLETED, 2);
  assert.equal(overview.workflows.avgCompletedDurationMs, 60000);
  assert.equal(overview.tasks.total, 4);
  assert.equal(overview.tasks.retried, 1);
  assert.equal(overview.runs.total, 4);
  assert.equal(overview.runs.failed, 1);
  assert.equal(overview.runs.recentFailures.length, 1);
  assert.equal(overview.queue.pending, 2);
  assert.equal(overview.queue.deadLetter, 1);
  assert.equal(overview.queue.staleLeases, 1);
  assert.equal(overview.commands.total, 1);
  assert.equal(overview.approvals.pendingWorkflow, 1);
  assert.equal(overview.approvals.pendingCommand, 1);
  assert.equal(overview.approvals.pendingTotal, 2);
  assert.equal(overview.notifications.unread, 4);
  assert.deepEqual(overview.usage.quota.workspace.status, 'ok');
  assert.equal(overview.audit.recent.length, 1);
  assert.equal(overview.audit.recent[0].action, 'workflow.complete');
  assert.equal(overview.api.requests, 0);

  store.state.role = 'developer';
  await service.getOverview(USER, WS);
  assert.deepEqual(store.state.calls.at(-1)[1].divisions, ['genesis']);
  await expectObservabilityError(() => service.getOverview('outsider', WS), 'workspace_not_found', 404);
  await expectObservabilityError(() => service.getOverview(USER, 'bad'), 'workspace_not_found', 404);
});

test('overview hides optional summary failures and works without optional services', async () => {
  const store = fakeStore();
  const original = console.error;
  console.error = () => {};
  try {
    const service = createObservabilityService({
      store,
      usageService: { async getUsage() { throw new Error('usage down'); } },
      notificationService: { async getUnreadCount() { throw new Error('notify down'); } },
    });
    const overview = await service.getOverview(USER, WS);
    assert.equal(overview.usage, null);
    assert.equal(overview.notifications.unread, 0);
    assert.equal(overview.api, null);
  } finally {
    console.error = original;
  }
});

test('listAudit validates filters, enforces division read policy and maps rows', async () => {
  const store = fakeStore();
  store.state.audit = [{
    id: AUDIT, workspace_id: WS, actor_user_id: USER, action: 'command.plan', resource_type: 'command',
    resource_id: CMD, division: 'core', outcome: 'ok', metadata: { divisions: ['genesis'] },
    created_at: '2026-01-01T00:00:00.000Z',
  }];
  const service = createObservabilityService({ store });
  const events = await service.listAudit(USER, WS, {
    action: 'command.plan', outcome: 'ok', division: 'core', resourceType: 'command', limit: '10',
  });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0].metadata, { divisions: ['genesis'] });
  assert.equal(store.state.calls.at(-1)[1].limit, 10);
  assert.equal(store.state.calls.at(-1)[1].division, 'core');

  for (const [filters, code] of [
    [{ action: 'Bad Action' }, 'invalid_action'],
    [{ outcome: 'maybe' }, 'invalid_outcome'],
    [{ division: 'core' }, null],
    [{ division: 'genesis' }, null],
    [{ division: 'other' }, 'invalid_division'],
    [{ resourceType: 'Bad-Type' }, 'invalid_resource_type'],
    [{ limit: '0' }, 'invalid_limit'],
    [{ limit: '101' }, 'invalid_limit'],
  ]) {
    if (code === null) {
      await service.listAudit(USER, WS, filters);
    } else {
      await expectObservabilityError(() => service.listAudit(USER, WS, filters), code, 400);
    }
  }

  store.state.role = 'developer';
  await service.listAudit(USER, WS, { division: 'genesis' });
  await service.listAudit(USER, WS, { division: 'core' });
  await expectObservabilityError(() => service.listAudit(USER, WS, { division: 'aegis' }), 'forbidden', 403);
  store.state.role = 'owner';
  await service.listAudit(USER, WS, { division: 'aegis' });
  await expectObservabilityError(() => service.listAudit('outsider', WS, {}), 'workspace_not_found', 404);
});

test('getTrace validates the correlation id, scopes by division and maps safe fields', async () => {
  const store = fakeStore();
  store.state.trace = {
    workflows: [{
      id: WF, division: 'genesis', title: 'Build API', status: 'COMPLETED', correlation_id: 'corr-1',
      error_code: null, created_at: '2026-01-01T00:00:00.000Z', started_at: null, finished_at: null,
    }],
    tasks: [{
      id: 'task-1', workflow_id: WF, task_key: 'requirements', title: 'Requirements', status: 'SUCCEEDED',
      attempt_count: 1, run_id: RUN, error_code: null, started_at: null, finished_at: null,
    }],
    runs: [{
      id: RUN, workflow_id: WF, task_id: 'task-1', agent_id: 'agent-1', division: 'genesis',
      status: 'SUCCEEDED', error_code: null, started_at: null, finished_at: null, created_at: '2026-01-01T00:00:00.000Z',
    }],
    jobs: [{
      id: 'job-1', queue: 'genesis', job_type: 'workflow.tick', status: 'succeeded', attempts: 1,
      max_attempts: 3, last_error_code: null, correlation_id: 'corr-1', created_at: '2026-01-01T00:00:00.000Z',
      finished_at: null,
    }],
    usage: [{
      workflow_id: WF, task_id: 'task-1', run_id: RUN, provider: 'bansos', model: 'model-a', task_class: 'planning',
      status: 'ok', prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, latency_ms: 100,
      estimated_cost_usd: '0.000001', attempts: 1, error_code: null, created_at: '2026-01-01T00:00:00.000Z',
    }],
  };
  const service = createObservabilityService({ store });
  const trace = await service.getTrace(USER, WS, 'corr-1');
  assert.equal(trace.correlationId, 'corr-1');
  assert.equal(trace.workflows[0].id, WF);
  assert.equal(trace.tasks[0].attemptCount, 1);
  assert.equal(trace.runs[0].agentId, 'agent-1');
  assert.equal(trace.jobs[0].jobType, 'workflow.tick');
  assert.equal(trace.usage[0].estimatedCostUsd, 0.000001);
  assert.equal(JSON.stringify(trace).includes('payload'), false);

  store.state.role = 'developer';
  await service.getTrace(USER, WS, 'corr-1');
  assert.deepEqual(store.state.calls.at(-1)[1].divisions, ['genesis']);

  await expectObservabilityError(() => service.getTrace(USER, WS, 'bad id!'), 'invalid_correlation_id', 400);
  await expectObservabilityError(() => service.getTrace(USER, WS, ''), 'invalid_correlation_id', 400);
  store.state.role = 'owner';
  store.state.trace = { workflows: [], tasks: [], runs: [], usage: [], jobs: [] };
  await expectObservabilityError(() => service.getTrace(USER, WS, 'corr-missing'), 'trace_not_found', 404);
  store.state.trace = {
    workflows: [], tasks: [], runs: [], usage: [],
    jobs: [{ id: 'j', queue: 'genesis', job_type: 'workflow.tick', status: 'pending', attempts: 0, max_attempts: 3, last_error_code: null, correlation_id: 'c', created_at: null, finished_at: null }],
  };
  assert.equal((await service.getTrace(USER, WS, 'corr-jobs')).jobs.length, 1);
  await expectObservabilityError(() => service.getTrace('outsider', WS, 'corr-1'), 'workspace_not_found', 404);
});

test('request metrics count requests, errors, latency and uptime', () => {
  let current = 1000;
  const metrics = createRequestMetrics({ now: () => current });
  function res(statusCode) {
    return { statusCode, cb: null, on(event, cb) { if (event === 'finish') this.cb = cb; } };
  }
  const ok = res(200);
  metrics.middleware({}, ok, () => {});
  current += 20;
  ok.cb();
  let snapshot = metrics.snapshot();
  assert.equal(snapshot.requests, 1);
  assert.equal(snapshot.errors, 0);
  assert.equal(snapshot.errorRate, 0);
  assert.equal(snapshot.avgLatencyMs, 20);
  assert.equal(snapshot.maxLatencyMs, 20);

  const failed = res(500);
  metrics.middleware({}, failed, () => {});
  current += 40;
  failed.cb();
  snapshot = metrics.snapshot();
  assert.equal(snapshot.requests, 2);
  assert.equal(snapshot.errors, 1);
  assert.equal(snapshot.errorRate, 0.5);
  assert.equal(snapshot.avgLatencyMs, 30);
  assert.equal(snapshot.maxLatencyMs, 40);
  current += 9000;
  assert.equal(metrics.snapshot().uptimeSeconds, 9);
});
