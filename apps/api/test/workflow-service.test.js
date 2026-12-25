import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkflowService, WorkflowError } from '../src/workflows/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const WF = '22222222-2222-4222-8222-222222222222';
const WF_AEGIS = '33333333-3333-4333-8333-333333333333';
const AGENT = '44444444-4444-4444-8444-444444444444';
const APPROVAL = '55555555-5555-4555-8555-555555555555';
const USER = '66666666-6666-4666-8666-666666666666';

function wfRow(overrides = {}) {
  return {
    id: WF,
    workspace_id: WS,
    division: 'genesis',
    title: 'Build API',
    objective: 'Build the API.',
    status: 'DRAFT',
    idempotency_key: null,
    correlation_id: 'corr-1',
    max_parallel_tasks: 2,
    error_code: null,
    error_message: null,
    created_by_user_id: USER,
    created_at: '2026-01-01T00:00:00.000Z',
    started_at: null,
    finished_at: null,
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function detailRow(workflowOverrides = {}) {
  return {
    workflow: wfRow(workflowOverrides),
    tasks: [{
      id: '77777777-7777-4777-8777-777777777777',
      task_key: 'a',
      position: 0,
      title: 'Task A',
      objective: 'Do A.',
      capability: 'project.planning',
      agent_id: AGENT,
      status: 'PENDING',
      max_attempts: 2,
      attempt_count: 0,
      run_id: null,
      result_summary: null,
      error_code: null,
      error_message: null,
      ready_at: null,
      started_at: null,
      finished_at: null,
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    }],
    dependencies: [],
    approvals: [{
      id: APPROVAL,
      gate: 'plan',
      status: 'PENDING',
      scope: { taskCount: 1 },
      requested_by_user_id: USER,
      decided_by_user_id: null,
      decision_note: null,
      created_at: '2026-01-01T00:00:00.000Z',
      decided_at: null,
    }],
    checkpoints: [{
      id: '88888888-8888-4888-8888-888888888888',
      sequence: 1,
      label: 'planned',
      state: { workflowStatus: 'AWAITING_APPROVAL' },
      created_at: '2026-01-01T00:00:00.000Z',
    }],
  };
}

function fakeStore(overrides = {}) {
  const state = { audits: [], role: 'developer', workflow: wfRow(), calls: [] };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getWorkflowBase({ workspaceId, workflowId }) {
      if (workspaceId !== WS) return null;
      if (workflowId === WF) return state.workflow;
      if (workflowId === WF_AEGIS) return wfRow({ id: WF_AEGIS, division: 'aegis', title: 'Assess', objective: 'Assess.' });
      return null;
    },
    async getWorkflowDetail({ workspaceId, workflowId }) {
      if (workspaceId !== WS) return null;
      if (workflowId === WF) return detailRow({ status: state.workflow.status });
      if (workflowId === WF_AEGIS) return detailRow({ id: WF_AEGIS, division: 'aegis' });
      return null;
    },
    async listWorkflows(options) {
      state.calls.push(['listWorkflows', options]);
      return [wfRow()];
    },
    async listActiveAgents(options) {
      state.calls.push(['listActiveAgents', options]);
      return [{ id: AGENT, capabilities: ['project.planning', 'code.implementation', 'quality.verification'] }];
    },
    async createWorkflow(payload) {
      state.calls.push(['createWorkflow', payload]);
      return {
        status: state.createStatus ?? 'ok',
        workflow: wfRow({
          division: payload.workflow.division,
          title: payload.workflow.title,
          objective: payload.workflow.objective,
          idempotency_key: payload.workflow.idempotencyKey,
          correlation_id: payload.workflow.correlationId,
          max_parallel_tasks: payload.workflow.maxParallelTasks,
        }),
      };
    },
    async planWorkflow(payload) {
      state.calls.push(['planWorkflow', payload]);
      const status = state.planStatus ?? 'ok';
      if (status === 'ok') state.workflow = { ...state.workflow, status: 'AWAITING_APPROVAL' };
      return { status, workflowStatus: 'AWAITING_APPROVAL' };
    },
    async startWorkflow(payload) {
      state.calls.push(['startWorkflow', payload]);
      if (![WF, WF_AEGIS].includes(payload.workflowId)) return { status: 'workflow_not_found' };
      return { status: state.actionStatus ?? 'ok', workflowStatus: 'RUNNING' };
    },
    async decideApproval(payload) {
      state.calls.push(['decideApproval', payload]);
      if (![WF, WF_AEGIS].includes(payload.workflowId)) return { status: 'workflow_not_found' };
      return { status: state.actionStatus ?? 'ok', decision: payload.decision === 'approved' ? 'APPROVED' : 'REJECTED' };
    },
    async pauseWorkflow(payload) {
      state.calls.push(['pauseWorkflow', payload]);
      if (![WF, WF_AEGIS].includes(payload.workflowId)) return { status: 'workflow_not_found' };
      return { status: state.actionStatus ?? 'ok' };
    },
    async resumeWorkflow(payload) {
      state.calls.push(['resumeWorkflow', payload]);
      if (![WF, WF_AEGIS].includes(payload.workflowId)) return { status: 'workflow_not_found' };
      return { status: state.actionStatus ?? 'ok' };
    },
    async cancelWorkflow(payload) {
      state.calls.push(['cancelWorkflow', payload]);
      if (![WF, WF_AEGIS].includes(payload.workflowId)) return { status: 'workflow_not_found' };
      return { status: state.actionStatus ?? 'ok' };
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectWorkflowError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof WorkflowError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('createWorkflow validates input, division role and idempotency replay', async () => {
  const store = fakeStore();
  const service = createWorkflowService({ store, newId: () => 'corr-new' });
  const created = await service.createWorkflow(USER, WS, {
    division: 'genesis',
    title: ' Build API ',
    objective: ' Build the API. ',
    maxParallelTasks: 2,
    idempotencyKey: 'key-1',
  });
  assert.equal(created.status, 'ok');
  assert.equal(created.workflow.title, 'Build API');
  assert.equal(created.workflow.status, 'DRAFT');
  assert.equal(created.workflow.maxParallelTasks, 2);
  assert.equal(created.workflow.correlationId, 'corr-new');
  assert.equal(store.state.audits[0].action, 'workflow.create');
  assert.equal(store.state.audits[0].metadata.division, 'genesis');
  assert.deepEqual(store.state.calls[0][1].workflow.division, 'genesis');

  store.state.createStatus = 'replay';
  const replay = await service.createWorkflow(USER, WS, { division: 'genesis', title: 'Build API', objective: 'Build the API.' });
  assert.equal(replay.status, 'replay');
  assert.equal(store.state.audits.length, 1, 'replay does not audit a second create');

  store.state.role = 'viewer';
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'genesis', title: 'A', objective: 'B' }), 'forbidden', 403);
  store.state.role = 'developer';
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'aegis', title: 'A', objective: 'B' }), 'forbidden', 403);
  store.state.createStatus = 'ok';
  store.state.role = 'security_analyst';
  assert.equal((await service.createWorkflow(USER, WS, { division: 'aegis', title: 'A', objective: 'B' })).status, 'ok');
  store.state.role = 'security_analyst';
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'genesis', title: 'A', objective: 'B' }), 'forbidden', 403);

  store.state.role = 'developer';
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'core', title: 'A', objective: 'B' }), 'invalid_division', 400);
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'genesis', title: '', objective: 'B' }), 'invalid_title', 400);
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'genesis', title: 'A', objective: '' }), 'invalid_objective', 400);
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'genesis', title: 'A', objective: 'B', maxParallelTasks: 21 }), 'invalid_max_parallel_tasks', 400);
  await expectWorkflowError(() => service.createWorkflow(USER, WS, { division: 'genesis', title: 'A', objective: 'B', idempotencyKey: 'bad key!' }), 'invalid_idempotency_key', 400);
  await expectWorkflowError(() => service.createWorkflow('outsider', WS, { division: 'genesis', title: 'A', objective: 'B' }), 'workspace_not_found', 404);
  await expectWorkflowError(() => service.createWorkflow(USER, 'not-a-uuid', { division: 'genesis', title: 'A', objective: 'B' }), 'workspace_not_found', 404);
});

