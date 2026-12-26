// Shared access checks for GENESIS requirements operations (GEN-03).

import { UUID_RE } from './validation.js';

export const REQUIREMENT_RESOURCE = 'requirements';

export function createRequirementAccess({ store, ctx }) {
  async function requireReadProject(
    actorId,
    workspaceId,
    projectId,
    action,
    resourceType = REQUIREMENT_RESOURCE,
  ) {
    await ctx.requireRead(actorId, workspaceId, action, resourceType);
    if (!UUID_RE.test(String(projectId))) {
      await ctx.deny(actorId, workspaceId, action, 'project_not_found', 'project_not_found', 404, null, resourceType);
    }
    const project = await store.getProject({ workspaceId, projectId });
    if (!project) {
      await ctx.deny(actorId, workspaceId, action, 'project_not_found', 'project_not_found', 404, null, resourceType);
    }
    return project;
  }

  async function requireManageProject(
    actorId,
    workspaceId,
    projectId,
    action,
    resourceType = REQUIREMENT_RESOURCE,
  ) {
    await ctx.requireManage(actorId, workspaceId, action, resourceType);
    if (!UUID_RE.test(String(projectId))) {
      await ctx.deny(actorId, workspaceId, action, 'project_not_found', 'project_not_found', 404, null, resourceType);
    }
    const project = await store.getProject({ workspaceId, projectId });
    if (!project) {
      await ctx.deny(actorId, workspaceId, action, 'project_not_found', 'project_not_found', 404, null, resourceType);
    }
    return project;
  }

  async function requireRequirementId(actorId, workspaceId, requirementId, action) {
    if (!UUID_RE.test(String(requirementId))) {
      await ctx.deny(actorId, workspaceId, action, 'requirement_not_found', 'requirement_not_found', 404, null, REQUIREMENT_RESOURCE);
    }
  }

  return { requireReadProject, requireManageProject, requireRequirementId };
}
