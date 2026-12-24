import test from 'node:test';
import assert from 'node:assert/strict';
import { createRunService, RunError } from '../src/runs/service.js';

const USER = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const AGENT = '33333333-3333-4333-8333-333333333333';
const RUN = '44444444-4444-4444-8444-444444444444';

function task(overrides = {}) {
  return {
    contractVersion: '1.0',
    taskId: '55555555-5555-4555-8555-555555555555',
    workspaceId: WS,
    workflowId: '66666666-6666-4666-8666-666666666666',
    agentId: AGENT,
    division: 'genesis',
    objective: 'Plan the backend work.',
    inputs: [],
    constraints: [],
    ...overrides,
  };
}

function row(overrides = {}) {
  return {
    id: RUN,
    workspace_id: WS,
    agent_id: AGENT,
    agent_version_id: '77777777-7777-4777-8777-777777777777',
    task_id: '55555555-5555-4555-8555-555555555555',
    workflow_id: '66666666-6666-4666-8666-666666666666',
    division: 'genesis',
    contract_version: '1.0',
    status: 'CREATED',
    task: task(),
    result: null,
    error_code: null,
    error_message: null,
    idempotency_key: 'key-1',
    correlation_id: 'corr-1',
    created_at: '2026-12-24T00:00:00.000Z',
    started_at: null,
    finished_at: null,
    updated_at: '2026-12-24T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const audits = [];
  const base = {
    audits,
    role: 'developer',
    async getMembership() {
      return this.role;
    },
    async getAgent() {
      return { id: AGENT, lifecycle_state: 'active', division: 'genesis' };
    },
    async listRuns() {
      return [row()];
    },
    async getRun() {
      return row();
    },
    async createRunWithJob({ task: t, idempotencyKey, correlationId }) {
      return {
        status: 'created',
        run: row({ task: t, idempotency_key: idempotencyKey, correlation_id: correlationId }),
      };
    },
    async cancelRun() {
      return { status: 'ok', run: row({ status: 'CANCELLED' }) };
    },
    async audit(event) {
      audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectRunError(promise, code, status) {
  await assert.rejects(promise, (err) => {
    assert.ok(err instanceof RunError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('createRun validates input, permissions and idempotency', async () => {
  const store = fakeStore();
  const service = createRunService({ store });

  const created = await service.createRun(USER, WS, AGENT, {
    task: task(),
    idempotencyKey: 'key-1',
  });
  assert.equal(created.status, 'created');
  assert.equal(created.run.status, 'CREATED');
  assert.equal(store.audits[0].action, 'agent.run.create');
  assert.equal(store.audits[0].metadata.division, 'genesis');

  await expectRunError(service.createRun(USER, WS, AGENT, { task: task({ objective: '' }) }), 'invalid_agent_task', 400);
  await expectRunError(
    service.createRun(USER, WS, AGENT, { task: task({ agentId: '99999999-9999-4999-8999-999999999999' }) }),
    'task_mismatch',
    400,
  );
  await expectRunError(
    service.createRun(USER, WS, AGENT, { task: task(), idempotencyKey: 'bad key!' }),
    'invalid_idempotency_key',
    400,
  );
  await expectRunError(service.createRun(USER, 'not-a-uuid', AGENT, { task: task() }), 'workspace_not_found', 404);
  await expectRunError(service.createRun(USER, WS, 'not-a-uuid', { task: task() }), 'agent_not_found', 404);

  store.role = null;
  await expectRunError(service.createRun(USER, WS, AGENT, { task: task() }), 'workspace_not_found', 404);
  store.role = 'viewer';
  await expectRunError(service.createRun(USER, WS, AGENT, { task: task() }), 'forbidden', 403);

  const replayStore = fakeStore({
    async createRunWithJob() {
      return { status: 'replay', run: row() };
    },
  });
  const replay = await createRunService({ store: replayStore }).createRun(USER, WS, AGENT, {
    task: task(),
    idempotencyKey: 'key-1',
  });
  assert.equal(replay.status, 'replay');
  assert.equal(replayStore.audits.length, 0);

  const failStore = fakeStore({
    async createRunWithJob() {
      return { status: 'agent_not_active' };
    },
  });
  await expectRunError(
    createRunService({ store: failStore }).createRun(USER, WS, AGENT, { task: task() }),
    'agent_not_active',
    409,
  );
});

test('listRuns, getRun and cancelRun enforce permissions and states', async () => {
  const store = fakeStore();
  const service = createRunService({ store });
  assert.equal((await service.listRuns(USER, WS, AGENT, {})).length, 1);
  assert.equal((await service.getRun(USER, WS, AGENT, RUN)).id, RUN);
  assert.equal((await service.cancelRun(USER, WS, AGENT, RUN)).status, 'CANCELLED');

  await expectRunError(service.listRuns(USER, WS, AGENT, { status: 'RUNNING' }), 'invalid_status', 400);
  assert.ok(store.audits.some((a) => a.action === 'agent.run.cancel' && a.outcome === 'ok'));

  store.getRun = async () => null;
  await expectRunError(service.getRun(USER, WS, AGENT, RUN), 'run_not_found', 404);
  store.getMembership = async () => null;
  await expectRunError(service.listRuns(USER, WS, AGENT, {}), 'workspace_not_found', 404);

  const locked = createRunService({
    store: fakeStore({
      async cancelRun() {
        return { status: 'run_not_cancellable' };
      },
    }),
  });
  await expectRunError(locked.cancelRun(USER, WS, AGENT, RUN), 'run_not_cancellable', 409);
});