test('list and get enforce division read policy and map detail rows', async () => {
  const store = fakeStore();
  const service = createWorkflowService({ store });
  assert.equal((await service.getWorkflow(USER, WS, WF)).tasks[0].taskKey, 'a');
  assert.equal((await service.getWorkflow(USER, WS, WF)).approvals[0].status, 'PENDING');
  assert.equal((await service.getWorkflow(USER, WS, WF)).checkpoints[0].label, 'planned');

  assert.equal((await service.listWorkflows(USER, WS, {})).length, 1);
  assert.deepEqual(store.state.calls.at(-1)[1].divisions, ['genesis']);
  await expectWorkflowError(() => service.listWorkflows(USER, WS, { division: 'aegis' }), 'forbidden', 403);
  await expectWorkflowError(() => service.listWorkflows(USER, WS, { status: 'BOGUS' }), 'invalid_status', 400);
  await expectWorkflowError(() => service.getWorkflow(USER, WS, WF_AEGIS), 'forbidden', 403);
  await expectWorkflowError(() => service.getWorkflow(USER, WS, '99999999-9999-4999-8999-999999999999'), 'workflow_not_found', 404);
  await expectWorkflowError(() => service.getWorkflow(USER, WS, 'bad'), 'workflow_not_found', 404);

  store.state.role = 'viewer';
  assert.equal((await service.listWorkflows(USER, WS, { division: 'aegis' })).length, 1);
  assert.equal((await service.getWorkflow(USER, WS, WF_AEGIS)).division, 'aegis');

  store.state.role = 'security_analyst';
  assert.equal((await service.getWorkflow(USER, WS, WF_AEGIS)).division, 'aegis');
  await expectWorkflowError(() => service.getWorkflow(USER, WS, WF), 'forbidden', 403);
});

