// Command Center plan and approval decision operations (CORE-10).

import { canManageDivision } from '../workspaces/permissions.js';
import {
  CommandError,
  UUID_RE,
  plainObject,
  cleanHandoff,
} from './validation.js';

export function createApprovalOperations({ store, ctx, notificationService = null }) {
  async function planCommand(actorId, workspaceId, commandId, input = {}) {
    const role = await ctx.requireRole(actorId, workspaceId, 'commands.manage', 'command.plan');
    if (!UUID_RE.test(String(commandId))) {
      await ctx.deny(actorId, workspaceId, 'command.plan', 'command_not_found', 'command_not_found', 404);
    }
    const base = await store.getCommandBase({ workspaceId, commandId });
    if (!base) {
      await ctx.deny(actorId, workspaceId, 'command.plan', 'command_not_found', 'command_not_found', 404, commandId);
    }
    const divisions = base.classification?.divisions ?? [];
    if (!divisions.every((division) => canManageDivision(role, division))) {
      await ctx.deny(actorId, workspaceId, 'command.plan', 'division_forbidden', 'forbidden', 403, commandId);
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
      await ctx.fail(actorId, workspaceId, 'command.plan', result.status, commandId);
    }
    await ctx.audit({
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
    return ctx.detailOr404(workspaceId, commandId);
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
    const role = await ctx.requireRole(actorId, workspaceId, 'commands.manage', 'command.approval');
    if (!UUID_RE.test(String(commandId))) {
      await ctx.deny(actorId, workspaceId, 'command.approval', 'command_not_found', 'command_not_found', 404);
    }
    const base = await store.getCommandBase({ workspaceId, commandId });
    if (!base) {
      await ctx.deny(actorId, workspaceId, 'command.approval', 'command_not_found', 'command_not_found', 404, commandId);
    }
    const divisions = base.classification?.divisions ?? [];
    if (!divisions.every((division) => canManageDivision(role, division))) {
      await ctx.deny(actorId, workspaceId, 'command.approval', 'division_forbidden', 'forbidden', 403, commandId);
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
      await ctx.fail(actorId, workspaceId, 'command.approval', result.status, commandId);
    }
    await ctx.audit({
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
      await ctx.audit({
        actorUserId: actorId,
        workspaceId,
        action: 'command.start',
        resourceType: 'command',
        resourceId: commandId,
        outcome: 'ok',
        metadata: { divisions, workflowCount: result.workflowCount, status: 'RUNNING' },
      });
    }
    return ctx.detailOr404(workspaceId, commandId);
  }

  return { planCommand, decideApproval };
}
