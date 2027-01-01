import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotificationService, NotificationError } from '../src/notifications/service.js';

const WS = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const OWNER = '33333333-3333-4333-8333-333333333333';
const DEV = '44444444-4444-4444-8444-444444444444';
const VIEWER = '55555555-5555-4555-8555-555555555555';
const WF = '66666666-6666-4666-8666-666666666666';
const RUN = '77777777-7777-4777-8777-777777777777';
const NOTE = '88888888-8888-4888-8888-888888888888';

function fakeStore(overrides = {}) {
  const state = { rows: [], calls: [], members: [], role: 'owner', recipient: null };
  let seq = 0;
  const base = {
    state,
    async getMembership(workspaceId, userId) {
      return workspaceId === WS && userId !== 'outsider' ? state.role : null;
    },
    async listMembers() {
      return state.members;
    },
    async insert(row) {
      state.calls.push(['insert', row]);
      if (row.dedupeKey && state.rows.some((r) => r.user_id === row.userId && r.dedupe_key === row.dedupeKey)) {
        return null;
      }
      const saved = {
        id: `note-${++seq}`,
        workspace_id: row.workspaceId,
        user_id: row.userId,
        kind: row.kind,
        severity: row.severity,
        title: row.title,
        body: row.body,
        payload: row.payload,
        dedupe_key: row.dedupeKey,
        read_at: null,
        created_at: '2026-01-01T00:00:00.000Z',
      };
      state.rows.push(saved);
      return saved;
    },
    async list({ workspaceId, userId, status, limit }) {
      state.calls.push(['list', { workspaceId, userId, status, limit }]);
      return state.rows
        .filter((r) => r.workspace_id === workspaceId && r.user_id === userId)
        .filter((r) => (status === 'unread' ? !r.read_at : status === 'read' ? r.read_at : true))
        .slice(0, limit);
    },
    async unreadCount({ workspaceId, userId }) {
      return state.rows.filter((r) => r.workspace_id === workspaceId && r.user_id === userId && !r.read_at).length;
    },
    async getForUser({ workspaceId, userId, notificationId }) {
      return state.rows.find((r) => r.workspace_id === workspaceId && r.user_id === userId && r.id === notificationId) ?? null;
    },
    async markRead({ workspaceId, userId, notificationId }) {
      const row = state.rows.find((r) => r.workspace_id === workspaceId && r.user_id === userId && r.id === notificationId);
      if (!row) return null;
      row.read_at = '2026-01-02T00:00:00.000Z';
      return row;
    },
    async markAllRead({ workspaceId, userId }) {
      let updated = 0;
      for (const row of state.rows) {
        if (row.workspace_id === workspaceId && row.user_id === userId && !row.read_at) {
          row.read_at = '2026-01-02T00:00:00.000Z';
          updated += 1;
        }
      }
      return updated;
    },
    async getWorkflowRecipient() {
      return state.recipient;
    },
  };
  return Object.assign(base, overrides);
}

async function expectNotificationError(fn, code, status) {
  await assert.rejects(fn, (err) => {
    assert.ok(err instanceof NotificationError);
    assert.equal(err.code, code);
    assert.equal(err.status, status);
    return true;
  });
}

test('notify validates input and deduplicates by key', async () => {
  const store = fakeStore();
  const service = createNotificationService({ store });
  const first = await service.notify({
    workspaceId: WS,
    userId: OWNER,
    kind: 'workflow.completed',
    title: 'Done',
    body: 'Workflow finished.',
    payload: { workflowId: WF },
    dedupeKey: `workflow_terminal:${WF}:completed`,
  });
  assert.equal(first.id, 'note-1');
  assert.equal(first.readAt, null);
  const second = await service.notify({
    workspaceId: WS,
    userId: OWNER,
    kind: 'workflow.completed',
    title: 'Done',
    body: 'Workflow finished.',
    dedupeKey: `workflow_terminal:${WF}:completed`,
  });
  assert.equal(second, null);
  assert.equal(store.state.rows.length, 1);

  for (const [input, code] of [
    [{ workspaceId: 'bad', userId: OWNER, kind: 'workflow.completed', title: 'T' }, 'invalid_notification_target'],
    [{ workspaceId: WS, userId: OWNER, kind: 'Bad Kind', title: 'T' }, 'invalid_notification_kind'],
    [{ workspaceId: WS, userId: OWNER, kind: 'workflow.completed', title: 'T', severity: 'loud' }, 'invalid_severity'],
    [{ workspaceId: WS, userId: OWNER, kind: 'workflow.completed', title: ' ' }, 'invalid_title'],
    [{ workspaceId: WS, userId: OWNER, kind: 'workflow.completed', title: 'T', body: 5 }, 'invalid_body'],
    [{ workspaceId: WS, userId: OWNER, kind: 'workflow.completed', title: 'T', payload: [] }, 'invalid_payload'],
    [{ workspaceId: WS, userId: OWNER, kind: 'workflow.completed', title: 'T', dedupeKey: 'bad key!' }, 'invalid_dedupe_key'],
  ]) {
    await expectNotificationError(() => service.notify(input), code, 400);
  }
});

