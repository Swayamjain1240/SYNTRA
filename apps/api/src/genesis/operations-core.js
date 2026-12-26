// GENESIS project create, list and read operations (GEN-01).

import { randomUUID } from 'node:crypto';
import { ProjectError, PROJECT_STATUSES, UUID_RE, plainObject, cleanName, requiredText, cleanIdempotencyKey } from './validation.js';
import { publicProject, publicProjectDetail } from './presenters.js';

export function createCoreOperations({ store, ctx, newId = randomUUID }) {
  async function createProject(actorId, workspaceId, input = {}) {
    await ctx.requireManage(actorId, workspaceId, 'project.create');
    const body = plainObject(input);
    const name = cleanName(body.name);
    const objective = requiredText(body.objective, 4000, 'invalid_objective');
    const idempotencyKey = cleanIdempotencyKey(body.idempotencyKey);
    const correlationId = newId();
    const result = await store.createProject({
      workspaceId,
      actorId,
      project: { name, objective, idempotencyKey, correlationId },
    });
    if (!['created', 'ok', 'replay'].includes(result.status)) {
      await ctx.fail(actorId, workspaceId, 'project.create', result.status);
    }
    if (result.status === 'created' || result.status === 'ok') {
      await ctx.audit({
        actorUserId: actorId,
        workspaceId,
        action: 'project.create',
        resourceId: result.project.id,
        outcome: 'ok',
        metadata: { status: 'DRAFT', stackCount: 0, constraintCount: 0, correlationId },
      });
    }
    return { status: result.status, project: publicProject(result.project) };
  }

  async function listProjects(actorId, workspaceId, filters = {}) {
    await ctx.requireRead(actorId, workspaceId, 'project.access');
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!PROJECT_STATUSES.includes(filters.status)) throw new ProjectError('invalid_status', 400);
      status = filters.status;
    }
    const rows = await store.listProjects({ workspaceId, status });
    return rows.map(publicProject);
  }

  async function getProject(actorId, workspaceId, projectId) {
    await ctx.requireRead(actorId, workspaceId, 'project.access');
    if (!UUID_RE.test(String(projectId))) {
      await ctx.deny(actorId, workspaceId, 'project.access', 'project_not_found', 'project_not_found', 404);
    }
    const detail = await store.getProjectDetail({ workspaceId, projectId });
    if (!detail) {
      await ctx.deny(actorId, workspaceId, 'project.access', 'project_not_found', 'project_not_found', 404);
    }
    return publicProjectDetail(detail.project, detail.workflows);
  }

  return { createProject, listProjects, getProject };
}
