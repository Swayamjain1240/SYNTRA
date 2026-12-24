// Role permissions for workspace-scoped actions (SRS §5).

export const ROLES = ['owner', 'admin', 'developer', 'security_analyst', 'viewer'];

export const PERMISSIONS = {
  'workspace.read': ROLES,
  'workspace.update': ['owner', 'admin'],
  'members.read': ROLES,
  'members.manage': ['owner', 'admin'],
  'agents.read': ROLES,
  'agents.manage': ['owner', 'admin'],
  'agents.run': ['owner', 'admin', 'developer', 'security_analyst'],
  'usage.read': ROLES,
};

export function isRole(value) {
  return typeof value === 'string' && ROLES.includes(value);
}

export function hasPermission(role, permission) {
  const allowed = PERMISSIONS[permission];
  return Boolean(allowed && allowed.includes(role));
}

// An owner can grant any role. An admin can grant only non-admin roles.
export function canAssignRole(actorRole, newRole) {
  if (!isRole(newRole) || !hasPermission(actorRole, 'members.manage')) return false;
  if (actorRole === 'owner') return true;
  return newRole !== 'owner' && newRole !== 'admin';
}

// An owner can manage any member. An admin can manage only members and viewers.
export function canManageTarget(actorRole, targetRole) {
  if (!hasPermission(actorRole, 'members.manage')) return false;
  if (actorRole === 'owner') return true;
  return targetRole !== 'owner' && targetRole !== 'admin';
}
