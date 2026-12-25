// Workspace monitoring, audit reads and correlation traces (CORE-10).
// Read-only views over persisted control-plane state. No secrets or payload text are added.

import {
  hasPermission,
  readDivisionsForRole,
  canReadDivision,
} from '../workspaces/permissions.js';

export class ObservabilityError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTION_RE = /^[a-z][a-z0-9_.]{0,119}$/;
const RESOURCE_RE = /^[a-z][a-z0-9_]{0,79}$/;
const CORRELATION_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const OUTCOMES = ['ok', 'denied', 'error'];
const FILTER_DIVISIONS = ['core', 'genesis', 'aegis'];

function countBy(rows, key = 'status', value = 'n') {
  const out = {};
  for (const row of rows) out[row[key]] = row[value];
  return out;
}

function sumCounts(map) {
  return Object.values(map).reduce((total, n) => total + n, 0);
}

export function publicAudit(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    actorUserId: row.actor_user_id,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    division: row.division,
    outcome: row.outcome,
    metadata: row.metadata ?? {},
    createdAt: row.created_at,
  };
}

export function createObservabilityService({
  store,
  usageService = null,
  notificationService = null,
  requestMetrics = null,
}) {
  async function requirePermission(actorId, workspaceId, permission) {
    if (!UUID_RE.test(String(workspaceId))) {
      throw new ObservabilityError('workspace_not_found', 404);
    }
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) throw new ObservabilityError('workspace_not_found', 404);
    if (!hasPermission(role, permission)) throw new ObservabilityError('forbidden', 403);
    return role;
  }

  async function getOverview(actorId, workspaceId) {
    const role = await requirePermission(actorId, workspaceId, 'observability.read');
    const divisions = readDivisionsForRole(role);
    const data = await store.getOverview({ workspaceId, divisions });

    let usage = null;
    if (usageService) {
      try {
        const summary = await usageService.getUsage(actorId, workspaceId, { limit: 1 });
        usage = { summary: summary.summary, quota: summary.quota };
      } catch {
        console.error('[observability] usage summary failed');
      }
    }
    let unread = 0;
    if (notificationService) {
      try {
        unread = await notificationService.getUnreadCount(actorId, workspaceId);
      } catch {
        unread = 0;
      }
    }

    const workflowByStatus = countBy(data.workflowCounts);
    const taskByStatus = countBy(data.taskCounts);
    const runByStatus = countBy(data.runCounts);
    const jobByStatus = countBy(data.jobCounts);
    const commandByStatus = countBy(data.commandCounts);

    const approvalItems = [
      ...data.workflowApprovals.map((row) => ({
        type: 'workflow',
        gate: row.gate,
        division: row.division,
        workflowId: row.workflow_id,
        title: row.title,
        createdAt: row.created_at,
      })),
      ...data.commandApprovals.map((row) => ({
        type: 'command',
        gate: row.gate,
        divisions: row.divisions,
        commandId: row.command_id,
        title: row.title,
        createdAt: row.created_at,
      })),
    ].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    return {
      generatedAt: new Date().toISOString(),
      scope: { divisions },
      workflows: {
        total: sumCounts(workflowByStatus),
        active: workflowByStatus.RUNNING ?? 0,
        byStatus: workflowByStatus,
        completed: data.workflowDuration?.completed ?? 0,
        avgCompletedDurationMs: data.workflowDuration?.avg_duration_ms ?? 0,
        recent: data.recentWorkflows.map((row) => ({
          id: row.id,
          division: row.division,
          title: row.title,
          status: row.status,
          correlationId: row.correlation_id,
          errorCode: row.error_code,
          createdAt: row.created_at,
          finishedAt: row.finished_at,
        })),
      },
      tasks: {
        total: sumCounts(taskByStatus),
        byStatus: taskByStatus,
        retried: data.taskCounts.reduce((total, row) => total + row.retried, 0),
      },
      runs: {
        total: sumCounts(runByStatus),
        byStatus: runByStatus,
        failed: runByStatus.FAILED ?? 0,
        timedOut: runByStatus.TIMED_OUT ?? 0,
        recentFailures: data.recentFailures.map((row) => ({
          id: row.id,
          workflowId: row.workflow_id,
          agentId: row.agent_id,
          division: row.division,
          status: row.status,
          errorCode: row.error_code,
          createdAt: row.created_at,
        })),
      },
      queue: {
        byQueueStatus: data.jobCounts.map((row) => ({
          queue: row.queue,
          status: row.status,
          count: row.n,
        })),
        byStatus: jobByStatus,
        pending: jobByStatus.pending ?? 0,
        running: jobByStatus.running ?? 0,
        deadLetter: jobByStatus.dead_letter ?? 0,
        staleLeases: data.staleLeases,
      },
      commands: {
        total: sumCounts(commandByStatus),
        byStatus: commandByStatus,
      },
      approvals: {
        pendingWorkflow: data.workflowApprovals.length,
        pendingCommand: data.commandApprovals.length,
        pendingTotal: approvalItems.length,
        items: approvalItems,
      },
      notifications: { unread },
      usage,
      audit: {
        recent: data.recentAudit.map((row) => ({
          id: row.id,
          action: row.action,
          resourceType: row.resource_type,
          resourceId: row.resource_id,
          division: row.division,
          outcome: row.outcome,
          createdAt: row.created_at,
        })),
      },
      api: requestMetrics ? requestMetrics.snapshot() : null,
    };
  }

  async function listAudit(actorId, workspaceId, filters = {}) {
    const role = await requirePermission(actorId, workspaceId, 'audit.read');
    const divisions = readDivisionsForRole(role);

    let action = null;
    if (filters.action !== undefined && filters.action !== '') {
      if (typeof filters.action !== 'string' || !ACTION_RE.test(filters.action)) {
        throw new ObservabilityError('invalid_action', 400);
      }
      action = filters.action;
    }
    let outcome = null;
    if (filters.outcome !== undefined && filters.outcome !== '') {
      if (!OUTCOMES.includes(filters.outcome)) throw new ObservabilityError('invalid_outcome', 400);
      outcome = filters.outcome;
    }
    let division = null;
    if (filters.division !== undefined && filters.division !== '') {
      if (!FILTER_DIVISIONS.includes(filters.division)) {
        throw new ObservabilityError('invalid_division', 400);
      }
      if (filters.division !== 'core' && !canReadDivision(role, filters.division)) {
        throw new ObservabilityError('forbidden', 403);
      }
      division = filters.division;
    }
    let resourceType = null;
    if (filters.resourceType !== undefined && filters.resourceType !== '') {
      if (typeof filters.resourceType !== 'string' || !RESOURCE_RE.test(filters.resourceType)) {
        throw new ObservabilityError('invalid_resource_type', 400);
      }
      resourceType = filters.resourceType;
    }
    let limit = 50;
    if (filters.limit !== undefined && filters.limit !== '') {
      const n = Number(filters.limit);
      if (!Number.isInteger(n) || n < 1 || n > 100) {
        throw new ObservabilityError('invalid_limit', 400);
      }
      limit = n;
    }

    const rows = await store.listAudit({
      workspaceId,
      divisions,
      action,
      outcome,
      division,
      resourceType,
      limit,
    });
    return rows.map(publicAudit);
  }

  async function getTrace(actorId, workspaceId, correlationId) {
    const role = await requirePermission(actorId, workspaceId, 'observability.read');
    if (typeof correlationId !== 'string' || !CORRELATION_RE.test(correlationId)) {
      throw new ObservabilityError('invalid_correlation_id', 400);
    }
    const divisions = readDivisionsForRole(role);
    const trace = await store.getTrace({ workspaceId, correlationId, divisions });
    if (!trace.workflows.length && !trace.runs.length && !trace.jobs.length) {
      throw new ObservabilityError('trace_not_found', 404);
    }
    return {
      correlationId,
      workflows: trace.workflows.map((row) => ({
        id: row.id,
        division: row.division,
        title: row.title,
        status: row.status,
        correlationId: row.correlation_id,
        errorCode: row.error_code,
        createdAt: row.created_at,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
      })),
      tasks: trace.tasks.map((row) => ({
        id: row.id,
        workflowId: row.workflow_id,
        taskKey: row.task_key,
        title: row.title,
        status: row.status,
        attemptCount: row.attempt_count,
        runId: row.run_id,
        errorCode: row.error_code,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
      })),
      runs: trace.runs.map((row) => ({
        id: row.id,
        workflowId: row.workflow_id,
        taskId: row.task_id,
        agentId: row.agent_id,
        division: row.division,
        status: row.status,
        errorCode: row.error_code,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
        createdAt: row.created_at,
      })),
      jobs: trace.jobs.map((row) => ({
        id: row.id,
        queue: row.queue,
        jobType: row.job_type,
        status: row.status,
        attempts: row.attempts,
        maxAttempts: row.max_attempts,
        lastErrorCode: row.last_error_code,
        correlationId: row.correlation_id,
        createdAt: row.created_at,
        finishedAt: row.finished_at,
      })),
      usage: trace.usage.map((row) => ({
        workflowId: row.workflow_id,
        taskId: row.task_id,
        runId: row.run_id,
        provider: row.provider,
        model: row.model,
        taskClass: row.task_class,
        status: row.status,
        promptTokens: row.prompt_tokens,
        completionTokens: row.completion_tokens,
        totalTokens: row.total_tokens,
        latencyMs: row.latency_ms,
        estimatedCostUsd: Number(row.estimated_cost_usd),
        attempts: row.attempts,
        errorCode: row.error_code,
        createdAt: row.created_at,
      })),
    };
  }

  return { getOverview, listAudit, getTrace };
}