test('notifyManagers selects members by permission and division', async () => {
  const store = fakeStore();
  store.state.members = [
    { user_id: OWNER, role: 'owner' },
    { user_id: DEV, role: 'developer' },
    { user_id: USER, role: 'security_analyst' },
    { user_id: VIEWER, role: 'viewer' },
  ];
  const service = createNotificationService({ store });
  const created = await service.notifyManagers({
    workspaceId: WS,
    permission: 'commands.manage',
    divisions: ['genesis', 'aegis'],
    kind: 'command.approval_required',
    title: 'Review command',
  });
  assert.equal(created, 1);
  assert.equal(store.state.rows[0].user_id, OWNER);

  const genesis = await service.notifyManagers({
    workspaceId: WS,
    permission: 'workflows.manage',
    divisions: ['genesis'],
    kind: 'workflow.approval_required',
    title: 'Review workflow',
    dedupeKey: 'wf:1',
  });
  assert.equal(genesis, 2);
  assert.deepEqual(
    store.state.rows.filter((r) => r.dedupe_key === 'wf:1').map((r) => r.user_id).sort(),
    [DEV, OWNER].sort(),
  );
  assert.equal(await service.notifyManagers({ workspaceId: WS, permission: 'commands.manage', divisions: [] }), 0);
});

test('quota alerts go to owners and admins once, with no secrets in payloads', async () => {
  const store = fakeStore();
  store.state.members = [
    { user_id: OWNER, role: 'owner' },
    { user_id: DEV, role: 'developer' },
    { user_id: USER, role: 'security_analyst' },
  ];
  let workspaceUsed = 4;
  let workflowUsed = 0;
  const usageStore = {
    async countToday({ workflowId }) {
      return workflowId ? workflowUsed : workspaceUsed;
    },
  };
  const service = createNotificationService({
    store,
    usageStore,
    limits: { workspaceDailyRequests: 5, workflowDailyRequests: 2 },
  });
  const run = { workspace_id: WS, workflow_id: WF };
  assert.equal(await service.checkQuotaAlerts(run), 1, 'workspace 4 of 5 is warning; workflow 0 has no alert');
  assert.equal(store.state.rows.length, 1);
  assert.equal(store.state.rows[0].kind, 'usage.quota_warning');
  assert.equal(store.state.rows[0].severity, 'warning');
  assert.equal(store.state.rows[0].user_id, OWNER);
  assert.deepEqual(store.state.rows[0].payload, {
    scope: 'workspace', status: 'warning', used: 4, limit: 5, window: 'UTC day', date: new Date().toISOString().slice(0, 10),
  });
  assert.equal(JSON.stringify(store.state.rows[0]).includes('secret'), false);

  assert.equal(await service.checkQuotaAlerts(run), 0, 'same warning is deduplicated');
  assert.equal(store.state.rows.length, 1);

  workspaceUsed = 5;
  workflowUsed = 2;
  assert.equal(await service.checkQuotaAlerts(run), 2, 'workspace exceeded plus workflow exceeded');
  assert.equal(store.state.rows.length, 3);
  assert.deepEqual(
    store.state.rows.map((r) => r.kind).sort(),
    ['usage.quota_exceeded', 'usage.quota_exceeded', 'usage.quota_warning'],
  );
  assert.ok(store.state.rows.filter((r) => r.kind === 'usage.quota_exceeded').every((r) => r.severity === 'critical'));
  assert.ok(store.state.rows.some((r) => r.payload.scope === 'workflow' && r.payload.workflowId === WF));

  const unlimited = createNotificationService({ store, usageStore, limits: { workspaceDailyRequests: 0, workflowDailyRequests: 0 } });
  assert.equal(await unlimited.checkQuotaAlerts(run), 0);
  const noUsage = createNotificationService({ store });
  assert.equal(await noUsage.checkQuotaAlerts(run), 0);
});