test('planWorkflow selects agents, maps plan errors and audits the plan', async () => {
  const store = fakeStore();
  const service = createWorkflowService({ store });
  const planned = await service.planWorkflow(USER, WS, WF, { requireApproval: true });
  assert.equal(planned.status, 'AWAITING_APPROVAL');
  assert.deepEqual(planned.tasks[0].dependsOn, []);
  assert.deepEqual(store.state.calls.find((c) => c[0] === 'listActiveAgents')[1], {
    workspaceId: WS,
    division: 'genesis',
  });
  const planCall = store.state.calls.find((c) => c[0] === 'planWorkflow')[1];
  assert.equal(planCall.tasks[0].agentId, AGENT);
  assert.equal(planCall.requireApproval, true);
  assert.equal(store.state.audits.at(-1).action, 'workflow.plan');
  assert.equal(store.state.audits.at(-1).metadata.taskCount, 3);

  store.state.workflow = wfRow({ status: 'DRAFT' });
  await expectWorkflowError(() => service.planWorkflow(USER, WS, WF, { unknown: 1 }), 'invalid_plan', 400);
  await expectWorkflowError(() => service.planWorkflow(USER, WS, WF, {
    tasks: [{ key: 'a', title: 'A', capability: 'missing.capability' }],
  }), 'no_eligible_agent', 409);

  store.state.workflow = wfRow({ status: 'RUNNING' });
  await expectWorkflowError(() => service.planWorkflow(USER, WS, WF, {}), 'workflow_not_plannable', 409);
  store.state.workflow = wfRow();
  store.state.planStatus = 'ok';
  store.state.planStatus = 'agent_not_eligible';
  await expectWorkflowError(() => service.planWorkflow(USER, WS, WF, {}), 'agent_not_eligible', 409);
  assert.ok(store.state.audits.some((a) => a.action === 'workflow.plan' && a.outcome === 'denied' && a.metadata.reason === 'agent_not_eligible'));
});

