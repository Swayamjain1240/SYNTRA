// GENESIS requirements operations: reads, analysis and draft edits (GEN-03).
// Submit, revise and review live in operations-requirement-flow.js.

import { randomUUID } from 'node:crypto';
import { ProjectError } from './validation.js';
import { publicRequirement } from './presenters.js';
import {
  REQUIREMENT_STATUSES,
  buildDeterministicBaseline,
  cleanAnalyzeInput,
  cleanRequirementUpdate,
  contentFromBaseline,
} from './requirements-validation.js';
import { REQUIREMENT_RESOURCE, createRequirementAccess } from './requirements-access.js';

export function createRequirementOperations({ store, ctx, newId = randomUUID }) {
  const { requireReadProject, requireManageProject, requireRequirementId } = createRequirementAccess({
    store,
    ctx,
  });

  async function listRequirements(actorId, workspaceId, projectId, filters = {}) {
    await requireReadProject(actorId, workspaceId, projectId, 'requirements.access');
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!REQUIREMENT_STATUSES.includes(filters.status)) throw new ProjectError('invalid_status', 400);
      status = filters.status;
    }
    const rows = await store.listRequirements({ workspaceId, projectId, status });
    return rows.map(publicRequirement);
  }

  async function getRequirement(actorId, workspaceId, projectId, requirementId) {
    const action = 'requirements.access';
    await requireReadProject(actorId, workspaceId, projectId, action);
    await requireRequirementId(actorId, workspaceId, requirementId, action);
    const row = await store.getRequirement({ workspaceId, projectId, requirementId });
    if (!row) {
      await ctx.deny(
        actorId,
        workspaceId,
        action,
        'requirement_not_found',
        'requirement_not_found',
        404,
        null,
        REQUIREMENT_RESOURCE,
      );
    }
    return publicRequirement(row);
  }

  async function getApprovedRequirement(actorId, workspaceId, projectId) {
    await requireReadProject(actorId, workspaceId, projectId, 'requirements.access');
    const row = await store.getApprovedRequirement({ workspaceId, projectId });
    return row ? publicRequirement(row) : null;
  }

  async function analyzeRequirements(actorId, workspaceId, projectId, input = {}) {
    const action = 'requirements.analyze';
    const project = await requireManageProject(actorId, workspaceId, projectId, action);
    const { productBrief, baseline } = cleanAnalyzeInput(input);
    if (project.status === 'ARCHIVED') {
      await ctx.deny(actorId, workspaceId, action, 'project_archived', 'project_archived', 409, projectId, REQUIREMENT_RESOURCE);
    }
    const content = baseline ? contentFromBaseline(baseline) : buildDeterministicBaseline(project);
    const correlationId = newId();
    const result = await store.createRequirement({
      workspaceId,
      projectId,
      actorId,
      correlationId,
      content,
      productBrief,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, action, result.status, projectId, REQUIREMENT_RESOURCE);
    }
    const row = result.requirement;
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action,
      resourceType: REQUIREMENT_RESOURCE,
      resourceId: row.id,
      outcome: 'ok',
      metadata: {
        projectId,
        version: row.version,
        status: row.status,
        analysisMode: row.analysis_mode,
        functionalCount: content.functionalRequirements.length,
        nonFunctionalCount: content.nonFunctionalRequirements.length,
        hasProductBrief: productBrief !== null,
      },
    });
    return publicRequirement(row);
  }

  async function updateRequirement(actorId, workspaceId, projectId, requirementId, input = {}) {
    const action = 'requirements.update';
    const project = await requireManageProject(actorId, workspaceId, projectId, action);
    await requireRequirementId(actorId, workspaceId, requirementId, action);
    if (project.status === 'ARCHIVED') {
      await ctx.deny(actorId, workspaceId, action, 'project_archived', 'project_archived', 409, requirementId, REQUIREMENT_RESOURCE);
    }
    const current = await store.getRequirement({ workspaceId, projectId, requirementId });
    if (!current) {
      await ctx.fail(actorId, workspaceId, action, 'requirement_not_found', requirementId, REQUIREMENT_RESOURCE);
    }
    if (current.status !== 'DRAFT') {
      await ctx.fail(actorId, workspaceId, action, 'requirement_not_editable', requirementId, REQUIREMENT_RESOURCE);
    }
    const { changed, content } = cleanRequirementUpdate(input, current);
    const result = await store.updateRequirementDraft({
      workspaceId,
      projectId,
      requirementId,
      actorId,
      content,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, action, result.status, requirementId, REQUIREMENT_RESOURCE);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action,
      resourceType: REQUIREMENT_RESOURCE,
      resourceId: requirementId,
      outcome: 'ok',
      metadata: { projectId, version: result.requirement.version, status: 'DRAFT', changed },
    });
    return publicRequirement(result.requirement);
  }

  return {
    listRequirements,
    getRequirement,
    getApprovedRequirement,
    analyzeRequirements,
    updateRequirement,
  };
}
