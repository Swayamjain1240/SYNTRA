// Shared access checks for GENESIS design operations (GEN-04).

import { UUID_RE } from './validation.js';
import { createRequirementAccess } from './requirements-access.js';

export const DESIGN_RESOURCE = 'designs';

export function createDesignAccess({ store, ctx }) {
  const base = createRequirementAccess({ store, ctx });

  function requireReadProject(actorId, workspaceId, projectId, action) {
    return base.requireReadProject(actorId, workspaceId, projectId, action, DESIGN_RESOURCE);
  }

  function requireManageProject(actorId, workspaceId, projectId, action) {
    return base.requireManageProject(actorId, workspaceId, projectId, action, DESIGN_RESOURCE);
  }

  async function requireDesignId(actorId, workspaceId, designId, action) {
    if (!UUID_RE.test(String(designId))) {
      await ctx.deny(actorId, workspaceId, action, 'design_not_found', 'design_not_found', 404, null, DESIGN_RESOURCE);
    }
  }

  return { requireReadProject, requireManageProject, requireDesignId };
}
