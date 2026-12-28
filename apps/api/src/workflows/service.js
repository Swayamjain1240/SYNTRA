// Workflow business rules: validation, permissions, division scope, mapping and audit (CORE-09).

import { randomUUID } from 'node:crypto';
import {
  hasPermission,
  canReadDivision,
  canManageDivision,
  readDivisionsForRole,
  DIVISIONS,
} from '../workspaces/permissions.js';
import { planWorkflowTasks, PlanError } from './planner.js';
import { evaluateGenesisGate, gateVersions } from './genesis-gate.js';
import { evaluateAegisGate } from './aegis-gate.js';

export class WorkflowError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const WORKFLOW_STATUSES = [
  'DRAFT',
  'PLANNED',
  'AWAITING_APPROVAL',
  'RUNNING',
  'VERIFYING',
  'COMPLETED',
  'PAUSED',
  'FAILED',
  'CANCELLED',
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9._:-]{1,120}$/;

function requiredText(value, max, code) {
  if (typeof value !== 'string') throw new WorkflowError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new WorkflowError(code, 400);
  return text;
}

function cleanDivision(value) {
  if (!DIVISIONS.includes(value)) throw new WorkflowError('invalid_division', 400);
  return value;
}

export function publicWorkflowBase(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    division: row.division,
    title: row.title,
    objective: row.objective,
    status: row.status,
    projectId: row.project_id ?? null,
    investigationId: row.investigation_id ?? null,
    maxParallelTasks: row.max_parallel_tasks,
    idempotencyKey: row.idempotency_key,
    correlationId: row.correlation_id,
    error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    updatedAt: row.updated_at,
  };
}