test('start, approval, pause, resume and cancel map state errors and audit success', async () => {
  const store = fakeStore();
  const service = createWorkflowService({ store });
  await service.startWorkflow(USER, WS, WF);
  assert.equal(store.state.audits.at(-1).action, 'workflow.start');

  await service.decideApproval(USER, WS, WF, APPROVAL, { decision: 'approved', note: 'Looks good.' });
  const approvalCall = store.state.calls.find((c) => c[0] === 'decideApproval')[1];
  assert.equal(approvalCall.decision, 'approved');
  assert.equal(approvalCall.note, 'Looks good.');
  assert.equal(store.state.audits.at(-1).action, 'workflow.approval');
  assert.deepEqual(store.state.audits.at(-1).metadata, { approvalId: APPROVAL, decision: 'APPROVED' });
  assert.equal(JSON.stringify(store.state.audits.at(-1)).includes('Looks good'), false);

  await service.decideApproval(USER, WS, WF, APPROVAL, { decision: 'rejected' });
  assert.equal(store.state.calls.filter((c) => c[0] === 'decideApproval').at(-1)[1].note, null);

  await expectWorkflowError(() => service.decideApproval(USER, WS, WF, APPROVAL, { decision: 'maybe' }), 'invalid_decision', 400);
  await expectWorkflowError(() => service.decideApproval(USER, WS, WF, APPROVAL, { decision: 'approved', note: 'x'.repeat(1001) }), 'invalid_decision_note', 400);
  await expectWorkflowError(() => service.decideApproval(USER, WS, WF, 'bad', { decision: 'approved' }), 'approval_not_found', 404);

  await service.pauseWorkflow(USER, WS, WF);
  await service.resumeWorkflow(USER, WS, WF);
  await service.cancelWorkflow(USER, WS, WF);
  const actions = store.state.audits.map((a) => a.action);
  for (const action of ['workflow.pause', 'workflow.resume', 'workflow.cancel']) {
    assert.ok(actions.includes(action), `missing audit ${action}`);
  }

  for (const [method, failure, code, status] of [
    ['startWorkflow', 'workflow_not_startable', 'workflow_not_startable', 409],
    ['decideApproval', 'workflow_not_awaiting_approval', 'workflow_not_awaiting_approval', 409],
    ['decideApproval', 'approval_already_decided', 'approval_already_decided', 409],
    ['decideApproval', 'approval_not_found', 'approval_not_found', 404],
    ['pauseWorkflow', 'workflow_not_pausable', 'workflow_not_pausable', 409],
    ['resumeWorkflow', 'workflow_not_resumable', 'workflow_not_resumable', 409],
    ['cancelWorkflow', 'workflow_not_cancellable', 'workflow_not_cancellable', 409],
  ]) {
    store.state.actionStatus = failure;
    const args = method === 'decideApproval'
      ? [USER, WS, WF, APPROVAL, { decision: 'approved' }]
      : [USER, WS, WF];
    await expectWorkflowError(() => service[method](...args), code, status);
  }
  store.state.actionStatus = 'forbidden';
  await expectWorkflowError(() => service.startWorkflow(USER, WS, WF), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).action, 'workflow.start');
  assert.equal(store.state.audits.at(-1).metadata.reason, 'insufficient_role');
  store.state.actionStatus = 'ok';
  await expectWorkflowError(() => service.cancelWorkflow(USER, WS, '99999999-9999-4999-8999-999999999999'), 'workflow_not_found', 404);
});

test('planWorkflow notifies division managers with a deduplicated approval notice', async () => {
  const store = fakeStore();
  const notifications = [];
  const service = createWorkflowService({
    store,
    notificationService: {
      async notifyManagers(input) {
        notifications.push(input);
        return 1;
      },
    },
  });
  await service.planWorkflow(USER, WS, WF, { requireApproval: true });
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].kind, 'workflow.approval_required');
  assert.equal(notifications[0].permission, 'workflows.manage');
  assert.deepEqual(notifications[0].divisions, ['genesis']);
  assert.equal(notifications[0].dedupeKey, `workflow_approval:${WF}`);
  assert.deepEqual(notifications[0].payload, { workflowId: WF, division: 'genesis', status: 'AWAITING_APPROVAL' });

  const failingStore = fakeStore();
  const failing = createWorkflowService({
    store: failingStore,
    notificationService: {
      async notifyManagers() {
        throw new Error('notification down');
      },
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    const planned = await failing.planWorkflow(USER, WS, WF, { requireApproval: true });
    assert.equal(planned.status, 'AWAITING_APPROVAL');
  } finally {
    console.error = original;
  }
});
