// GENESIS project update, configuration and lifecycle operations (GEN-01).

import { ProjectError, UUID_RE, plainObject, cleanName, requiredText, cleanList } from './validation.js';
import { publicProject } from './presenters.js';

export function createConfigOperations({ store, ctx }) {
  async function requireProject(actorId, workspaceId, projectId, action) {
    await ctx.requireManage(actorId, workspaceId, action);
    if (!UUID_RE.test(String(projectId))) {
      await ctx.deny(actorId, workspaceId, action, 'project_not_found', 'project_not_found', 404);
    }
    return projectId;
  }

  async function updateProject(actorId, workspaceId, projectId, input = {}) {
    await requireProject(actorId, workspaceId, projectId, 'project.update');
    const body = plainObject(input);
    if (body.name === undefined && body.objective === undefined) {
      throw new ProjectError('invalid_update', 400);
    }
    const name = body.name === undefined ? null : cleanName(body.name);
    const objective = body.objective === undefined ? null : requiredText(body.objective, 4000, 'invalid_objective');
    const result = await store.updateProject({ workspaceId, projectId, actorId, name, objective });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'project.update', result.status, projectId);
    }
    const changed = [];
    if (name !== null) changed.push('name');
    if (objective !== null) changed.push('objective');
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'project.update',
      resourceId: projectId,
      outcome: 'ok',
      metadata: { status: result.project.status, changed },
    });
    return publicProject(result.project);
  }

  async function configureProject(actorId, workspaceId, projectId, input = {}) {
    await requireProject(actorId, workspaceId, projectId, 'project.configure');
    const body = plainObject(input);
    const stack = cleanList(body.stack, 'invalid_stack', { min: 1, max: 20, itemMax: 80 });
    const constraints = cleanList(body.constraints, 'invalid_constraints', { min: 0, max: 20, itemMax: 200 });
    const result = await store.configureProject({ workspaceId, projectId, actorId, stack, constraints });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'project.configure', result.status, projectId);
    }
    const stackCount = stack.length;
    const constraintCount = constraints.length;
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'project.configure',
      resourceId: projectId,
      outcome: 'ok',
      metadata: { status: 'CONFIGURED', stackCount, constraintCount },
    });
    return publicProject(result.project);
  }

  async function transitionProject(actorId, workspaceId, projectId, action, auditAction) {
    await requireProject(actorId, workspaceId, projectId, auditAction);
    const result = await store.transitionProject({ workspaceId, projectId, actorId, action });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, auditAction, result.status, projectId);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: auditAction,
      resourceId: projectId,
      outcome: 'ok',
      metadata: { status: result.project.status },
    });
    return publicProject(result.project);
  }

  function activateProject(actorId, workspaceId, projectId) {
    return transitionProject(actorId, workspaceId, projectId, 'activate', 'project.activate');
  }

  function archiveProject(actorId, workspaceId, projectId) {
    return transitionProject(actorId, workspaceId, projectId, 'archive', 'project.archive');
  }

  return { updateProject, configureProject, activateProject, archiveProject };
}
