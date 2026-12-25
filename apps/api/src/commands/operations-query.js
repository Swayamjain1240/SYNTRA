// Command Center create, list and read operations with lazy terminal aggregation (CORE-10).

import { randomUUID } from 'node:crypto';
import { canReadDivision, canManageDivision } from '../workspaces/permissions.js';
import { classifyObjective, normalizeDivisions } from './classifier.js';
import {
  CommandError,
  COMMAND_STATUSES,
  UUID_RE,
  plainObject,
  requiredText,
  cleanIdempotencyKey,
} from './validation.js';
import { publicCommand, publicCommandDetail } from './presenters.js';

async function reconcileTerminal(ctx, store, workspaceId, commandId, detail) {
  if (detail.command.status !== 'RUNNING' || detail.workflows.length === 0) return detail;
  const terminal = ['COMPLETED', 'FAILED', 'CANCELLED'];
  if (!detail.workflows.every((workflow) => terminal.includes(workflow.status))) return detail;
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
  if (!updated) return detail;
  const next = await store.getCommandDetail({ workspaceId, commandId });
  await ctx.audit({
    actorUserId: null,
    workspaceId,
    action: nextStatus === 'COMPLETED' ? 'command.complete' : 'command.failed',
    resourceType: 'command',
    resourceId: commandId,
    outcome: nextStatus === 'COMPLETED' ? 'ok' : 'error',
    metadata: { status: nextStatus, errorCode, workflowCount: next.workflows.length },
  });
  await ctx.notify({
    workspaceId,
    userId: next.command.created_by_user_id,
    kind: nextStatus === 'COMPLETED' ? 'command.completed' : 'command.failed',
    severity: nextStatus === 'COMPLETED' ? 'info' : 'warning',
    title: nextStatus === 'COMPLETED' ? 'Command completed' : 'Command did not complete',
    body: nextStatus === 'COMPLETED'
      ? 'All division workflows of a command finished successfully.'
      : `A command finished with status ${nextStatus}. Review the linked workflows.`,
    payload: { commandId, status: nextStatus, correlationId: next.command.correlation_id },
    dedupeKey: `command_terminal:${commandId}:${nextStatus}`,
  });
  return next;
}

export function createQueryOperations({ store, ctx, newId = randomUUID }) {
  async function createCommand(actorId, workspaceId, input = {}) {
    const role = await ctx.requireRole(actorId, workspaceId, 'commands.manage', 'command.create');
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
        await ctx.deny(actorId, workspaceId, 'command.create', 'division_forbidden', 'forbidden', 403, workspaceId);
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
      await ctx.fail(actorId, workspaceId, 'command.create', result.status);
    }
    if (result.status === 'created' || result.status === 'ok') {
      await ctx.audit({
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
    const role = await ctx.requireRole(actorId, workspaceId, 'commands.read', 'command.access');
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
    const role = await ctx.requireRole(actorId, workspaceId, 'commands.read', 'command.access');
    if (!UUID_RE.test(String(commandId))) {
      await ctx.deny(actorId, workspaceId, 'command.access', 'command_not_found', 'command_not_found', 404);
    }
    let detail = await store.getCommandDetail({ workspaceId, commandId });
    if (!detail) {
      await ctx.deny(actorId, workspaceId, 'command.access', 'command_not_found', 'command_not_found', 404);
    }
    const divisions = detail.command.classification?.divisions ?? [];
    if (!divisions.every((division) => canReadDivision(role, division))) {
      await ctx.deny(actorId, workspaceId, 'command.access', 'division_forbidden', 'forbidden', 403);
    }
    detail = await reconcileTerminal(ctx, store, workspaceId, commandId, detail);
    return publicCommandDetail(detail);
  }

  return { createCommand, listCommands, getCommand };
}
