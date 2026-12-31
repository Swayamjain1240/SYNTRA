// Role permissions for workspace-scoped actions (SRS §5).

export const ROLES = ['owner', 'admin', 'developer', 'security_analyst', 'viewer'];
export const DIVISIONS = ['genesis', 'aegis'];

export const PERMISSIONS = {
  'workspace.read': ROLES,
  'workspace.update': ['owner', 'admin'],
  'members.read': ROLES,
  'members.manage': ['owner', 'admin'],
  'agents.read': ROLES,
  'agents.manage': ['owner', 'admin'],
  'agents.run': ['owner', 'admin', 'developer', 'security_analyst'],
  'tools.read': ROLES,
  'tools.manage': ['owner', 'admin'],
  'tools.execute': ['owner', 'admin', 'developer', 'security_analyst'],
  'artifacts.read': ROLES,
  'artifacts.manage': ['owner', 'admin', 'developer', 'security_analyst'],
  'usage.read': ROLES,
  'workflows.read': ROLES,
  'workflows.manage': ['owner', 'admin', 'developer', 'security_analyst'],
  'memory.read': ROLES,
  'memory.write': ['owner', 'admin', 'developer', 'security_analyst'],
  'commands.read': ROLES,
  'commands.manage': ['owner', 'admin', 'developer', 'security_analyst'],
  'projects.read': ROLES,
  'projects.manage': ['owner', 'admin', 'developer', 'security_analyst'],
  'investigations.read': ROLES,
  'investigations.manage': ['owner', 'admin', 'developer', 'security_analyst'],
  'observability.read': ROLES,
  'audit.read': ROLES,
  'notifications.read': ROLES,
  'notifications.manage': ROLES,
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

const READ_DIVISIONS = {
  owner: DIVISIONS,
  admin: DIVISIONS,
  viewer: DIVISIONS,
  developer: ['genesis'],
  security_analyst: ['aegis'],
};

export function readDivisionsForRole(role) {
  return READ_DIVISIONS[role] ?? [];
}

export function canReadDivision(role, division) {
  return DIVISIONS.includes(division) && readDivisionsForRole(role).includes(division);
}

// Owner/admin manage both divisions. Developer manages GENESIS; security_analyst manages AEGIS.
export function canManageDivision(role, division) {
  if (!isRole(role) || !DIVISIONS.includes(division)) return false;
  if (role === 'owner' || role === 'admin') return true;
  if (role === 'developer') return division === 'genesis';
  if (role === 'security_analyst') return division === 'aegis';
  return false;
}

// An owner can manage any member. An admin can manage only members and viewers.
export function canManageTarget(actorRole, targetRole) {
  if (!hasPermission(actorRole, 'members.manage')) return false;
  if (actorRole === 'owner') return true;
  return targetRole !== 'owner' && targetRole !== 'admin';
}
