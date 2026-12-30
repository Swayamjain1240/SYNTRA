import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommandService, CommandError } from '../src/commands/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const CMD = '22222222-2222-4222-8222-222222222222';
const CMD2 = '33333333-3333-4333-8333-333333333333';
const APPROVAL = '44444444-4444-4444-8444-444444444444';
const USER = '55555555-5555-4555-8555-555555555555';
const WF_G = '66666666-6666-4666-8666-666666666666';
const WF_A = '77777777-7777-4777-8777-777777777777';

function commandRow(overrides = {}) {
  return {
    id: CMD,
    workspace_id: WS,
    title: 'Build and assess',
    objective: 'Build an app and perform a security assessment.',
    classification: { divisions: ['genesis', 'aegis'], source: 'classifier', signals: ['build', 'security'] },
    status: 'DRAFT',
    handoff: {},
    correlation_id: 'corr-1',
    idempotency_key: null,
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

function workflowRow(overrides = {}) {
  return {
    id: WF_G,
    workspace_id: WS,
    division: 'genesis',
    title: 'Build and assess',
    status: 'RUNNING',
    correlation_id: 'corr-1',
    error_code: null,
    error_message: null,
    created_at: '2026-01-01T00:00:00.000Z',
    started_at: null,
    finished_at: null,
    ...overrides,
  };
}

function detailRow(commandOverrides = {}, workflows = null) {
  const command = commandRow(commandOverrides);
  return {
    command,
    approvals: [{
      id: APPROVAL,
      gate: 'command_plan',
      status: 'PENDING',
      scope: { divisions: ['genesis', 'aegis'] },
      requested_by_user_id: USER,
      decided_by_user_id: null,
      decision_note: null,
      created_at: '2026-01-01T00:00:00.000Z',
      decided_at: null,
    }],
    workflows: workflows ?? [
      workflowRow({ status: 'COMPLETED' }),
      workflowRow({
        id: WF_A,
        division: 'aegis',
        objective: 'Authorized target: app.example.test. Scope: staging. Approved artifacts: none.',
        status: 'COMPLETED',
      }),
    ],
    tasks: [
      { id: 't1', workflow_id: WF_G, task_key: 'requirements', title: 'Requirements', status: 'SUCCEEDED', result_summary: 'Requirements ready.', division: 'genesis' },
      { id: 't2', workflow_id: WF_A, task_key: 'scope', title: 'Scope', status: 'SUCCEEDED', result_summary: 'Scope checked.', division: 'aegis' },
      { id: 't3', workflow_id: WF_A, task_key: 'report', title: 'Report', status: 'RUNNING', result_summary: null, division: 'aegis' },
    ],
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'owner',
    audits: [],
    calls: [],
    command: commandRow(),
    detail: detailRow(),
    planResult: { status: 'ok', gates: ['command_plan', 'aegis_handoff'], workflowCount: 2 },
    decideResult: {
      status: 'ok', gate: 'command_plan', decision: 'APPROVED',
      commandStatus: 'RUNNING', started: true, workflowCount: 2,
    },
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getCommandBase() {
      return state.command;
    },
    async listCommands(options) {
      state.calls.push(['listCommands', options]);
      return [commandRow(), commandRow({ id: CMD2, classification: { divisions: ['genesis'], source: 'classifier' } })];
    },
    async getCommandDetail() {
      if (!state.command) return null;
      return state.detail;
    },
    async finishCommand({ status, errorCode, errorMessage }) {
      state.calls.push(['finishCommand', status]);
      if (state.command.status !== 'RUNNING') return null;
      state.command = { ...state.command, status, error_code: errorCode, error_message: errorMessage };
      state.detail = { ...state.detail, command: state.command };
      return state.command;
    },
    async createCommand(payload) {
      state.calls.push(['createCommand', payload]);
      return {
        status: state.createStatus ?? 'created',
        command: {
          ...state.command,
          status: 'DRAFT',
          classification: payload.command.classification,
          idempotency_key: payload.command.idempotencyKey,
        },
      };
    },
    async planCommand(payload) {
      state.calls.push(['planCommand', payload]);
      return state.planResult;
    },
    async decideApproval(payload) {
      state.calls.push(['decideApproval', payload]);
      return state.decideResult;
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectCommandError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof CommandError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('createCommand classifies, checks division role, validates and replays', async () => {
  const store = fakeStore();
  const service = createCommandService({ store, newId: () => 'corr-new' });
  const created = await service.createCommand(USER, WS, {
    title: ' Build API ',
    objective: 'Build a local-first API.',
    idempotencyKey: 'cmd-key-1',
  });
  assert.equal(created.status, 'created');
  assert.equal(created.command.status, 'DRAFT');
  assert.equal(created.command.correlationId, 'corr-1');
  const payload = store.state.calls[0][1].command;
  assert.equal(payload.title, 'Build API');
  assert.deepEqual(payload.classification.divisions, ['genesis']);
  assert.equal(payload.correlationId, 'corr-new');
  assert.equal(store.state.audits[0].action, 'command.create');
  assert.deepEqual(store.state.audits[0].metadata.divisions, ['genesis']);
  assert.equal(JSON.stringify(store.state.audits[0]).includes('local-first API'), false);

  const combined = await service.createCommand(USER, WS, {
    title: 'Build and assess',
    objective: 'Build an app and perform a security assessment.',
  });
  assert.deepEqual(combined.command.classification.divisions, ['genesis', 'aegis']);
  const explicit = await service.createCommand(USER, WS, { title: 'Assess', objective: 'Scope check.', divisions: ['aegis'] });
  assert.equal(explicit.command.classification.source, 'explicit');

  store.state.role = 'viewer';
  await expectCommandError(() => service.createCommand(USER, WS, { title: 'A', objective: 'Build.' }), 'forbidden', 403);
  store.state.role = 'developer';
  await expectCommandError(
    () => service.createCommand(USER, WS, { title: 'A', objective: 'Build an app and perform a security assessment.' }),
    'forbidden',
    403,
  );
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');
  assert.equal((await service.createCommand(USER, WS, { title: 'A', objective: 'Build.' })).status, 'created');

  await expectCommandError(() => service.createCommand(USER, WS, { title: '', objective: 'B' }), 'invalid_title', 400);
  await expectCommandError(() => service.createCommand(USER, WS, { title: 'A', objective: '' }), 'invalid_objective', 400);
  await expectCommandError(
    () => service.createCommand(USER, WS, { title: 'A', objective: 'Build.', divisions: ['core'] }),
    'invalid_divisions',
    400,
  );
  await expectCommandError(
    () => service.createCommand(USER, WS, { title: 'A', objective: 'Build.', idempotencyKey: 'bad key!' }),
    'invalid_idempotency_key',
    400,
  );
  await expectCommandError(
    () => service.createCommand('outsider', WS, { title: 'A', objective: 'Build.' }),
    'workspace_not_found',
    404,
  );
  await expectCommandError(
    () => service.createCommand(USER, 'not-a-uuid', { title: 'A', objective: 'Build.' }),
    'workspace_not_found',
    404,
  );

  store.state.createStatus = 'replay';
  const auditCount = store.state.audits.length;
  const replay = await service.createCommand(USER, WS, { title: 'A', objective: 'Build.' });
  assert.equal(replay.status, 'replay');
  assert.equal(store.state.audits.length, auditCount, 'replay does not audit a second create');
});

test('planCommand requires a valid handoff for AEGIS and notifies managers once', async () => {
  const notifications = [];
  const store = fakeStore();
  store.state.detail = detailRow({ status: 'AWAITING_APPROVAL' });
  const notificationService = {
    async notifyManagers(input) {
      notifications.push(input);
      return 1;
    },
  };
  const service = createCommandService({ store, notificationService });

  await expectCommandError(() => service.planCommand(USER, WS, CMD, {}), 'invalid_handoff', 400);
  for (const handoff of [
    null,
    { target: '', scope: 's' },
    { target: 't', scope: '' },
    { target: 't', scope: 's', unknown: true },
    { target: 't', scope: 's', artifactRefs: 'one' },
    { target: 't', scope: 's', artifactRefs: [''] },
    { target: 't', scope: 's', artifactRefs: ['bad\u0000ref'] },
    { target: 't', scope: 's', investigationId: 'not-a-uuid' },
    { target: 't', scope: 's', investigationId: 42 },
  ]) {
    await expectCommandError(() => service.planCommand(USER, WS, CMD, { handoff }), 'invalid_handoff', 400);
  }
  await expectCommandError(() => service.planCommand(USER, WS, CMD, { handoff: {}, extra: 1 }), 'invalid_handoff', 400);

  const linkedId = '77777777-7777-4777-8777-777777777777';
  const planned = await service.planCommand(USER, WS, CMD, {
    handoff: {
      target: 'https://app.example.test',
      scope: 'Staging only.',
      artifactRefs: ['artifact://build'],
      investigationId: linkedId,
    },
  });
  assert.equal(planned.status, 'AWAITING_APPROVAL');
  const planCall = store.state.calls.find((call) => call[0] === 'planCommand')[1];
  assert.equal(planCall.handoff.target, 'https://app.example.test');
  assert.deepEqual(planCall.handoff.artifactRefs, ['artifact://build']);
  assert.equal(planCall.handoff.investigationId, linkedId);
  assert.equal(notifications.length, 2);
  assert.deepEqual(notifications.map((n) => n.kind).sort(), ['command.approval_required', 'command.handoff_required']);
  assert.ok(notifications.every((n) => n.permission === 'commands.manage'));
  assert.deepEqual(notifications[0].payload.divisions, ['genesis', 'aegis']);
  assert.ok(notifications[0].dedupeKey.startsWith(`command_approval:${CMD}:`));
  assert.equal(JSON.stringify(notifications).includes('Staging only'), false);

  const planAudit = store.state.audits.filter((a) => a.action === 'command.plan').at(-1);
  assert.equal(planAudit.outcome, 'ok');
  assert.equal(JSON.stringify(planAudit).includes('Staging only'), false);

  store.state.planResult = { status: 'command_not_plannable' };
  await expectCommandError(() => service.planCommand(USER, WS, CMD, {
    handoff: { target: 't', scope: 's' },
  }), 'command_not_plannable', 409);
  for (const [status, httpStatus] of [
    ['investigation_not_found', 404],
    ['investigation_not_active', 409],
    ['scope_not_defined', 409],
    ['authorization_required', 409],
    ['evidence_required', 409],
  ]) {
    store.state.planResult = { status };
    await expectCommandError(() => service.planCommand(USER, WS, CMD, {
      handoff: { target: 't', scope: 's', investigationId: linkedId },
    }), status, httpStatus);
  }

  store.state.planResult = { status: 'ok', gates: ['command_plan'], workflowCount: 1 };
  store.state.command = commandRow({ classification: { divisions: ['genesis'], source: 'classifier' } });
  await expectCommandError(() => service.planCommand(USER, WS, CMD, {
    handoff: { target: 't', scope: 's' },
  }), 'invalid_handoff', 400);
  const genesisPlanned = await service.planCommand(USER, WS, CMD, {});
  assert.equal(genesisPlanned.status, 'AWAITING_APPROVAL');

  store.state.role = 'developer';
  store.state.command = commandRow();
  await expectCommandError(() => service.planCommand(USER, WS, CMD, {
    handoff: { target: 't', scope: 's' },
  }), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');

  store.state.role = 'owner';
  await expectCommandError(() => service.planCommand(USER, WS, 'bad', {}), 'command_not_found', 404);
  store.state.command = null;
  await expectCommandError(() => service.planCommand(USER, WS, CMD, {
    handoff: { target: 't', scope: 's' },
  }), 'command_not_found', 404);
});

test('plan notifications never fail the plan', async () => {
  const store = fakeStore();
  store.state.detail = detailRow({ status: 'AWAITING_APPROVAL' });
  const service = createCommandService({
    store,
    notificationService: {
      async notifyManagers() {
        throw new Error('notification table down');
      },
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    const planned = await service.planCommand(USER, WS, CMD, {
      handoff: { target: 't', scope: 's' },
    });
    assert.equal(planned.status, 'AWAITING_APPROVAL');
  } finally {
    console.error = original;
  }
});

test('getCommand enforces division reads, aggregates status and sends one notification', async () => {
  const notifications = [];
  const store = fakeStore();
  store.state.command = commandRow({ status: 'RUNNING' });
  store.state.detail = detailRow({ status: 'RUNNING' }, [
    workflowRow({ status: 'COMPLETED' }),
    workflowRow({ id: WF_A, division: 'aegis', status: 'COMPLETED' }),
  ]);
  const service = createCommandService({
    store,
    notificationService: {
      async notify(event) {
        notifications.push(event);
        return { id: 'n1' };
      },
    },
  });
  const command = await service.getCommand(USER, WS, CMD);
  assert.equal(command.status, 'COMPLETED');
  assert.equal(store.state.calls.some((c) => c[0] === 'finishCommand' && c[1] === 'COMPLETED'), true);
  assert.equal(command.results.length, 2);
  assert.equal(command.results[0].summary, 'Requirements ready.');
  assert.equal(command.workflows.length, 2);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].kind, 'command.completed');
  assert.equal(notifications[0].dedupeKey, `command_terminal:${CMD}:COMPLETED`);
  const finishAudit = store.state.audits.find((a) => a.action === 'command.complete');
  assert.equal(finishAudit.outcome, 'ok');
  assert.equal(JSON.stringify(finishAudit.metadata), JSON.stringify({ status: 'COMPLETED', errorCode: null, workflowCount: 2 }));

  store.state.command = commandRow({ status: 'RUNNING' });
  store.state.detail = detailRow({ status: 'RUNNING' }, [
    workflowRow({ status: 'COMPLETED' }),
    workflowRow({ id: WF_A, division: 'aegis', status: 'FAILED' }),
  ]);
  const failed = await service.getCommand(USER, WS, CMD);
  assert.equal(failed.status, 'FAILED');
  assert.equal(store.state.audits.at(-1).action, 'command.failed');
  assert.equal(notifications.at(-1).kind, 'command.failed');

  store.state.command = commandRow({ status: 'RUNNING' });
  store.state.detail = detailRow({ status: 'RUNNING' }, [
    workflowRow({ status: 'COMPLETED' }),
    workflowRow({ id: WF_A, division: 'aegis', status: 'RUNNING' }),
  ]);
  const before = store.state.calls.filter((c) => c[0] === 'finishCommand').length;
  const running = await service.getCommand(USER, WS, CMD);
  assert.equal(running.status, 'RUNNING');
  assert.equal(store.state.calls.filter((c) => c[0] === 'finishCommand').length, before);

  store.state.role = 'developer';
  await expectCommandError(() => service.getCommand(USER, WS, CMD), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');

  store.state.role = 'owner';
  const listed = await service.listCommands(USER, WS, {});
  assert.equal(listed.length, 2);
  store.state.role = 'developer';
  const devListed = await service.listCommands(USER, WS, {});
  assert.equal(devListed.length, 1);
  assert.deepEqual(devListed[0].classification.divisions, ['genesis']);
  await expectCommandError(() => service.listCommands(USER, WS, { status: 'BOGUS' }), 'invalid_status', 400);
  await expectCommandError(() => service.getCommand(USER, WS, 'bad'), 'command_not_found', 404);
  store.state.command = null;
  await expectCommandError(() => service.getCommand(USER, WS, CMD), 'command_not_found', 404);
});

test('decideApproval validates input, audits both gates and maps store errors', async () => {
  const store = fakeStore();
  const service = createCommandService({ store });
  await service.decideApproval(USER, WS, CMD, APPROVAL, { decision: 'approved', note: 'Private note.' });
  const call = store.state.calls.find((c) => c[0] === 'decideApproval')[1];
  assert.equal(call.decision, 'approved');
  assert.equal(call.note, 'Private note.');
  const approvalAudit = store.state.audits.find((a) => a.action === 'command.approval');
  assert.equal(approvalAudit.metadata.gate, 'command_plan');
  assert.equal(JSON.stringify(approvalAudit).includes('Private note'), false);
  const startAudit = store.state.audits.find((a) => a.action === 'command.start');
  assert.ok(startAudit);
  assert.equal(startAudit.metadata.workflowCount, 2);

  store.state.audits.length = 0;
  store.state.decideResult = {
    status: 'ok', gate: 'aegis_handoff', decision: 'APPROVED',
    commandStatus: 'AWAITING_APPROVAL', started: false, workflowCount: 0,
  };
  await service.decideApproval(USER, WS, CMD, APPROVAL, { decision: 'approved' });
  assert.equal(store.state.audits.some((a) => a.action === 'command.start'), false);

  await expectCommandError(() => service.decideApproval(USER, WS, CMD, APPROVAL, { decision: 'maybe' }), 'invalid_decision', 400);
  await expectCommandError(
    () => service.decideApproval(USER, WS, CMD, APPROVAL, { decision: 'approved', note: 'x'.repeat(1001) }),
    'invalid_decision_note',
    400,
  );
  await expectCommandError(
    () => service.decideApproval(USER, WS, CMD, 'bad', { decision: 'approved' }),
    'approval_not_found',
    404,
  );
  for (const [failure, code, status] of [
    ['command_not_awaiting_approval', 'command_not_awaiting_approval', 409],
    ['approval_not_found', 'approval_not_found', 404],
    ['approval_already_decided', 'approval_already_decided', 409],
  ]) {
    store.state.decideResult = { status: failure };
    await expectCommandError(() => service.decideApproval(USER, WS, CMD, APPROVAL, { decision: 'approved' }), code, status);
  }
  store.state.role = 'developer';
  store.state.decideResult = { status: 'ok' };
  await expectCommandError(() => service.decideApproval(USER, WS, CMD, APPROVAL, { decision: 'approved' }), 'forbidden', 403);
  store.state.role = 'owner';
  await expectCommandError(() => service.decideApproval(USER, WS, 'bad', APPROVAL, { decision: 'approved' }), 'command_not_found', 404);
});
