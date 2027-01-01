// Notification rules: validation, recipient selection, dedupe and alert helpers (CORE-10).
// Notifications are in-app only. Email and webhook delivery are deferred.

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';

export class NotificationError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KIND_RE = /^[a-z][a-z0-9_.]{1,79}$/;
const DEDUPE_RE = /^[A-Za-z0-9._:-]{1,200}$/;
const SEVERITIES = ['info', 'warning', 'critical'];
const STATUSES = ['unread', 'read'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function limitOf(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

function budgetOf(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function costState(used, limit, alertRatio) {
  if (limit <= 0) return null;
  if (used >= limit) return 'exceeded';
  if (used >= limit * alertRatio) return 'warning';
  return null;
}

function cleanText(value, max, code) {
  if (typeof value !== 'string') throw new NotificationError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new NotificationError(code, 400);
  return text;
}

export function publicNotification(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    kind: row.kind,
    severity: row.severity,
    title: row.title,
    body: row.body,
    payload: row.payload ?? {},
    readAt: row.read_at,
    createdAt: row.created_at,
  };
}

function quotaState(used, limit, alertRatio) {
  if (limit <= 0) return null;
  if (used >= limit) return 'exceeded';
  if (used >= Math.ceil(limit * alertRatio)) return 'warning';
  return null;
}

export function createNotificationService({
  store,
  usageStore = null,
  limits = {},
  alertRatio = 0.8,
}) {
  async function notify(input) {
    if (!UUID_RE.test(String(input.workspaceId)) || !UUID_RE.test(String(input.userId))) {
      throw new NotificationError('invalid_notification_target', 400);
    }
    if (typeof input.kind !== 'string' || !KIND_RE.test(input.kind)) {
      throw new NotificationError('invalid_notification_kind', 400);
    }
    const severity = input.severity ?? 'info';
    if (!SEVERITIES.includes(severity)) throw new NotificationError('invalid_severity', 400);
    const title = cleanText(input.title, 200, 'invalid_title');
    const body = input.body === undefined || input.body === null
      ? ''
      : typeof input.body === 'string' && input.body.length <= 1000
        ? input.body
        : null;
    if (body === null) throw new NotificationError('invalid_body', 400);
    const payload = input.payload === undefined ? {} : input.payload;
    if (!isPlainObject(payload)) throw new NotificationError('invalid_payload', 400);
    let dedupeKey = null;
    if (input.dedupeKey !== undefined && input.dedupeKey !== null) {
      if (typeof input.dedupeKey !== 'string' || !DEDUPE_RE.test(input.dedupeKey)) {
        throw new NotificationError('invalid_dedupe_key', 400);
      }
      dedupeKey = input.dedupeKey;
    }
    const row = await store.insert({
      workspaceId: input.workspaceId,
      userId: input.userId,
      kind: input.kind,
      severity,
      title,
      body,
      payload,
      dedupeKey,
    });
    return row ? publicNotification(row) : null;
  }

  async function notifyManagers({
    workspaceId,
    permission,
    divisions,
    kind,
    severity = 'info',
    title,
    body = '',
    payload = {},
    dedupeKey = null,
  }) {
    if (!Array.isArray(divisions) || divisions.length < 1) return 0;
    const members = await store.listMembers(workspaceId);
    let created = 0;
    for (const member of members) {
      if (!hasPermission(member.role, permission)) continue;
      if (!divisions.every((division) => canManageDivision(member.role, division))) continue;
      const result = await notify({
        workspaceId,
        userId: member.user_id,
        kind,
        severity,
        title,
        body,
        payload,
        dedupeKey,
      });
      if (result) created += 1;
    }
    return created;
  }

  async function checkQuotaAlerts(run) {
    if (!usageStore || !run?.workspace_id) return 0;
    const workspaceLimit = limitOf(limits.workspaceDailyRequests, 0);
    const workflowLimit = limitOf(limits.workflowDailyRequests, 0);
    const workflowCostBudgetUsd = budgetOf(limits.workflowCostBudgetUsd, 0);
    const date = new Date().toISOString().slice(0, 10);
    const scopes = [];
    if (workspaceLimit > 0) {
      const used = await usageStore.countToday({ workspaceId: run.workspace_id });
      scopes.push({ scope: 'workspace', id: run.workspace_id, used, limit: workspaceLimit });
    }
    if (workflowLimit > 0 && run.workflow_id) {
      const used = await usageStore.countToday({
        workspaceId: run.workspace_id,
        workflowId: run.workflow_id,
      });
      scopes.push({ scope: 'workflow', id: run.workflow_id, used, limit: workflowLimit });
    }
    if (workflowCostBudgetUsd > 0 && run.workflow_id && typeof usageStore.getWorkflowCost === 'function') {
      const used = await usageStore.getWorkflowCost({
        workspaceId: run.workspace_id,
        workflowId: run.workflow_id,
      });
      scopes.push({ scope: 'cost_budget', id: run.workflow_id, used, limit: workflowCostBudgetUsd });
    }
    let created = 0;
    for (const item of scopes) {
      if (item.scope === 'cost_budget') {
        const status = costState(item.used, item.limit, alertRatio);
        if (!status) continue;
        const usedRounded = Math.round(item.used * 1e6) / 1e6;
        created += await notifyManagers({
          workspaceId: run.workspace_id,
          permission: 'workspace.update',
          divisions: ['genesis', 'aegis'],
          kind: `usage.cost_budget_${status}`,
          severity: status === 'exceeded' ? 'critical' : 'warning',
          title: `LLM workflow cost budget ${status}`,
          body: `Workflow estimated LLM cost is $${usedRounded} of $${item.limit} budget.`,
          payload: {
            scope: 'workflow',
            status,
            usedUsd: usedRounded,
            limitUsd: item.limit,
            window: 'workflow lifetime',
            date,
            workflowId: item.id,
          },
          dedupeKey: `cost_budget:${item.id}:${date}:${status}`,
        });
        continue;
      }
      const status = quotaState(item.used, item.limit, alertRatio);
      if (!status) continue;
      const payload = {
        scope: item.scope,
        status,
        used: item.used,
        limit: item.limit,
        window: 'UTC day',
        date,
      };
      if (item.scope === 'workflow') payload.workflowId = item.id;
      created += await notifyManagers({
        workspaceId: run.workspace_id,
        permission: 'workspace.update',
        divisions: ['genesis', 'aegis'],
        kind: `usage.quota_${status}`,
        severity: status === 'exceeded' ? 'critical' : 'warning',
        title: `LLM request quota ${status}`,
        body: `${item.scope === 'workspace' ? 'Workspace' : 'Workflow'} daily request usage is ${item.used} of ${item.limit} (UTC day).`,
        payload,
        dedupeKey: `quota:${item.scope}:${item.id}:${date}:${status}`,
      });
    }
    return created;
  }

  async function notifyWorkflowFinished({ workspaceId = null, workflowId, outcome }) {
    if (!['completed', 'failed'].includes(outcome)) return 0;
    const row = await store.getWorkflowRecipient({ workspaceId, workflowId });
    if (!row || !row.created_by_user_id) return 0;
    const created = await notify({
      workspaceId: row.workspace_id,
      userId: row.created_by_user_id,
      kind: outcome === 'completed' ? 'workflow.completed' : 'workflow.failed',
      severity: outcome === 'completed' ? 'info' : 'warning',
      title: outcome === 'completed' ? 'Workflow completed' : 'Workflow failed',
      body:
        outcome === 'completed'
          ? 'A workflow finished with status COMPLETED.'
          : 'A workflow finished with status FAILED. Review its error and checkpoints.',
      payload: { workflowId: row.id, division: row.division, outcome },
      dedupeKey: `workflow_terminal:${workflowId}:${outcome}`,
    });
    return created ? 1 : 0;
  }

  async function requirePermission(actorId, workspaceId, permission) {
    if (!UUID_RE.test(String(workspaceId))) throw new NotificationError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) throw new NotificationError('workspace_not_found', 404);
    if (!hasPermission(role, permission)) throw new NotificationError('forbidden', 403);
    return role;
  }

  async function listNotifications(actorId, workspaceId, filters = {}) {
    await requirePermission(actorId, workspaceId, 'notifications.read');
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!STATUSES.includes(filters.status)) throw new NotificationError('invalid_status', 400);
      status = filters.status;
    }
    let limit = 50;
    if (filters.limit !== undefined && filters.limit !== '') {
      const n = Number(filters.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) throw new NotificationError('invalid_limit', 400);
      limit = n;
    }
    const [rows, unreadCount] = await Promise.all([
      store.list({ workspaceId, userId: actorId, status, limit }),
      store.unreadCount({ workspaceId, userId: actorId }),
    ]);
    return { notifications: rows.map(publicNotification), unreadCount };
  }

  async function getUnreadCount(actorId, workspaceId) {
    await requirePermission(actorId, workspaceId, 'notifications.read');
    return store.unreadCount({ workspaceId, userId: actorId });
  }

  async function markRead(actorId, workspaceId, notificationId) {
    await requirePermission(actorId, workspaceId, 'notifications.manage');
    if (!UUID_RE.test(String(notificationId))) throw new NotificationError('notification_not_found', 404);
    const existing = await store.getForUser({
      workspaceId,
      userId: actorId,
      notificationId,
    });
    if (!existing) throw new NotificationError('notification_not_found', 404);
    if (existing.read_at) return publicNotification(existing);
    const updated = await store.markRead({ workspaceId, userId: actorId, notificationId });
    return publicNotification(updated ?? existing);
  }

  async function markAllRead(actorId, workspaceId) {
    await requirePermission(actorId, workspaceId, 'notifications.manage');
    const updated = await store.markAllRead({ workspaceId, userId: actorId });
    return { updated };
  }

  return {
    notify,
    notifyManagers,
    checkQuotaAlerts,
    notifyWorkflowFinished,
    listNotifications,
    getUnreadCount,
    markRead,
    markAllRead,
  };
}
