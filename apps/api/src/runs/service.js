// Agent run business rules: contracts, permissions, idempotency and audit (CORE-07).

import { randomUUID } from 'node:crypto';
import { validateAgentTask } from '@syntra/contracts';
import { hasPermission } from '../workspaces/permissions.js';

export class RunError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const RUN_STATUSES = [
  'CREATED',
  'ACTIVE',
  'SUCCEEDED',
  'FAILED',
  'TIMED_OUT',
  'CANCELLED',
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9._:-]{1,120}$/;

function assertId(value, code) {
  if (!UUID_RE.test(String(value))) throw new RunError(code, 404);
}

function publicRun(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    agentId: row.agent_id,
    agentVersionId: row.agent_version_id,
    taskId: row.task_id,
    workflowId: row.workflow_id,
    division: row.division,
    contractVersion: row.contract_version,
    status: row.status,
    task: row.task,
    result: row.result,
    error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
    idempotencyKey: row.idempotency_key,
    correlationId: row.correlation_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    updatedAt: row.updated_at,
  };
}

const MUTATION_FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  agent_not_found: ['agent_not_found', 404, 'agent_not_found'],
  agent_not_active: ['agent_not_active', 409, 'agent_not_active'],
  contract_version_mismatch: ['contract_version_mismatch', 400, 'contract_version_mismatch'],
  task_mismatch: ['task_mismatch', 400, 'task_mismatch'],
  run_not_found: ['run_not_found', 404, 'run_not_found'],
  run_not_cancellable: ['run_not_cancellable', 409, 'run_not_cancellable'],
};

export function createRunService({ store, jobMaxAttempts = 3, newId = randomUUID }) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[runs] audit write failed');
    }
  }

  async function denied(
    actorId,
    workspaceId,
    action,
    reason,
    code,
    status,
    { resourceType = 'workspace', resourceId = workspaceId } = {},
  ) {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType,
      resourceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new RunError(code, status);
  }

  async function requirePermission(actorId, workspaceId, permission, action) {
    assertId(workspaceId, 'workspace_not_found');
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await denied(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404);
    }
    if (!hasPermission(role, permission)) {
      await denied(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403);
    }
    return role;
  }

  async function fail(actorId, workspaceId, agentId, action, status, context = {}) {
    const [code, httpStatus, reason] =
      MUTATION_FAILURES[status] ?? ['internal_error', 500, 'unknown'];
    const resourceType = ['agent_not_found', 'agent_not_active', 'task_mismatch', 'contract_version_mismatch'].includes(code)
      ? 'agent'
      : code === 'run_not_found' || code === 'run_not_cancellable'
        ? 'agent_run'
        : 'workspace';
    const resourceId = resourceType === 'workspace' ? workspaceId : resourceType === 'agent' ? agentId : context.runId ?? workspaceId;
    await denied(actorId, workspaceId, action, reason, code, httpStatus, { resourceType, resourceId });
  }

  async function createRun(actorId, workspaceId, agentId, input = {}) {
    await requirePermission(actorId, workspaceId, 'agents.run', 'agent.run.create');
    assertId(agentId, 'agent_not_found');

    const body = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const task = body.task;
    if (!validateAgentTask(task).valid) {
      await denied(actorId, workspaceId, 'agent.run.create', 'invalid_agent_task', 'invalid_agent_task', 400, {
        resourceType: 'agent',
        resourceId: agentId,
      });
    }
    if (task.workspaceId !== workspaceId || task.agentId !== agentId) {
      await denied(actorId, workspaceId, 'agent.run.create', 'task_mismatch', 'task_mismatch', 400, {
        resourceType: 'agent',
        resourceId: agentId,
      });
    }

    let idempotencyKey = null;
    if (body.idempotencyKey !== undefined && body.idempotencyKey !== null) {
      if (typeof body.idempotencyKey !== 'string' || !KEY_RE.test(body.idempotencyKey)) {
        await denied(actorId, workspaceId, 'agent.run.create', 'invalid_idempotency_key', 'invalid_idempotency_key', 400, {
          resourceType: 'agent',
          resourceId: agentId,
        });
      }
      idempotencyKey = body.idempotencyKey;
    }

    const correlationId = newId();
    const result = await store.createRunWithJob({
      workspaceId,
      agentId,
      actorId,
      task,
      idempotencyKey,
      correlationId,
      jobMaxAttempts,
    });
    if (result.status !== 'created' && result.status !== 'replay') {
      await fail(actorId, workspaceId, agentId, 'agent.run.create', result.status);
    }

    if (result.status === 'created') {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'agent.run.create',
        resourceType: 'agent_run',
        resourceId: result.run.id,
        outcome: 'ok',
        metadata: { division: result.run.division, status: 'CREATED', correlationId },
      });
    }
    return { status: result.status, run: publicRun(result.run) };
  }

  async function listRuns(actorId, workspaceId, agentId, filters = {}) {
    await requirePermission(actorId, workspaceId, 'agents.read', 'agent.run.access');
    assertId(agentId, 'agent_not_found');
    const agent = await store.getAgent(workspaceId, agentId);
    if (!agent) {
      await denied(actorId, workspaceId, 'agent.run.access', 'agent_not_found', 'agent_not_found', 404, {
        resourceType: 'agent',
        resourceId: agentId,
      });
    }
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!RUN_STATUSES.includes(filters.status)) throw new RunError('invalid_status', 400);
      status = filters.status;
    }
    const rows = await store.listRuns({ workspaceId, agentId, status });
    return rows.map(publicRun);
  }

  async function getRun(actorId, workspaceId, agentId, runId) {
    await requirePermission(actorId, workspaceId, 'agents.read', 'agent.run.access');
    assertId(agentId, 'agent_not_found');
    const agent = await store.getAgent(workspaceId, agentId);
    if (!agent) {
      await denied(actorId, workspaceId, 'agent.run.access', 'agent_not_found', 'agent_not_found', 404, {
        resourceType: 'agent',
        resourceId: agentId,
      });
    }
    assertId(runId, 'run_not_found');
    const row = await store.getRun({ workspaceId, agentId, runId });
    if (!row) {
      await denied(actorId, workspaceId, 'agent.run.access', 'run_not_found', 'run_not_found', 404, {
        resourceType: 'agent_run',
        resourceId: runId,
      });
    }
    return publicRun(row);
  }

  async function cancelRun(actorId, workspaceId, agentId, runId) {
    await requirePermission(actorId, workspaceId, 'agents.run', 'agent.run.cancel');
    assertId(agentId, 'agent_not_found');
    assertId(runId, 'run_not_found');
    const result = await store.cancelRun({ workspaceId, agentId, runId, actorId });
    if (result.status !== 'ok') {
      await fail(actorId, workspaceId, agentId, 'agent.run.cancel', result.status, { runId });
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'agent.run.cancel',
      resourceType: 'agent_run',
      resourceId: runId,
      outcome: 'ok',
      metadata: { status: 'CANCELLED' },
    });
    return publicRun(result.run);
  }

  return { createRun, listRuns, getRun, cancelRun };
}
