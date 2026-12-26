// Shared GENESIS project service helpers: audit, denial and role checks (GEN-01).

import { hasPermission, canReadDivision, canManageDivision } from '../workspaces/permissions.js';
import { ProjectError, UUID_RE } from './validation.js';

export const DIVISION = 'genesis';

const FAILURES = {
  workspace_not_found: ['workspace_not_found', 404, 'not_member'],
  not_member: ['workspace_not_found', 404, 'not_member'],
  forbidden: ['forbidden', 403, 'insufficient_role'],
  division_forbidden: ['forbidden', 403, 'division_forbidden'],
  project_not_found: ['project_not_found', 404, 'project_not_found'],
  project_not_editable: ['project_not_editable', 409, 'project_not_editable'],
  project_not_configurable: ['project_not_configurable', 409, 'project_not_configurable'],
  project_not_activatable: ['project_not_activatable', 409, 'project_not_activatable'],
  project_already_archived: ['project_already_archived', 409, 'project_already_archived'],
  project_name_taken: ['project_name_taken', 409, 'project_name_taken'],
  project_archived: ['project_archived', 409, 'project_archived'],
  requirement_not_found: ['requirement_not_found', 404, 'requirement_not_found'],
  requirement_not_editable: ['requirement_not_editable', 409, 'requirement_not_editable'],
  requirement_not_submittable: ['requirement_not_submittable', 409, 'requirement_not_submittable'],
  requirement_not_reviewable: ['requirement_not_reviewable', 409, 'requirement_not_reviewable'],
  requirement_not_revisable: ['requirement_not_revisable', 409, 'requirement_not_revisable'],
  requirement_version_conflict: ['requirement_version_conflict', 409, 'requirement_version_conflict'],
  requirement_not_approved: ['requirement_not_approved', 409, 'requirement_not_approved'],
  design_not_found: ['design_not_found', 404, 'design_not_found'],
  design_not_submittable: ['design_not_submittable', 409, 'design_not_submittable'],
  design_not_reviewable: ['design_not_reviewable', 409, 'design_not_reviewable'],
  design_version_conflict: ['design_version_conflict', 409, 'design_version_conflict'],
};

export function createProjectContext({ store }) {
  async function audit(event) {
    try {
      await store.audit({ division: DIVISION, resourceType: 'project', ...event });
    } catch {
      console.error('[genesis] audit write failed');
    }
  }

  async function deny(actorId, workspaceId, action, reason, code, status, resourceId = null, resourceType = 'project') {
    await audit({
      actorUserId: actorId,
      workspaceId: code === 'workspace_not_found' ? null : workspaceId,
      action,
      resourceType,
      resourceId: resourceId ?? workspaceId,
      outcome: 'denied',
      metadata: { reason },
    });
    throw new ProjectError(code, status);
  }

  async function fail(actorId, workspaceId, action, status, resourceId = null, resourceType = 'project') {
    const [code, httpStatus, reason] = FAILURES[status] ?? ['internal_error', 500, 'unknown'];
    await deny(actorId, workspaceId, action, reason, code, httpStatus, resourceId, resourceType);
  }

  async function requireRole(actorId, workspaceId, permission, canAccess, action, resourceType = 'project') {
    if (!UUID_RE.test(String(workspaceId))) throw new ProjectError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) await deny(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404, null, resourceType);
    if (!hasPermission(role, permission)) {
      await deny(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403, null, resourceType);
    }
    if (!canAccess(role, DIVISION)) {
      await deny(actorId, workspaceId, action, 'division_forbidden', 'forbidden', 403, null, resourceType);
    }
    return role;
  }

  // GENESIS project access: owner/admin/developer manage; viewer reads only; security_analyst is AEGIS-only.
  function requireManage(actorId, workspaceId, action, resourceType = 'project') {
    return requireRole(actorId, workspaceId, 'projects.manage', canManageDivision, action, resourceType);
  }

  function requireRead(actorId, workspaceId, action, resourceType = 'project') {
    return requireRole(actorId, workspaceId, 'projects.read', canReadDivision, action, resourceType);
  }

  // GEN-02 roster install: requires agent management and project management in the GENESIS division.
  async function requireRoster(actorId, workspaceId, action) {
    if (!UUID_RE.test(String(workspaceId))) throw new ProjectError('workspace_not_found', 404);
    const role = await store.getMembership(workspaceId, actorId);
    if (!role) await deny(actorId, workspaceId, action, 'not_member', 'workspace_not_found', 404, null, 'roster');
    if (!hasPermission(role, 'agents.manage') || !hasPermission(role, 'projects.manage')) {
      await deny(actorId, workspaceId, action, 'insufficient_role', 'forbidden', 403, null, 'roster');
    }
    if (!canManageDivision(role, DIVISION)) {
      await deny(actorId, workspaceId, action, 'division_forbidden', 'forbidden', 403, null, 'roster');
    }
    return role;
  }

  return { audit, deny, fail, requireManage, requireRead, requireRoster };
}
