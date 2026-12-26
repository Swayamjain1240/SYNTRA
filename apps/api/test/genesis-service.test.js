import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectService, ProjectError, PROJECT_STATUSES } from '../src/genesis/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const PRJ = '22222222-2222-4222-8222-222222222222';
const PRJ2 = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';
const WF = '55555555-5555-4555-8555-555555555555';

function projectRow(overrides = {}) {
  return {
    id: PRJ,
    workspace_id: WS,
    name: 'Shop API',
    objective: 'Build a local-first shop API.',
    stack: ['Node.js', 'PostgreSQL'],
    constraints: ['No paid APIs'],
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
    role: 'owner',
    audits: [],
    calls: [],
    project: projectRow(),
    workflows: [{ id: WF, title: 'Build API', status: 'DRAFT', correlation_id: 'corr-wf', created_at: '2026-01-02T00:00:00.000Z', started_at: null, finished_at: null }],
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
    async getProject() {
      return state.project;
    },
    async listProjects(options) {
      state.calls.push(['listProjects', options]);
      return [projectRow(), projectRow({ id: PRJ2, name: 'Second', status: 'CONFIGURED' })];
    },
    async getProjectDetail() {
      if (!state.project) return null;
      return { project: state.project, workflows: state.workflows };
    },
    async createProject(payload) {
      state.calls.push(['createProject', payload]);
      return {
        status: state.createStatus,
        project: { ...state.project, name: payload.project.name, objective: payload.project.objective, correlation_id: payload.project.correlationId },
      };
    },
    async updateProject(payload) {
      state.calls.push(['updateProject', payload]);
      if (state.updateResult.status !== 'ok') return state.updateResult;
      return { status: 'ok', project: { ...state.project, name: payload.name ?? state.project.name, objective: payload.objective ?? state.project.objective } };
    },
    async configureProject(payload) {
      state.calls.push(['configureProject', payload]);
      if (state.configureResult.status !== 'ok') return state.configureResult;
      return { status: 'ok', project: { ...state.project, stack: payload.stack, constraints: payload.constraints, status: 'CONFIGURED' } };
    },
    async transitionProject(payload) {
      state.calls.push(['transitionProject', payload]);
      if (state.transitionResult.status !== 'ok') return state.transitionResult;
      const status = payload.action === 'activate' ? 'ACTIVE' : 'ARCHIVED';
      return { status: 'ok', project: { ...state.project, status } };
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof ProjectError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('createProject validates input, enforces GENESIS roles and replays safely', async () => {
  const store = fakeStore();
  const service = createProjectService({ store, newId: () => 'corr-new' });
  assert.deepEqual(PROJECT_STATUSES, ['DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED']);

  const created = await service.createProject(USER, WS, {
    name: ' Shop API ',
    objective: ' Build a local-first shop API. ',
    idempotencyKey: 'prj-key-1',
  });
  assert.equal(created.status, 'created');
  assert.equal(created.project.status, 'DRAFT');
  assert.equal(created.project.name, 'Shop API');
  const payload = store.state.calls[0][1].project;
  assert.equal(payload.objective, 'Build a local-first shop API.');
  assert.equal(payload.idempotencyKey, 'prj-key-1');
  assert.equal(payload.correlationId, 'corr-new');
  const audit = store.state.audits[0];
  assert.equal(audit.action, 'project.create');
  assert.equal(audit.division, 'genesis');
  assert.equal(audit.resourceType, 'project');
  assert.deepEqual(audit.metadata, { status: 'DRAFT', stackCount: 0, constraintCount: 0, correlationId: 'corr-new' });
  assert.equal(JSON.stringify(audit).includes('local-first shop API'), false);

  for (const [body, code] of [
    [{ name: '', objective: 'Build.' }, 'invalid_name'],
    [{ name: 'bad\u0000name', objective: 'Build.' }, 'invalid_name'],
    [{ name: 'x'.repeat(121), objective: 'Build.' }, 'invalid_name'],
    [{ name: 'A', objective: '' }, 'invalid_objective'],
    [{ name: 'A', objective: 'x'.repeat(4001) }, 'invalid_objective'],
    [{ name: 'A', objective: 'Build.', idempotencyKey: 'bad key!' }, 'invalid_idempotency_key'],
  ]) {
    await expectError(() => service.createProject(USER, WS, body), code, 400);
  }

  store.state.role = 'viewer';
  await expectError(() => service.createProject(USER, WS, { name: 'A', objective: 'Build.' }), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'insufficient_role');
  store.state.role = 'security_analyst';
  await expectError(() => service.createProject(USER, WS, { name: 'A', objective: 'Build.' }), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');
  store.state.role = 'developer';
  assert.equal((await service.createProject(USER, WS, { name: 'A', objective: 'Build.' })).status, 'created');

  await expectError(
    () => service.createProject('outsider', WS, { name: 'A', objective: 'Build.' }),
    'workspace_not_found',
    404,
  );
  await expectError(
    () => service.createProject(USER, 'not-a-uuid', { name: 'A', objective: 'Build.' }),
    'workspace_not_found',
    404,
  );

  store.state.createStatus = 'replay';
  const auditCount = store.state.audits.length;
  const replay = await service.createProject(USER, WS, { name: 'A', objective: 'Build.' });
  assert.equal(replay.status, 'replay');
  assert.equal(store.state.audits.length, auditCount, 'replay does not audit a second create');

  store.state.createStatus = 'project_name_taken';
  await expectError(() => service.createProject(USER, WS, { name: 'A', objective: 'Build.' }), 'project_name_taken', 409);
});

test('listProjects and getProject enforce division reads and return project workflows', async () => {
  const store = fakeStore();
  const service = createProjectService({ store });

  assert.equal((await service.listProjects(USER, WS, {})).length, 2);
  assert.equal((await service.listProjects(USER, WS, { status: 'ACTIVE' })).length, 2);
  assert.equal(store.state.calls.at(-1)[1].status, 'ACTIVE');
  await expectError(() => service.listProjects(USER, WS, { status: 'BOGUS' }), 'invalid_status', 400);

  store.state.role = 'viewer';
  assert.equal((await service.listProjects(USER, WS, {})).length, 2);
  const detail = await service.getProject(USER, WS, PRJ);
  assert.equal(detail.id, PRJ);
  assert.deepEqual(detail.stack, ['Node.js', 'PostgreSQL']);
  assert.deepEqual(detail.workflows, [{ id: WF, title: 'Build API', status: 'DRAFT', correlationId: 'corr-wf', createdAt: '2026-01-02T00:00:00.000Z', startedAt: null, finishedAt: null }]);

  store.state.role = 'security_analyst';
  await expectError(() => service.listProjects(USER, WS, {}), 'forbidden', 403);
  await expectError(() => service.getProject(USER, WS, PRJ), 'forbidden', 403);
  assert.equal(store.state.audits.at(-1).metadata.reason, 'division_forbidden');

  store.state.role = 'owner';
  await expectError(() => service.getProject(USER, WS, 'bad'), 'project_not_found', 404);
  store.state.project = null;
  await expectError(() => service.getProject(USER, WS, PRJ), 'project_not_found', 404);
});

test('updateProject and configureProject validate fields, map store errors and audit without content', async () => {
  const store = fakeStore();
  store.state.project = projectRow({ status: 'CONFIGURED' });
  const service = createProjectService({ store });

  await expectError(() => service.updateProject(USER, WS, PRJ, {}), 'invalid_update', 400);
  await expectError(() => service.updateProject(USER, WS, PRJ, { name: '' }), 'invalid_name', 400);
  await expectError(() => service.updateProject(USER, WS, PRJ, { objective: '' }), 'invalid_objective', 400);
  await expectError(() => service.updateProject(USER, WS, 'bad', { name: 'A' }), 'project_not_found', 404);

  const updated = await service.updateProject(USER, WS, PRJ, { name: 'New name', objective: 'New objective text.' });
  assert.equal(updated.name, 'New name');
  const updateCall = store.state.calls.find((c) => c[0] === 'updateProject')[1];
  assert.equal(updateCall.name, 'New name');
  assert.equal(updateCall.objective, 'New objective text.');
  const updateAudit = store.state.audits.filter((a) => a.action === 'project.update' && a.outcome === 'ok').at(-1);
  assert.deepEqual(updateAudit.metadata, { status: 'CONFIGURED', changed: ['name', 'objective'] });
  assert.equal(JSON.stringify(updateAudit).includes('New name'), false);

  store.state.updateResult = { status: 'project_not_editable' };
  await expectError(() => service.updateProject(USER, WS, PRJ, { name: 'A' }), 'project_not_editable', 409);
  store.state.updateResult = { status: 'project_name_taken' };
  await expectError(() => service.updateProject(USER, WS, PRJ, { name: 'A' }), 'project_name_taken', 409);
  store.state.updateResult = { status: 'project_not_found' };
  await expectError(() => service.updateProject(USER, WS, PRJ, { name: 'A' }), 'project_not_found', 404);

  for (const [body, code] of [
    [{}, 'invalid_stack'],
    [{ stack: [] }, 'invalid_stack'],
    [{ stack: 'Node.js' }, 'invalid_stack'],
    [{ stack: [1] }, 'invalid_stack'],
    [{ stack: [''] }, 'invalid_stack'],
    [{ stack: ['x'.repeat(81)] }, 'invalid_stack'],
    [{ stack: ['bad\u0000stack'] }, 'invalid_stack'],
    [{ stack: Array.from({ length: 21 }, (_, i) => `lang-${i}`) }, 'invalid_stack'],
    [{ stack: ['Node.js'], constraints: 'none' }, 'invalid_constraints'],
    [{ stack: ['Node.js'], constraints: ['x'.repeat(201)] }, 'invalid_constraints'],
    [{ stack: ['Node.js'], constraints: Array.from({ length: 21 }, (_, i) => `rule-${i}`) }, 'invalid_constraints'],
  ]) {
    await expectError(() => service.configureProject(USER, WS, PRJ, body), code, 400);
  }

  const configured = await service.configureProject(USER, WS, PRJ, {
    stack: [' Node.js ', 'node.js', 'PostgreSQL'],
    constraints: ['No paid APIs', 'no paid apis', 'Local first'],
  });
  assert.equal(configured.status, 'CONFIGURED');
  assert.deepEqual(configured.stack, ['Node.js', 'PostgreSQL']);
  assert.deepEqual(configured.constraints, ['No paid APIs', 'Local first']);
  const configCall = store.state.calls.find((c) => c[0] === 'configureProject')[1];
  assert.deepEqual(configCall.stack, ['Node.js', 'PostgreSQL']);
  assert.deepEqual(configCall.constraints, ['No paid APIs', 'Local first']);
  const configAudit = store.state.audits.filter((a) => a.action === 'project.configure' && a.outcome === 'ok').at(-1);
  assert.deepEqual(configAudit.metadata, { status: 'CONFIGURED', stackCount: 2, constraintCount: 2 });
  assert.equal(JSON.stringify(configAudit).includes('PostgreSQL'), false);

  store.state.configureResult = { status: 'project_not_configurable' };
  await expectError(
    () => service.configureProject(USER, WS, PRJ, { stack: ['Node.js'] }),
    'project_not_configurable',
    409,
  );

  for (const [failure, code, status] of [
    ['project_not_found', 'project_not_found', 404],
    ['project_not_configurable', 'project_not_configurable', 409],
  ]) {
    store.state.configureResult = { status: failure };
    await expectError(() => service.configureProject(USER, WS, PRJ, { stack: ['Node.js'] }), code, status);
  }
});

test('activateProject and archiveProject record lifecycle transitions and map state errors', async () => {
  const store = fakeStore();
  const service = createProjectService({ store });
  store.state.project = projectRow({ status: 'CONFIGURED' });

  const active = await service.activateProject(USER, WS, PRJ);
  assert.equal(active.status, 'ACTIVE');
  assert.equal(store.state.audits.at(-1).action, 'project.activate');
  assert.deepEqual(store.state.audits.at(-1).metadata, { status: 'ACTIVE' });

  const archived = await service.archiveProject(USER, WS, PRJ);
  assert.equal(archived.status, 'ARCHIVED');
  assert.equal(store.state.audits.at(-1).action, 'project.archive');
  assert.deepEqual(store.state.audits.at(-1).metadata, { status: 'ARCHIVED' });

  store.state.transitionResult = { status: 'project_not_activatable' };
  await expectError(() => service.activateProject(USER, WS, PRJ), 'project_not_activatable', 409);
  store.state.transitionResult = { status: 'project_already_archived' };
  await expectError(() => service.archiveProject(USER, WS, PRJ), 'project_already_archived', 409);
  store.state.transitionResult = { status: 'project_not_found' };
  await expectError(() => service.archiveProject(USER, WS, PRJ), 'project_not_found', 404);

  store.state.transitionResult = { status: 'ok' };
  await expectError(() => service.activateProject(USER, WS, 'bad'), 'project_not_found', 404);
  store.state.role = 'viewer';
  await expectError(() => service.activateProject(USER, WS, PRJ), 'forbidden', 403);
  await expectError(() => service.archiveProject(USER, WS, PRJ), 'forbidden', 403);
  store.state.role = 'security_analyst';
  await expectError(() => service.archiveProject(USER, WS, PRJ), 'forbidden', 403);
});
