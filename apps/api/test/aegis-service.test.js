import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createInvestigationService,
  InvestigationError,
  INVESTIGATION_STATUSES,
  INCIDENT_TYPES,
} from '../src/aegis/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const INV = '22222222-2222-4222-8222-222222222222';
const INV2 = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const WF = '55555555-5555-4555-8555-555555555555';

function investigationRow(overrides = {}) {
  return {
    id: INV,
    workspace_id: WS,
    name: 'Suspicious login',
    objective: 'Investigate repeated failed logins.',
    incident_type: 'incident',
    status: 'DRAFT',
    correlation_id: 'corr-1',
    idempotency_key: null,
    created_by_user_id: USER,
    created_at: '2026-01-01T00:00:00.000Z',
    configured_at: null,
    archived_at: null,
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = {
    role: 'security_analyst',
    audits: [],
    calls: [],
    investigation: investigationRow(),
    workflows: [{
      id: WF,
      title: 'Analyze login events',
      status: 'DRAFT',
      correlation_id: 'corr-wf',
      created_at: '2026-01-02T00:00:00.000Z',
      started_at: null,
      finished_at: null,
    }],
    createStatus: 'created',
    updateResult: { status: 'ok' },
    configureResult: { status: 'ok' },
    transitionResult: { status: 'ok' },
  };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getInvestigation() {
      return state.investigation;
    },
    async listInvestigations(options) {
      state.calls.push(['listInvestigations', options]);
      return [investigationRow(), investigationRow({ id: INV2, name: 'Second', status: 'CONFIGURED' })];
    },
    async getInvestigationDetail() {
      if (!state.investigation) return null;
      return { investigation: state.investigation, workflows: state.workflows };
    },
    async createInvestigation(payload) {
      state.calls.push(['createInvestigation', payload]);
      return {
        status: state.createStatus,
        investigation: {
          ...state.investigation,
          name: payload.investigation.name,
          objective: payload.investigation.objective,
          correlation_id: payload.investigation.correlationId,
          status: 'DRAFT',
          incident_type: null,
        },
      };
    },
    async updateInvestigation(payload) {
      state.calls.push(['updateInvestigation', payload]);
      if (state.updateResult.status !== 'ok') return state.updateResult;
      return {
        status: 'ok',
        investigation: {
          ...state.investigation,
          name: payload.name ?? state.investigation.name,
          objective: payload.objective ?? state.investigation.objective,
        },
      };
    },
    async configureInvestigation(payload) {
      state.calls.push(['configureInvestigation', payload]);
      if (state.configureResult.status !== 'ok') return state.configureResult;
      return {
        status: 'ok',
        investigation: {
          ...state.investigation,
          incident_type: payload.incidentType,
          status: 'CONFIGURED',
        },
      };
    },
    async transitionInvestigation(payload) {
      state.calls.push(['transitionInvestigation', payload]);
      if (state.transitionResult.status !== 'ok') return state.transitionResult;
      const status = payload.action === 'activate' ? 'ACTIVE' : 'ARCHIVED';
      return { status: 'ok', investigation: { ...state.investigation, status } };
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof InvestigationError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('createInvestigation validates input, enforces AEGIS roles and replays safely', async () => {
  const store = fakeStore();
  const service = createInvestigationService({ store });
  assert.deepEqual(INVESTIGATION_STATUSES, ['DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED']);
  assert.deepEqual(INCIDENT_TYPES, [
    'incident', 'forensic', 'threat_intel', 'vulnerability',
    'identity', 'malware', 'compliance', 'other',
  ]);

  const created = await service.createInvestigation(USER, WS, {
    name: ' Suspicious login ',
    objective: ' Investigate repeated failed logins. ',
    idempotencyKey: 'inv-key-1',
  });
  assert.equal(created.status, 'created');
  assert.equal(created.investigation.status, 'DRAFT');
  assert.equal(created.investigation.name, 'Suspicious login');
  assert.equal(created.investigation.incidentType, null);
  const payload = store.state.calls[0][1].investigation;
  assert.equal(payload.objective, 'Investigate repeated failed logins.');
  assert.equal(payload.idempotencyKey, 'inv-key-1');
  assert.equal(payload.correlationId.length, 36);
  const audit = store.state.audits[0];
  assert.equal(audit.action, 'investigation.create');
  assert.equal(audit.division, 'aegis');
  assert.equal(audit.resourceType, 'investigation');
  assert.deepEqual(audit.metadata, { status: 'DRAFT', correlationId: payload.correlationId });
  assert.equal(JSON.stringify(audit).includes('failed logins'), false);

  for (const [body, code] of [
    [{ name: '', objective: 'Investigate.' }, 'invalid_name'],
    [{ name: 'bad\u0000name', objective: 'Investigate.' }, 'invalid_name'],
    [{ name: 'x'.repeat(121), objective: 'Investigate.' }, 'invalid_name'],
    [{ name: 'A', objective: '' }, 'invalid_objective'],
    [{ name: 'A', objective: 'x'.repeat(4001) }, 'invalid_objective'],
    [{ name: 'A', objective: 'Investigate.', idempotencyKey: 'bad key!' }, 'invalid_idempotency_key'],
  ]) {
    await expectError(() => service.createInvestigation(USER, WS, body), code, 400);
  }

  store.state.role = 'viewer';
  await expectError(
    () => service.createInvestigation(USER, WS, { name: 'A', objective: 'Investigate.' }),
    'forbidden',
    403,
  );
  assert.equal(store.state.audits.at(-1).metadata.reason, 'insufficient_role');
  store.state.role = 'developer';
  await expectError(
    () => service.createInvestigation(USER, WS, { name: 'A', objective: 'Investigate.' }),
    'forbidden',
    403,
  );
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');
  store.state.role = 'owner';
  assert.equal(
    (await service.createInvestigation(USER, WS, { name: 'A', objective: 'Investigate.' })).status,
    'created',
  );

  await expectError(
    () => service.createInvestigation('outsider', WS, { name: 'A', objective: 'Investigate.' }),
    'workspace_not_found',
    404,
  );
  await expectError(
    () => service.createInvestigation(USER, 'not-a-uuid', { name: 'A', objective: 'Investigate.' }),
    'workspace_not_found',
    404,
  );

  store.state.createStatus = 'replay';
  const auditCount = store.state.audits.length;
  const replay = await service.createInvestigation(USER, WS, { name: 'A', objective: 'Investigate.' });
  assert.equal(replay.status, 'replay');
  assert.equal(store.state.audits.length, auditCount, 'replay does not audit a second create');

  store.state.createStatus = 'investigation_name_taken';
  await expectError(
    () => service.createInvestigation(USER, WS, { name: 'A', objective: 'Investigate.' }),
    'investigation_name_taken',
    409,
  );
});

test('listInvestigations and getInvestigation enforce AEGIS reads and return workflows', async () => {
  const store = fakeStore();
  const service = createInvestigationService({ store });

  assert.equal((await service.listInvestigations(USER, WS, {})).length, 2);
  assert.equal((await service.listInvestigations(USER, WS, { status: 'ACTIVE' })).length, 2);
  assert.equal(store.state.calls.at(-1)[1].status, 'ACTIVE');
  await expectError(() => service.listInvestigations(USER, WS, { status: 'BOGUS' }), 'invalid_status', 400);

  store.state.role = 'viewer';
  assert.equal((await service.listInvestigations(USER, WS, {})).length, 2);
  const detail = await service.getInvestigation(USER, WS, INV);
  assert.equal(detail.id, INV);
  assert.equal(detail.incidentType, 'incident');
  assert.deepEqual(detail.workflows, [{
    id: WF,
    title: 'Analyze login events',
    status: 'DRAFT',
    correlationId: 'corr-wf',
    createdAt: '2026-01-02T00:00:00.000Z',
    startedAt: null,
    finishedAt: null,
  }]);

  store.state.role = 'developer';
  await expectError(() => service.listInvestigations(USER, WS, {}), 'forbidden', 403);
  await expectError(() => service.getInvestigation(USER, WS, INV), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');

  store.state.role = 'owner';
  await expectError(() => service.getInvestigation(USER, WS, 'bad'), 'investigation_not_found', 404);
  store.state.investigation = null;
  await expectError(() => service.getInvestigation(USER, WS, INV), 'investigation_not_found', 404);
});

test('update and configure validate fields, map store errors and audit without content', async () => {
  const store = fakeStore();
  store.state.investigation = investigationRow({ status: 'CONFIGURED', configured_at: '2026-01-03T00:00:00.000Z' });
  const service = createInvestigationService({ store });

  await expectError(() => service.updateInvestigation(USER, WS, INV, {}), 'invalid_update', 400);
  await expectError(() => service.updateInvestigation(USER, WS, INV, { name: '' }), 'invalid_name', 400);
  await expectError(() => service.updateInvestigation(USER, WS, INV, { objective: '' }), 'invalid_objective', 400);
  await expectError(() => service.updateInvestigation(USER, WS, 'bad', { name: 'A' }), 'investigation_not_found', 404);

  const updated = await service.updateInvestigation(USER, WS, INV, {
    name: 'New case name',
    objective: 'New investigation objective.',
  });
  assert.equal(updated.name, 'New case name');
  const updateCall = store.state.calls.find((c) => c[0] === 'updateInvestigation')[1];
  assert.equal(updateCall.name, 'New case name');
  assert.equal(updateCall.objective, 'New investigation objective.');
  const updateAudit = store.state.audits.filter((a) => a.action === 'investigation.update' && a.outcome === 'ok').at(-1);
  assert.deepEqual(updateAudit.metadata, { status: 'CONFIGURED', changed: ['name', 'objective'] });
  assert.equal(JSON.stringify(updateAudit).includes('New case name'), false);

  store.state.updateResult = { status: 'investigation_not_editable' };
  await expectError(() => service.updateInvestigation(USER, WS, INV, { name: 'A' }), 'investigation_not_editable', 409);
  store.state.updateResult = { status: 'investigation_name_taken' };
  await expectError(() => service.updateInvestigation(USER, WS, INV, { name: 'A' }), 'investigation_name_taken', 409);
  store.state.updateResult = { status: 'investigation_not_found' };
  await expectError(() => service.updateInvestigation(USER, WS, INV, { name: 'A' }), 'investigation_not_found', 404);

  for (const body of [
    {},
    { incidentType: '' },
    { incidentType: 'BOGUS' },
    { incidentType: 1 },
    { incidentType: 'general' },
  ]) {
    await expectError(() => service.configureInvestigation(USER, WS, INV, body), 'invalid_incident_type', 400);
  }
  const configured = await service.configureInvestigation(USER, WS, INV, { incidentType: 'forensic' });
  assert.equal(configured.status, 'CONFIGURED');
  assert.equal(configured.incidentType, 'forensic');
  const configCall = store.state.calls.find((c) => c[0] === 'configureInvestigation')[1];
  assert.equal(configCall.incidentType, 'forensic');
  const configAudit = store.state.audits.filter((a) => a.action === 'investigation.configure' && a.outcome === 'ok').at(-1);
  assert.deepEqual(configAudit.metadata, { status: 'CONFIGURED' });
  assert.equal(configAudit.actorUserId, USER);
  assert.equal(configAudit.workspaceId, WS);
  assert.equal(configAudit.division, 'aegis');

  store.state.configureResult = { status: 'investigation_not_configurable' };
  await expectError(
    () => service.configureInvestigation(USER, WS, INV, { incidentType: 'incident' }),
    'investigation_not_configurable',
    409,
  );
  store.state.configureResult = { status: 'investigation_not_found' };
  await expectError(
    () => service.configureInvestigation(USER, WS, INV, { incidentType: 'incident' }),
    'investigation_not_found',
    404,
  );
});

test('activate and archive record lifecycle transitions and map state errors', async () => {
  const store = fakeStore();
  const service = createInvestigationService({ store });
  store.state.investigation = investigationRow({ status: 'CONFIGURED', incident_type: 'incident' });

  const active = await service.activateInvestigation(USER, WS, INV);
  assert.equal(active.status, 'ACTIVE');
  assert.equal(store.state.audits.at(-1).action, 'investigation.activate');
  assert.deepEqual(store.state.audits.at(-1).metadata, { status: 'ACTIVE' });

  const archived = await service.archiveInvestigation(USER, WS, INV);
  assert.equal(archived.status, 'ARCHIVED');
  assert.equal(store.state.audits.at(-1).action, 'investigation.archive');
  assert.deepEqual(store.state.audits.at(-1).metadata, { status: 'ARCHIVED' });

  store.state.transitionResult = { status: 'investigation_not_activatable' };
  await expectError(() => service.activateInvestigation(USER, WS, INV), 'investigation_not_activatable', 409);
  store.state.transitionResult = { status: 'investigation_already_archived' };
  await expectError(() => service.archiveInvestigation(USER, WS, INV), 'investigation_already_archived', 409);
  store.state.transitionResult = { status: 'investigation_not_found' };
  await expectError(() => service.archiveInvestigation(USER, WS, INV), 'investigation_not_found', 404);

  store.state.transitionResult = { status: 'ok' };
  await expectError(() => service.activateInvestigation(USER, WS, 'bad'), 'investigation_not_found', 404);
  store.state.role = 'viewer';
  await expectError(() => service.activateInvestigation(USER, WS, INV), 'forbidden', 403);
  await expectError(() => service.archiveInvestigation(USER, WS, INV), 'forbidden', 403);
  store.state.role = 'developer';
  await expectError(() => service.archiveInvestigation(USER, WS, INV), 'forbidden', 403);
});