test('workflow cost budget alerts go to managers once with safe metadata', async () => {
  const store = fakeStore();
  store.state.members = [
    { user_id: OWNER, role: 'owner' },
    { user_id: DEV, role: 'developer' },
    { user_id: USER, role: 'security_analyst' },
  ];
  const usageStore = {
    async countToday() { return 0; },
    async getWorkflowCost() { return 0.1; },
  };
  const service = createNotificationService({
    store,
    usageStore,
    limits: { workspaceDailyRequests: 0, workflowDailyRequests: 0, workflowCostBudgetUsd: 0.1 },
  });
  const run = { workspace_id: WS, workflow_id: WF };
  assert.equal(await service.checkQuotaAlerts(run), 1);
  const row = store.state.rows[0];
  assert.equal(row.kind, 'usage.cost_budget_exceeded');
  assert.equal(row.severity, 'critical');
  assert.equal(row.user_id, OWNER);
  assert.deepEqual(row.payload, {
    scope: 'workflow',
    status: 'exceeded',
    usedUsd: 0.1,
    limitUsd: 0.1,
    window: 'workflow lifetime',
    date: new Date().toISOString().slice(0, 10),
    workflowId: WF,
  });
  assert.equal(JSON.stringify(row).includes('secret'), false);
  assert.equal(await service.checkQuotaAlerts(run), 0, 'same cost alert is deduplicated');

  usageStore.getWorkflowCost = async () => 0.09;
  const warning = createNotificationService({
    store,
    usageStore,
    limits: { workspaceDailyRequests: 0, workflowDailyRequests: 0, workflowCostBudgetUsd: 0.1 },
  });
  assert.equal(await warning.checkQuotaAlerts(run), 1);
  assert.equal(store.state.rows.at(-1).kind, 'usage.cost_budget_warning');
  assert.equal(store.state.rows.at(-1).severity, 'warning');
});

test('workflow finished notifications target the creator and deduplicate', async () => {
  const store = fakeStore();
  const service = createNotificationService({ store });
  assert.equal(await service.notifyWorkflowFinished({ workspaceId: WS, workflowId: WF, outcome: 'completed' }), 0);
  store.state.recipient = { id: WF, workspace_id: WS, division: 'genesis', created_by_user_id: OWNER };
  assert.equal(await service.notifyWorkflowFinished({ workspaceId: WS, workflowId: WF, outcome: 'completed' }), 1);
  assert.equal(await service.notifyWorkflowFinished({ workspaceId: WS, workflowId: WF, outcome: 'completed' }), 0);
  assert.equal(store.state.rows[0].kind, 'workflow.completed');
  assert.deepEqual(store.state.rows[0].payload, { workflowId: WF, division: 'genesis', outcome: 'completed' });

  assert.equal(await service.notifyWorkflowFinished({ workspaceId: WS, workflowId: WF, outcome: 'failed' }), 1);
  assert.equal(store.state.rows.at(-1).kind, 'workflow.failed');
  assert.equal(store.state.rows.at(-1).severity, 'warning');
  assert.equal(await service.notifyWorkflowFinished({ workspaceId: WS, workflowId: WF, outcome: 'other' }), 0);
});

test('inbox listing and read actions enforce membership and ownership', async () => {
  const store = fakeStore();
  store.state.rows = [
    { id: NOTE, workspace_id: WS, user_id: USER, kind: 'workflow.completed', severity: 'info', title: 'A', body: '', payload: {}, dedupe_key: null, read_at: null, created_at: '2026-01-01T00:00:00.000Z' },
    { id: 'note-other', workspace_id: WS, user_id: OWNER, kind: 'workflow.completed', severity: 'info', title: 'B', body: '', payload: {}, dedupe_key: null, read_at: null, created_at: '2026-01-01T00:00:00.000Z' },
  ];
  const service = createNotificationService({ store });
  store.state.role = 'viewer';
  const inbox = await service.listNotifications(USER, WS, {});
  assert.equal(inbox.notifications.length, 1);
  assert.equal(inbox.unreadCount, 1);
  await expectNotificationError(() => service.listNotifications(USER, WS, { status: 'new' }), 'invalid_status', 400);
  await expectNotificationError(() => service.listNotifications(USER, WS, { limit: '0' }), 'invalid_limit', 400);
  assert.equal(await service.getUnreadCount(USER, WS), 1);

  await expectNotificationError(() => service.markRead(USER, WS, 'not-a-uuid'), 'notification_not_found', 404);
  await expectNotificationError(() => service.markRead(USER, WS, 'note-other'), 'notification_not_found', 404);
  const read = await service.markRead(USER, WS, NOTE);
  assert.ok(read.readAt);
  const again = await service.markRead(USER, WS, NOTE);
  assert.equal(again.readAt, read.readAt);
  assert.equal(await service.getUnreadCount(USER, WS), 0);
  assert.deepEqual(await service.markAllRead(USER, WS), { updated: 0 });

  await expectNotificationError(() => service.listNotifications('outsider', WS, {}), 'workspace_not_found', 404);
  await expectNotificationError(() => service.listNotifications(USER, 'bad', {}), 'workspace_not_found', 404);
  store.state.role = null;
  await expectNotificationError(() => service.markAllRead(USER, WS), 'workspace_not_found', 404);
});