function publicTask(row, dependsOn) {
  return {
    id: row.id,
    taskKey: row.task_key,
    position: row.position,
    title: row.title,
    objective: row.objective,
    capability: row.capability,
    agentId: row.agent_id,
    status: row.status,
    maxAttempts: row.max_attempts,
    attemptCount: row.attempt_count,
    runId: row.run_id,
    dependsOn,
    resultSummary: row.result_summary,
    error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
    readyAt: row.ready_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicApproval(row) {
  return {
    id: row.id,
    gate: row.gate,
    status: row.status,
    scope: row.scope,
    requestedByUserId: row.requested_by_user_id,
    decidedByUserId: row.decided_by_user_id,
    decisionNote: row.decision_note,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

function publicCheckpoint(row) {
  return {
    id: row.id,
    sequence: row.sequence,
    label: row.label,
    state: row.state,
    createdAt: row.created_at,
  };
}

export function publicWorkflowDetail(detail) {
  const depsByTask = new Map();
  for (const dep of detail.dependencies) {
    if (!depsByTask.has(dep.task_id)) depsByTask.set(dep.task_id, []);
    depsByTask.get(dep.task_id).push(dep.depends_on_key);
  }
  return {
    ...publicWorkflowBase(detail.workflow),
    tasks: detail.tasks.map((task) => publicTask(task, depsByTask.get(task.id) ?? [])),
    approvals: detail.approvals.map(publicApproval),
    checkpoints: detail.checkpoints.map(publicCheckpoint),
  };
}

const FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  division_forbidden: ['forbidden', 403, 'division_forbidden'],
  workflow_not_found: ['workflow_not_found', 404, 'workflow_not_found'],
  workflow_not_plannable: ['workflow_not_plannable', 409, 'workflow_not_plannable'],
  agent_not_eligible: ['agent_not_eligible', 409, 'agent_not_eligible'],
  workflow_not_startable: ['workflow_not_startable', 409, 'workflow_not_startable'],
  workflow_not_awaiting_approval: ['workflow_not_awaiting_approval', 409, 'workflow_not_awaiting_approval'],
  approval_not_found: ['approval_not_found', 404, 'approval_not_found'],
  approval_already_decided: ['approval_already_decided', 409, 'approval_already_decided'],
  workflow_not_pausable: ['workflow_not_pausable', 409, 'workflow_not_pausable'],
  workflow_not_resumable: ['workflow_not_resumable', 409, 'workflow_not_resumable'],
  workflow_not_cancellable: ['workflow_not_cancellable', 409, 'workflow_not_cancellable'],
  project_not_found: ['project_not_found', 404, 'project_not_found'],
  project_not_active: ['project_not_active', 409, 'project_not_active'],
  investigation_not_found: ['investigation_not_found', 404, 'investigation_not_found'],
  investigation_not_active: ['investigation_not_active', 409, 'investigation_not_active'],
  scope_not_defined: ['scope_not_defined', 409, 'scope_not_defined'],
  authorization_required: ['authorization_required', 409, 'authorization_required'],
  evidence_required: ['evidence_required', 409, 'evidence_required'],
  requirement_not_approved: ['requirement_not_approved', 409, 'requirement_not_approved'],
  design_not_approved: ['design_not_approved', 409, 'design_not_approved'],
};

export function createWorkflowService({ store, notificationService = null, newId = randomUUID }) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[workflows] audit write failed');
    }
  }

  async function deny(actorId, workspaceId, action, reason, code, status, { resourceType = 'workflow', resourceId = null } = {}) {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType,
      resourceId: resourceId ?? workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new WorkflowError(code, status);
  }

  async function fail(actorId, workspaceId, action, status, resourceId = null) {
    const [code, httpStatus, reason] = FAILURES[status] ?? ['internal_error', 500, 'unknown'];
    await deny(actorId, workspaceId, action, reason, code, httpStatus, {
      resourceType: code === 'workspace_not_found' ? 'workspace' : 'workflow',
      resourceId,
    });
  }

  async function requireRole(actorId, workspaceId, permission, action) {
    if (!UUID_RE.test(String(workspaceId))) throw new WorkflowError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) await deny(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404);
    if (!hasPermission(role, permission)) {
      await deny(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403);
    }
    return role;
  }

  async function requireWorkflowForManage(actorId, workspaceId, workflowId, action) {
    const role = await requireRole(actorId, workspaceId, 'workflows.manage', action);
    if (!UUID_RE.test(String(workflowId))) {
      await deny(actorId, workspaceId, action, 'workflow_not_found', 'workflow_not_found', 404);
    }
    const workflow = await store.getWorkflowBase({ workspaceId, workflowId });
    if (!workflow) {
      await deny(actorId, workspaceId, action, 'workflow_not_found', 'workflow_not_found', 404);
    }
    if (!canManageDivision(role, workflow.division)) {
      await deny(actorId, workspaceId, action, 'division_forbidden', 'forbidden', 403);
    }
    return workflow;
  }

  // GEN-10: project-linked GENESIS workflows need an APPROVED requirement and APPROVED architecture and database designs.
  async function enforceGenesisGate(actorId, workspaceId, workflow, action) {
    if (workflow.division !== 'genesis' || !workflow.project_id) return null;
    const gate = await store.getGenesisGate({ workspaceId, projectId: workflow.project_id });
    const failure = evaluateGenesisGate(gate);
    if (failure) await fail(actorId, workspaceId, action, failure, workflow.id);
    return gate;
  }

  // AEG-02: investigation-linked AEGIS workflows need an ACTIVE investigation, scope, authorization and evidence.
  async function enforceAegisGate(actorId, workspaceId, workflow, action) {
    if (workflow.division !== 'aegis' || !workflow.investigation_id) return null;
    const gate = await store.getAegisGate({ workspaceId, investigationId: workflow.investigation_id });
    const failure = evaluateAegisGate(gate);
    if (failure) await fail(actorId, workspaceId, action, failure, workflow.id);
    return gate;
  }

  async function detailOr404(workspaceId, workflowId) {
    const detail = await store.getWorkflowDetail({ workspaceId, workflowId });
    if (!detail) throw new WorkflowError('workflow_not_found', 404);
    return publicWorkflowDetail(detail);
  }

  async function createWorkflow(actorId, workspaceId, input = {}) {
    const role = await requireRole(actorId, workspaceId, 'workflows.manage', 'workflow.create');
    const body = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const division = cleanDivision(body.division);
    if (!canManageDivision(role, division)) {
      await deny(actorId, workspaceId, 'workflow.create', 'division_forbidden', 'forbidden', 403, {
        resourceType: 'workspace',
        resourceId: workspaceId,
      });
    }
    const title = requiredText(body.title, 160, 'invalid_title');
    const objective = requiredText(body.objective, 4000, 'invalid_objective');
    let maxParallelTasks = 4;
    if (body.maxParallelTasks !== undefined && body.maxParallelTasks !== null) {
      if (!Number.isInteger(body.maxParallelTasks) || body.maxParallelTasks < 1 || body.maxParallelTasks > 20) {
        throw new WorkflowError('invalid_max_parallel_tasks', 400);
      }
      maxParallelTasks = body.maxParallelTasks;
    }
    let idempotencyKey = null;
    if (body.idempotencyKey !== undefined && body.idempotencyKey !== null && body.idempotencyKey !== '') {
      if (typeof body.idempotencyKey !== 'string' || !KEY_RE.test(body.idempotencyKey)) {
        throw new WorkflowError('invalid_idempotency_key', 400);
      }
      idempotencyKey = body.idempotencyKey;
    }
    const correlationId = newId();
    let projectId = null;
    if (body.projectId !== undefined && body.projectId !== null && body.projectId !== '') {
      if (typeof body.projectId !== 'string' || !UUID_RE.test(body.projectId) || division !== 'genesis') {
        throw new WorkflowError('invalid_project', 400);
      }
      projectId = body.projectId;
    }
    let investigationId = null;
    if (body.investigationId !== undefined && body.investigationId !== null && body.investigationId !== '') {
      if (
        typeof body.investigationId !== 'string'
        || !UUID_RE.test(body.investigationId)
        || division !== 'aegis'
      ) {
        throw new WorkflowError('invalid_investigation', 400);
      }
      investigationId = body.investigationId;
    }
    const result = await store.createWorkflow({
      workspaceId,
      actorId,
      workflow: {
        division,
        title,
        objective,
        maxParallelTasks,
        idempotencyKey,
        correlationId,
        projectId,
        investigationId,
      },
    });
    if (result.status !== 'ok' && result.status !== 'replay') {
      await fail(actorId, workspaceId, 'workflow.create', result.status);
    }
    if (result.status === 'created' || result.status === 'ok') {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'workflow.create',
        resourceType: 'workflow',
        resourceId: result.workflow.id,
        outcome: 'ok',
        metadata: { division, status: 'DRAFT', maxParallelTasks, correlationId, projectId, investigationId },
      });
    }
    return { status: result.status, workflow: publicWorkflowBase(result.workflow) };
  }

  async function listWorkflows(actorId, workspaceId, filters = {}) {
    const role = await requireRole(actorId, workspaceId, 'workflows.read', 'workflow.access');
    let divisions = readDivisionsForRole(role);
    if (filters.division !== undefined && filters.division !== '') {
      const division = cleanDivision(filters.division);
      if (!canReadDivision(role, division)) {
        await deny(actorId, workspaceId, 'workflow.access', 'division_forbidden', 'forbidden', 403, {
          resourceType: 'workspace',
          resourceId: workspaceId,
        });
      }
      divisions = [division];
    }
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!WORKFLOW_STATUSES.includes(filters.status)) throw new WorkflowError('invalid_status', 400);
      status = filters.status;
    }
    const rows = await store.listWorkflows({ workspaceId, divisions, status });
    return rows.map(publicWorkflowBase);
  }

  async function getWorkflow(actorId, workspaceId, workflowId) {
    const role = await requireRole(actorId, workspaceId, 'workflows.read', 'workflow.access');
    if (!UUID_RE.test(String(workflowId))) {
      await deny(actorId, workspaceId, 'workflow.access', 'workflow_not_found', 'workflow_not_found', 404);
    }
    const detail = await store.getWorkflowDetail({ workspaceId, workflowId });
    if (!detail) {
      await deny(actorId, workspaceId, 'workflow.access', 'workflow_not_found', 'workflow_not_found', 404);
    }
    if (!canReadDivision(role, detail.workflow.division)) {
      await deny(actorId, workspaceId, 'workflow.access', 'division_forbidden', 'forbidden', 403);
    }
    return publicWorkflowDetail(detail);
  }

  async function planWorkflow(actorId, workspaceId, workflowId, input = {}) {
    const workflow = await requireWorkflowForManage(actorId, workspaceId, workflowId, 'workflow.plan');
    if (workflow.status !== 'DRAFT') throw new WorkflowError('workflow_not_plannable', 409);
    const gate = await enforceGenesisGate(actorId, workspaceId, workflow, 'workflow.plan');
    const aegisGate = await enforceAegisGate(actorId, workspaceId, workflow, 'workflow.plan');
    const agents = await store.listActiveAgents({ workspaceId, division: workflow.division });
    let planned;
    try {
      planned = planWorkflowTasks(input, workflow, agents);
    } catch (err) {
      if (err instanceof PlanError) throw new WorkflowError(err.code, err.status);
      throw err;
    }
    const result = await store.planWorkflow({
      workspaceId,
      workflowId,
      actorId,
      tasks: planned.tasks,
      requireApproval: planned.requireApproval,
    });
    if (result.status !== 'ok') {
      await fail(actorId, workspaceId, 'workflow.plan', result.status, workflowId);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workflow.plan',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'ok',
      metadata: {
        taskCount: planned.tasks.length,
        requireApproval: planned.requireApproval,
        status: result.workflowStatus,
        ...(gate ? { genesisGate: gateVersions(gate) } : {}),
        ...(aegisGate && workflow.investigation_id
          ? { aegisGate: { investigationId: workflow.investigation_id, evidenceCount: aegisGate.evidenceCount } }
          : {}),
      },
    });
    if (result.workflowStatus === 'AWAITING_APPROVAL' && notificationService) {
      try {
        await notificationService.notifyManagers({
          workspaceId,
          permission: 'workflows.manage',
          divisions: [workflow.division],
          kind: 'workflow.approval_required',
          severity: 'info',
          title: 'Workflow plan awaits approval',
          body: 'A workflow plan needs a review decision before it can start.',
          payload: { workflowId, division: workflow.division, status: 'AWAITING_APPROVAL' },
          dedupeKey: `workflow_approval:${workflowId}`,
        });
      } catch {
        console.error('[workflows] notification failed');
      }
    }
    return detailOr404(workspaceId, workflowId);
  }

  async function startWorkflow(actorId, workspaceId, workflowId) {
    const workflow = await requireWorkflowForManage(actorId, workspaceId, workflowId, 'workflow.start');
    await enforceGenesisGate(actorId, workspaceId, workflow, 'workflow.start');
    await enforceAegisGate(actorId, workspaceId, workflow, 'workflow.start');
    const result = await store.startWorkflow({ workspaceId, workflowId, actorId });
    if (result.status !== 'ok') await fail(actorId, workspaceId, 'workflow.start', result.status, workflowId);
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workflow.start',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'ok',
      metadata: { status: 'RUNNING' },
    });
    return detailOr404(workspaceId, workflowId);
  }

  async function decideApproval(actorId, workspaceId, workflowId, approvalId, input = {}) {
    const body = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
    if (!['approved', 'rejected'].includes(body.decision)) {
      throw new WorkflowError('invalid_decision', 400);
    }
    let note = null;
    if (body.note !== undefined && body.note !== null) {
      if (typeof body.note !== 'string' || body.note.trim().length > 1000) {
        throw new WorkflowError('invalid_decision_note', 400);
      }
      note = body.note.trim() || null;
    }
    if (!UUID_RE.test(String(approvalId))) throw new WorkflowError('approval_not_found', 404);
    if (body.decision === 'approved') {
      const workflow = await requireWorkflowForManage(actorId, workspaceId, workflowId, 'workflow.approval');
      await enforceGenesisGate(actorId, workspaceId, workflow, 'workflow.approval');
      await enforceAegisGate(actorId, workspaceId, workflow, 'workflow.approval');
    }
    const result = await store.decideApproval({
      workspaceId,
      workflowId,
      actorId,
      approvalId,
      decision: body.decision,
      note,
    });
    if (result.status !== 'ok') {
      await fail(actorId, workspaceId, 'workflow.approval', result.status, workflowId);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workflow.approval',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'ok',
      metadata: { approvalId, decision: result.decision },
    });
    return detailOr404(workspaceId, workflowId);
  }

  async function pauseWorkflow(actorId, workspaceId, workflowId) {
    const result = await store.pauseWorkflow({ workspaceId, workflowId, actorId });
    if (result.status !== 'ok') await fail(actorId, workspaceId, 'workflow.pause', result.status, workflowId);
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workflow.pause',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'ok',
      metadata: { status: 'PAUSED' },
    });
    return detailOr404(workspaceId, workflowId);
  }

  async function resumeWorkflow(actorId, workspaceId, workflowId) {
    const result = await store.resumeWorkflow({ workspaceId, workflowId, actorId });
    if (result.status !== 'ok') await fail(actorId, workspaceId, 'workflow.resume', result.status, workflowId);
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workflow.resume',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'ok',
      metadata: { status: 'RUNNING' },
    });
    return detailOr404(workspaceId, workflowId);
  }

  async function cancelWorkflow(actorId, workspaceId, workflowId) {
    const result = await store.cancelWorkflow({ workspaceId, workflowId, actorId });
    if (result.status !== 'ok') await fail(actorId, workspaceId, 'workflow.cancel', result.status, workflowId);
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'workflow.cancel',
      resourceType: 'workflow',
      resourceId: workflowId,
      outcome: 'ok',
      metadata: { status: 'CANCELLED' },
    });
    return detailOr404(workspaceId, workflowId);
  }

  return {
    createWorkflow,
    listWorkflows,
    getWorkflow,
    planWorkflow,
    startWorkflow,
    decideApproval,
    pauseWorkflow,
    resumeWorkflow,
    cancelWorkflow,
  };
}
