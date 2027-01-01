// Shared AEGIS investigation service helpers: audit, denial and role checks (AEG-01).

import { hasPermission, canReadDivision, canManageDivision } from '../workspaces/permissions.js';
import { InvestigationError, UUID_RE } from './validation.js';

export const DIVISION = 'aegis';

const FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  division_forbidden: ['forbidden', 403, 'division_forbidden'],
  investigation_not_found: ['investigation_not_found', 404, 'investigation_not_found'],
  investigation_not_active: ['investigation_not_active', 409, 'investigation_not_active'],
  investigation_not_editable: ['investigation_not_editable', 409, 'investigation_not_editable'],
  investigation_not_configurable: ['investigation_not_configurable', 409, 'investigation_not_configurable'],
  investigation_not_activatable: ['investigation_not_activatable', 409, 'investigation_not_activatable'],
  investigation_already_archived: ['investigation_already_archived', 409, 'investigation_already_archived'],
  investigation_name_taken: ['investigation_name_taken', 409, 'investigation_name_taken'],
  investigation_archived: ['investigation_archived', 409, 'investigation_archived'],
  scope_locked: ['scope_locked', 409, 'scope_locked'],
  scope_not_defined: ['scope_not_defined', 409, 'scope_not_defined'],
  authorization_required: ['authorization_required', 409, 'authorization_required'],
  authorization_already_granted: ['authorization_already_granted', 409, 'authorization_already_granted'],
  authorization_not_granted: ['authorization_not_granted', 409, 'authorization_not_granted'],
  evidence_required: ['evidence_required', 409, 'evidence_required'],
  evidence_source_outside_scope: ['evidence_source_outside_scope', 400, 'evidence_source_outside_scope'],
  evidence_time_outside_scope: ['evidence_time_outside_scope', 400, 'evidence_time_outside_scope'],
  evidence_duplicate: ['evidence_duplicate', 409, 'evidence_duplicate'],
  evidence_limit_reached: ['evidence_limit_reached', 409, 'evidence_limit_reached'],
  evidence_not_found: ['evidence_not_found', 404, 'evidence_not_found'],
  evidence_integrity_failed: ['evidence_integrity_failed', 409, 'evidence_integrity_failed'],
  unsupported_evidence_format: ['unsupported_evidence_format', 400, 'unsupported_evidence_format'],
  analysis_timeout: ['analysis_timeout', 504, 'analysis_timeout'],
  sandbox_unavailable: ['sandbox_unavailable', 503, 'sandbox_unavailable'],
  sandbox_failed: ['sandbox_failed', 500, 'sandbox_failed'],
  slug_taken: ['slug_taken', 409, 'slug_taken'],
  no_eligible_agent: ['no_eligible_agent', 409, 'no_eligible_agent'],
  agent_not_eligible: ['agent_not_eligible', 409, 'agent_not_eligible'],
  orchestration_unavailable: ['orchestration_unavailable', 503, 'orchestration_unavailable'],
  workflow_not_found: ['workflow_not_found', 404, 'workflow_not_found'],
  workflow_not_plannable: ['workflow_not_plannable', 409, 'workflow_not_plannable'],
  invalid_analysis_request: ['invalid_analysis_request', 400, 'invalid_analysis_request'],
};

export function createInvestigationContext({ store }) {
  async function audit(event) {
    try {
      await store.audit({ division: DIVISION, resourceType: 'investigation', ...event });
    } catch {
      console.error('[aegis] audit write failed');
    }
  }

  async function deny(actorId, workspaceId, action, reason, code, status, resourceId = null, resourceType = 'investigation') {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType,
      resourceId: resourceId ?? workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new InvestigationError(code, status);
  }

  async function fail(actorId, workspaceId, action, status, resourceId = null, resourceType = 'investigation') {
    const [code, httpStatus, reason] = FAILURES[status] ?? ['internal_error', 500, 'unknown'];
    await deny(actorId, workspaceId, action, reason, code, httpStatus, resourceId, resourceType);
  }

  async function requireRole(actorId, workspaceId, permission, canAccess, action, resourceType = 'investigation') {
    if (!UUID_RE.test(String(workspaceId))) throw new InvestigationError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) {
      await deny(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404, null, resourceType);
    }
    if (!hasPermission(role, permission)) {
      await deny(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403, null, resourceType);
    }
    if (!canAccess(role, DIVISION)) {
      await deny(actorId, workspaceId, action, 'division_forbidden', 'forbidden', 403, null, resourceType);
    }
    return role;
  }

  // Investigation access: owner/admin/security_analyst manage; viewer reads only; developer is GENESIS-only.
  function requireManage(actorId, workspaceId, action, resourceType = 'investigation') {
    return requireRole(actorId, workspaceId, 'investigations.manage', canManageDivision, action, resourceType);
  }

  function requireRead(actorId, workspaceId, action, resourceType = 'investigation') {
    return requireRole(actorId, workspaceId, 'investigations.read', canReadDivision, action, resourceType);
  }

  // AEG-03 roster install: requires agent management and investigation management in the AEGIS division.
  async function requireRoster(actorId, workspaceId, action) {
    if (!UUID_RE.test(String(workspaceId))) throw new InvestigationError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) await deny(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404, null, 'roster');
    if (!hasPermission(role, 'agents.manage') || !hasPermission(role, 'investigations.manage')) {
      await deny(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403, null, 'roster');
    }
    if (!canManageDivision(role, DIVISION)) {
      await deny(actorId, workspaceId, action, 'division_forbidden', 'forbidden', 403, null, 'roster');
    }
    return role;
  }

  return { audit, deny, fail, requireManage, requireRead, requireRoster };
}
