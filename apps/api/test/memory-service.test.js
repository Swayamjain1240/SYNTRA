import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryService, MemoryError } from '../src/memory/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const WF1 = '22222222-2222-4222-8222-222222222222';
const WF2 = '33333333-3333-4333-8333-333333333333';
const USER = '44444444-4444-4444-8444-444444444444';

function row(overrides = {}) {
  return {
    id: '55555555-5555-4555-8555-555555555555',
    workspace_id: WS,
    division: 'genesis',
    workflow_id: null,
    key: 'architecture',
    kind: 'fact',
    content: 'Use PostgreSQL for durable state.',
    metadata: { source: 'plan' },
    created_by_user_id: USER,
    expires_at: null,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function fakeStore(overrides = {}) {
  const state = { audits: [], inserted: [], listOptions: null, role: 'developer' };
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async getWorkflowScope(workspaceId, workflowId) {
      if (workspaceId !== WS) return null;
      if (workflowId === WF1) return { id: WF1, division: 'genesis' };
      if (workflowId === WF2) return { id: WF2, division: 'aegis' };
      return null;
    },
    async insert(input) {
      state.inserted.push(input);
      return row({
        division: input.division,
        workflow_id: input.workflowId,
        key: input.key,
        kind: input.kind,
        content: input.content,
        metadata: input.metadata,
        expires_at: input.expiresAt,
      });
    },
    async list(options) {
      state.listOptions = options;
      return [row()];
    },
    async audit(event) {
      state.audits.push(event);
    },
  };
  return Object.assign(base, overrides);
}

async function expectMemoryError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof MemoryError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('createMemory stores scoped records and audits without content', async () => {
  const store = fakeStore();
  const service = createMemoryService({ store });
  const created = await service.createMemory(USER, WS, {
    division: 'genesis',
    workflowId: WF1,
    key: 'architecture',
    kind: 'fact',
    content: 'Use PostgreSQL for durable state.',
    metadata: { source: 'plan' },
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  });
  assert.equal(created.scope, 'workflow');
  assert.equal(created.workflowId, WF1);
  assert.equal(created.division, 'genesis');
  assert.equal(store.state.inserted[0].createdByUserId, USER);
  assert.equal(store.state.audits[0].action, 'memory.create');
  assert.equal(store.state.audits[0].outcome, 'ok');
  assert.deepEqual(store.state.audits[0].metadata, {
    division: 'genesis',
    workflowScoped: true,
    kind: 'fact',
  });
  assert.equal(JSON.stringify(store.state.audits).includes('PostgreSQL'), false);

  const shared = await service.createMemory(USER, WS, {
    division: 'genesis',
    key: 'shared-rule',
    content: 'Keep it simple.',
  });
  assert.equal(shared.scope, 'division');
  assert.equal(shared.workflowId, null);
  assert.equal(shared.kind, 'fact');
});

test('createMemory enforces role, division, workflow scope and input rules', async () => {
  const store = fakeStore();
  const service = createMemoryService({ store });
  store.state.role = 'viewer';
  await expectMemoryError(() => service.createMemory(USER, WS, { division: 'genesis', key: 'k', content: 'x' }), 'forbidden', 403);
  assert.equal(store.state.audits[0].reason, undefined);
  assert.equal(store.state.audits[0].metadata.reason, 'insufficient_role');

  store.state.role = 'developer';
  await expectMemoryError(() => service.createMemory(USER, WS, { division: 'aegis', key: 'k', content: 'x' }), 'forbidden', 403);
  assert.equal(store.state.audits[1].metadata.reason, 'division_forbidden');

  const invalid = [
    [{ division: 'core', key: 'k', content: 'x' }, 'invalid_division'],
    [{ division: 'genesis', key: 'Bad Key', content: 'x' }, 'invalid_key'],
    [{ division: 'genesis', key: 'k', kind: 'secret', content: 'x' }, 'invalid_kind'],
    [{ division: 'genesis', key: 'k', content: '   ' }, 'invalid_content'],
    [{ division: 'genesis', key: 'k', content: 'x'.repeat(8001) }, 'invalid_content'],
    [{ division: 'genesis', key: 'k', content: 'x', metadata: [] }, 'invalid_metadata'],
    [{ division: 'genesis', key: 'k', content: 'x', expiresAt: 'not-a-date' }, 'invalid_expires_at'],
    [{ division: 'genesis', key: 'k', content: 'x', expiresAt: '2020-01-01T00:00:00.000Z' }, 'invalid_expires_at'],
    [{ division: 'genesis', key: 'k', content: 'x', workflowId: 'bad' }, 'invalid_workflow_id'],
  ];
  for (const [input, code] of invalid) {
    await expectMemoryError(() => service.createMemory(USER, WS, input), code, 400);
  }
  await expectMemoryError(
    () => service.createMemory(USER, WS, { division: 'genesis', key: 'k', content: 'x', workflowId: WF2 }),
    'workflow_not_found',
    404,
  );
  await expectMemoryError(
    () => service.createMemory('outsider', WS, { division: 'genesis', key: 'k', content: 'x' }),
    'workspace_not_found',
    404,
  );
  await expectMemoryError(
    () => service.createMemory(USER, 'not-a-uuid', { division: 'genesis', key: 'k', content: 'x' }),
    'workspace_not_found',
    404,
  );
  const dupStore = fakeStore({
    async insert() {
      throw Object.assign(new Error('duplicate'), { code: '23505' });
    },
  });
  await expectMemoryError(
    () => createMemoryService({ store: dupStore }).createMemory(USER, WS, { division: 'genesis', key: 'k', content: 'x' }),
    'memory_key_taken',
    409,
  );
});

test('listMemory enforces division scope, workflow filter and reads', async () => {
  const store = fakeStore();
  const service = createMemoryService({ store });
  const records = await service.listMemory(USER, WS, { division: 'genesis', workflowId: WF1, kind: 'fact', q: 'postgres', limit: '10' });
  assert.equal(records.length, 1);
  assert.deepEqual(store.state.listOptions, {
    workspaceId: WS,
    division: 'genesis',
    workflowId: WF1,
    kind: 'fact',
    q: 'postgres',
    limit: 10,
  });
  assert.equal(store.state.audits[0].action, 'memory.read');
  assert.deepEqual(store.state.audits[0].metadata, {
    division: 'genesis',
    workflowScoped: true,
    count: 1,
  });

  store.state.role = 'viewer';
  assert.equal((await service.listMemory(USER, WS, { division: 'aegis' })).length, 1);
  store.state.role = 'developer';
  await expectMemoryError(() => service.listMemory(USER, WS, { division: 'aegis' }), 'forbidden', 403);
  store.state.role = 'security_analyst';
  await expectMemoryError(() => service.listMemory(USER, WS, { division: 'genesis' }), 'forbidden', 403);
  assert.equal((await service.listMemory(USER, WS, { division: 'aegis' })).length, 1);

  const bad = [
    [{}, 'invalid_division'],
    [{ division: 'core' }, 'invalid_division'],
    [{ division: 'genesis', workflowId: 'bad' }, 'invalid_workflow_id'],
    [{ division: 'genesis', workflowId: WF2 }, 'workflow_not_found'],
    [{ division: 'genesis', kind: 'secret' }, 'invalid_kind'],
    [{ division: 'genesis', q: 'x'.repeat(121) }, 'invalid_query'],
    [{ division: 'genesis', limit: '0' }, 'invalid_limit'],
    [{ division: 'genesis', limit: '101' }, 'invalid_limit'],
  ];
  store.state.role = 'developer';
  for (const [filters, code] of bad) {
    await expectMemoryError(() => service.listMemory(USER, WS, filters), code, code === 'workflow_not_found' ? 404 : 400);
  }
  await expectMemoryError(() => service.listMemory('outsider', WS, { division: 'genesis' }), 'workspace_not_found', 404);
});
