// Command Center rules: classification, division permissions, reviewable plans, approval gates and aggregate status (CORE-10).

import { randomUUID } from 'node:crypto';
import {
  hasPermission,
  canReadDivision,
  canManageDivision,
} from '../workspaces/permissions.js';
import { classifyObjective, normalizeDivisions } from './classifier.js';

export class CommandError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const COMMAND_STATUSES = [
  'DRAFT',
  'AWAITING_APPROVAL',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const HANDOFF_KEYS = ['target', 'scope', 'artifactRefs'];

function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function requiredText(value, max, code) {
  if (typeof value !== 'string') throw new CommandError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new CommandError(code, 400);
  return text;
}

function cleanIdempotencyKey(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !KEY_RE.test(value)) {
    throw new CommandError('invalid_idempotency_key', 400);
  }
  return value;
}

function cleanHandoff(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CommandError('invalid_handoff', 400);
  }
  for (const key of Object.keys(raw)) {
    if (!HANDOFF_KEYS.includes(key)) throw new CommandError('invalid_handoff', 400);
  }
  const target = requiredText(raw.target, 300, 'invalid_handoff');
  const scope = requiredText(raw.scope, 1000, 'invalid_handoff');
  let artifactRefs = [];
  if (raw.artifactRefs !== undefined && raw.artifactRefs !== null) {
    if (!Array.isArray(raw.artifactRefs) || raw.artifactRefs.length > 20) {
      throw new CommandError('invalid_handoff', 400);
    }
    artifactRefs = raw.artifactRefs.map((ref) => {
      if (typeof ref !== 'string') throw new CommandError('invalid_handoff', 400);
      const text = ref.trim();
      if (text.length < 1 || text.length > 200 || /[\u0000-\u001f]/.test(text)) {
        throw new CommandError('invalid_handoff', 400);
      }
      return text;
    });
  }
  return { target, scope, artifactRefs };
}

export function publicCommand(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    title: row.title,
    objective: row.objective,
    classification: row.classification ?? {},
    status: row.status,
    handoff: row.handoff ?? {},
    correlationId: row.correlation_id,
    idempotencyKey: row.idempotency_key,
    error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
    createdByUserId: row.created_by_user_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    updatedAt: row.updated_at,
  };
}

function publicApproval(row) {
  return {
    id: row.id,
    gate: row.gate,
    status: row.status,
    scope: row.scope ?? {},
    requestedByUserId: row.requested_by_user_id,
    decidedByUserId: row.decided_by_user_id,
    decisionNote: row.decision_note,
    createdAt: row.created_at,
    decidedAt: row.decided_at,
  };
}

export function publicCommandDetail(detail) {
  return {
    ...publicCommand(detail.command),
    approvals: detail.approvals.map(publicApproval),
    workflows: detail.workflows.map((row) => ({
      id: row.id,
      division: row.division,
      title: row.title,
      status: row.status,
      correlationId: row.correlation_id,
      error: row.error_code ? { code: row.error_code, message: row.error_message ?? '' } : null,
      createdAt: row.created_at,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
    })),
    results: detail.tasks
      .filter((task) => task.status === 'SUCCEEDED' && typeof task.result_summary === 'string' && task.result_summary.length > 0)
      .map((task) => ({
        workflowId: task.workflow_id,
        division: task.division,
        taskKey: task.task_key,
        title: task.title,
        summary: task.result_summary,
      })),
  };
}

const FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  division_forbidden: ['forbidden', 403, 'division_forbidden'],
  command_not_found: ['command_not_found', 404, 'command_not_found'],
  command_not_plannable: ['command_not_plannable', 409, 'command_not_plannable'],
  no_eligible_agent: ['no_eligible_agent', 409, 'no_eligible_agent'],
  agent_not_eligible: ['agent_not_eligible', 409, 'agent_not_eligible'],
  command_not_awaiting_approval: ['command_not_awaiting_approval', 409, 'command_not_awaiting_approval'],
  approval_not_found: ['approval_not_found', 404, 'approval_not_found'],
  approval_already_decided: ['approval_already_decided', 409, 'approval_already_decided'],
};

