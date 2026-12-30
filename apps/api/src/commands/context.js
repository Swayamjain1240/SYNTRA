// Shared Command Center service helpers: audit, notification, denial and role checks (CORE-10).

import { hasPermission } from '../workspaces/permissions.js';
import { CommandError, UUID_RE } from './validation.js';
import { publicCommandDetail } from './presenters.js';

const FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  division_forbidden: ['forbidden', 403, 'division_forbidden'],
  command_not_found: ['command_not_found', 404, 'command_not_found'],
  command_not_plannable: ['command_not_plannable', 409, 'command_not_plannable'],
  no_eligible_agent: ['no_eligible_agent', 409, 'no_eligible_agent'],
  agent_not_eligible: ['agent_not_eligible', 409, 'agent_not_eligible'],
  investigation_not_found: ['investigation_not_found', 404, 'investigation_not_found'],
  investigation_not_active: ['investigation_not_active', 409, 'investigation_not_active'],
  scope_not_defined: ['scope_not_defined', 409, 'scope_not_defined'],
  authorization_required: ['authorization_required', 409, 'authorization_required'],
  evidence_required: ['evidence_required', 409, 'evidence_required'],
  command_not_awaiting_approval: ['command_not_awaiting_approval', 409, 'command_not_awaiting_approval'],
  approval_not_found: ['approval_not_found', 404, 'approval_not_found'],
  approval_already_decided: ['approval_already_decided', 409, 'approval_already_decided'],
};

export function createCommandContext({ store, notificationService = null }) {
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

  return { audit, notify, deny, fail, requireRole, detailOr404 };
}
