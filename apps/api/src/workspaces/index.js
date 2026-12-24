// Workspace module exports (CORE-05).

export { createWorkspaceService, WorkspaceError } from './service.js';
export { createWorkspaceStore } from './store.js';
export { createWorkspaceRouter } from './routes.js';
export { ROLES, PERMISSIONS, isRole, hasPermission, canAssignRole, canManageTarget } from './permissions.js';