export function createCommandService({ store, notificationService = null, newId = randomUUID }) {
  async function audit(event) {
    try {
      await store.audit(event);
    } catch {
      console.error('[commands] audit write failed');
    }
  }

  async function notify(event) {
    if (!notificationService) return;
    try {
      await notificationService.notify(event);
    } catch {
      console.error('[commands] notification failed');
    }
  }

  async function deny(actorId, workspaceId, action, reason, code, status, resourceId = null) {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType: 'command',
      resourceId: resourceId ?? workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new CommandError(code, status);
  }

  async function fail(actorId, workspaceId, action, status, resourceId = null) {
    const [code, httpStatus, reason] = FAILURES[status] ?? ['internal_error', 500, 'unknown'];
    await deny(actorId, workspaceId, action, reason, code, httpStatus, resourceId);
  }

  async function requireRole(actorId, workspaceId, permission, action) {
    if (!UUID_RE.test(String(workspaceId))) throw new CommandError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) await deny(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404);
    if (!hasPermission(role, permission)) {
      await deny(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403);
    }
    return role;
  }

  async function detailOr404(workspaceId, commandId) {
    const detail = await store.getCommandDetail({ workspaceId, commandId });
    if (!detail) throw new CommandError('command_not_found', 404);
    return publicCommandDetail(detail);
  }

  async function createCommand(actorId, workspaceId, input = {}) {
    const role = await requireRole(actorId, workspaceId, 'commands.manage', 'command.create');
    const body = plainObject(input);
    const title = requiredText(body.title, 160, 'invalid_title');
    const objective = requiredText(body.objective, 4000, 'invalid_objective');
    let classification;
    if (body.divisions !== undefined && body.divisions !== null) {
      const divisions = normalizeDivisions(body.divisions);
      if (!divisions) throw new CommandError('invalid_divisions', 400);
      classification = { divisions, source: 'explicit', signals: [] };
    } else {
      classification = classifyObjective(objective);
    }
    for (const division of classification.divisions) {
      if (!canManageDivision(role, division)) {
        await deny(actorId, workspaceId, 'command.create', 'division_forbidden', 'forbidden', 403, workspaceId);
      }
    }
    const idempotencyKey = cleanIdempotencyKey(body.idempotencyKey);
    const correlationId = newId();
    const result = await store.createCommand({
      workspaceId,
      actorId,
      command: { title, objective, classification, idempotencyKey, correlationId },
    });
    if (!['created', 'ok', 'replay'].includes(result.status)) {
      await fail(actorId, workspaceId, 'command.create', result.status);
    }
    if (result.status === 'created' || result.status === 'ok') {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'command.create',
        resourceType: 'command',
        resourceId: result.command.id,
        outcome: 'ok',
        metadata: {
          divisions: classification.divisions,
          source: classification.source,
          status: 'DRAFT',
          correlationId,
        },
      });
    }
    return { status: result.status, command: publicCommand(result.command) };
  }

  async function listCommands(actorId, workspaceId, filters = {}) {
    const role = await requireRole(actorId, workspaceId, 'commands.read', 'command.access');
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!COMMAND_STATUSES.includes(filters.status)) throw new CommandError('invalid_status', 400);
      status = filters.status;
    }
    const rows = await store.listCommands({ workspaceId, status });
    return rows
      .filter((row) => {
        const divisions = row.classification?.divisions ?? [];
        return divisions.length > 0 && divisions.every((division) => canReadDivision(role, division));
      })
      .map(publicCommand);
  }

  async function getCommand(actorId, workspaceId, commandId) {
    const role = await requireRole(actorId, workspaceId, 'commands.read', 'command.access');
    if (!UUID_RE.test(String(commandId))) {
      await deny(actorId, workspaceId, 'command.access', 'command_not_found', 'command_not_found', 404);
    }
    let detail = await store.getCommandDetail({ workspaceId, commandId });
    if (!detail) {
      await deny(actorId, workspaceId, 'command.access', 'command_not_found', 'command_not_found', 404);
    }
    const divisions = detail.command.classification?.divisions ?? [];
    if (!divisions.every((division) => canReadDivision(role, division))) {
      await deny(actorId, workspaceId, 'command.access', 'division_forbidden', 'forbidden', 403);
    }
    if (detail.command.status === 'RUNNING' && detail.workflows.length > 0) {
      const terminal = ['COMPLETED', 'FAILED', 'CANCELLED'];
      if (detail.workflows.every((workflow) => terminal.includes(workflow.status))) {
        const failed = detail.workflows.some((workflow) => workflow.status === 'FAILED');
        const cancelled = detail.workflows.some((workflow) => workflow.status === 'CANCELLED');
        const nextStatus = failed ? 'FAILED' : cancelled ? 'CANCELLED' : 'COMPLETED';
        const errorCode = nextStatus === 'COMPLETED' ? null : failed ? 'workflow_failed' : 'workflow_cancelled';
        const errorMessage = nextStatus === 'COMPLETED'
          ? null
          : failed
            ? 'A division workflow failed.'
            : 'A division workflow was cancelled.';
        const updated = await store.finishCommand({
          workspaceId,
          commandId,
          status: nextStatus,
          errorCode,
          errorMessage,
        });
        if (updated) {
          detail = await store.getCommandDetail({ workspaceId, commandId });
          await audit({
            actorUserId: null,
            workspaceId,
            action: nextStatus === 'COMPLETED' ? 'command.complete' : 'command.failed',
            resourceType: 'command',
            resourceId: commandId,
            outcome: nextStatus === 'COMPLETED' ? 'ok' : 'error',
            metadata: { status: nextStatus, errorCode, workflowCount: detail.workflows.length },
          });
          await notify({
            workspaceId,
            userId: detail.command.created_by_user_id,
            kind: nextStatus === 'COMPLETED' ? 'command.completed' : 'command.failed',
            severity: nextStatus === 'COMPLETED' ? 'info' : 'warning',
            title: nextStatus === 'COMPLETED' ? 'Command completed' : 'Command did not complete',
            body: nextStatus === 'COMPLETED'
              ? 'All division workflows of a command finished successfully.'
              : `A command finished with status ${nextStatus}. Review the linked workflows.`,
            payload: { commandId, status: nextStatus, correlationId: detail.command.correlation_id },
            dedupeKey: `command_terminal:${commandId}:${nextStatus}`,
          });
        }
      }
    }
    return publicCommandDetail(detail);
  }

  async function planCommand(actorId, workspaceId, commandId, input = {}) {
    const role = await requireRole(actorId, workspaceId, 'commands.manage', 'command.plan');
    if (!UUID_RE.test(String(commandId))) {
      await deny(actorId, workspaceId, 'command.plan', 'command_not_found', 'command_not_found', 404);
    }
    const base = await store.getCommandBase({ workspaceId, commandId });
    if (!base) {
      await deny(actorId, workspaceId, 'command.plan', 'command_not_found', 'command_not_found', 404, commandId);
    }
    const divisions = base.classification?.divisions ?? [];
    if (!divisions.every((division) => canManageDivision(role, division))) {
      await deny(actorId, workspaceId, 'command.plan', 'division_forbidden', 'forbidden', 403, commandId);
    }
    const body = plainObject(input);
    for (const key of Object.keys(body)) {
      if (key !== 'handoff') throw new CommandError('invalid_handoff', 400);
    }
    let handoff = null;
    if (divisions.includes('aegis')) {
      if (body.handoff === undefined) throw new CommandError('invalid_handoff', 400);
      handoff = cleanHandoff(body.handoff);
    } else if (body.handoff !== undefined && body.handoff !== null) {
      throw new CommandError('invalid_handoff', 400);
    }
    const result = await store.planCommand({ workspaceId, commandId, actorId, handoff });
    if (result.status !== 'ok') {
      await fail(actorId, workspaceId, 'command.plan', result.status, commandId);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'command.plan',
      resourceType: 'command',
      resourceId: commandId,
      outcome: 'ok',
      metadata: {
        divisions,
        workflowCount: result.workflowCount,
        gates: result.gates,
        status: 'AWAITING_APPROVAL',
      },
    });
    if (notificationService) {
      for (const gate of result.gates) {
        try {
          await notificationService.notifyManagers({
            workspaceId,
            permission: 'commands.manage',
            divisions,
            kind: gate === 'aegis_handoff' ? 'command.handoff_required' : 'command.approval_required',
            severity: gate === 'aegis_handoff' ? 'warning' : 'info',
            title: gate === 'aegis_handoff' ? 'AEGIS handoff awaits approval' : 'Command plan awaits approval',
            body: gate === 'aegis_handoff'
              ? 'Review the authorized target, scope and artifacts before AEGIS can start.'
              : 'Review the command plan and its division workflows before work starts.',
            payload: { commandId, gate, divisions, correlationId: base.correlation_id },
            dedupeKey: `command_approval:${commandId}:${gate}`,
          });
        } catch {
          console.error('[commands] notification failed');
        }
      }
    }
    return detailOr404(workspaceId, commandId);
  }

  async function decideApproval(actorId, workspaceId, commandId, approvalId, input = {}) {
    const body = plainObject(input);
    if (!['approved', 'rejected'].includes(body.decision)) {
      throw new CommandError('invalid_decision', 400);
    }
    let note = null;
    if (body.note !== undefined && body.note !== null) {
      if (typeof body.note !== 'string' || body.note.trim().length > 1000) {
        throw new CommandError('invalid_decision_note', 400);
      }
      note = body.note.trim() || null;
    }
    if (!UUID_RE.test(String(approvalId))) throw new CommandError('approval_not_found', 404);
    const role = await requireRole(actorId, workspaceId, 'commands.manage', 'command.approval');
    if (!UUID_RE.test(String(commandId))) {
      await deny(actorId, workspaceId, 'command.approval', 'command_not_found', 'command_not_found', 404);
    }
    const base = await store.getCommandBase({ workspaceId, commandId });
    if (!base) {
      await deny(actorId, workspaceId, 'command.approval', 'command_not_found', 'command_not_found', 404, commandId);
    }
    const divisions = base.classification?.divisions ?? [];
    if (!divisions.every((division) => canManageDivision(role, division))) {
      await deny(actorId, workspaceId, 'command.approval', 'division_forbidden', 'forbidden', 403, commandId);
    }
    const result = await store.decideApproval({
      workspaceId,
      commandId,
      actorId,
      approvalId,
      decision: body.decision,
      note,
    });
    if (result.status !== 'ok') {
      await fail(actorId, workspaceId, 'command.approval', result.status, commandId);
    }
    await audit({
      actorUserId: actorId,
      workspaceId,
      action: 'command.approval',
      resourceType: 'command',
      resourceId: commandId,
      outcome: 'ok',
      metadata: {
        approvalId,
        gate: result.gate,
        decision: result.decision,
        commandStatus: result.commandStatus,
      },
    });
    if (result.started) {
      await audit({
        actorUserId: actorId,
        workspaceId,
        action: 'command.start',
        resourceType: 'command',
        resourceId: commandId,
        outcome: 'ok',
        metadata: { divisions, workflowCount: result.workflowCount, status: 'RUNNING' },
      });
    }
    return detailOr404(workspaceId, commandId);
  }

  return { createCommand, listCommands, getCommand, planCommand, decideApproval };
}
