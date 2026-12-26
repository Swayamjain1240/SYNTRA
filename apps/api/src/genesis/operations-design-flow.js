// GENESIS design proposal flow operations: submit and review decision (GEN-04).

import { plainObject } from './validation.js';
import { publicDesign } from './presenters.js';
import { cleanDecision, cleanEmptyDesignBody } from './designs-validation.js';
import { DESIGN_RESOURCE, createDesignAccess } from './designs-access.js';

export function createDesignFlowOperations({ store, ctx }) {
  const { requireManageProject, requireDesignId } = createDesignAccess({ store, ctx });

  async function submitDesign(actorId, workspaceId, projectId, designId, input = {}) {
    cleanEmptyDesignBody(input);
    const action = 'designs.submit';
    await requireManageProject(actorId, workspaceId, projectId, action);
    await requireDesignId(actorId, workspaceId, designId, action);
    const result = await store.submitDesign({ workspaceId, projectId, designId, actorId });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, action, result.status, designId, DESIGN_RESOURCE);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action,
      resourceType: DESIGN_RESOURCE,
      resourceId: designId,
      outcome: 'ok',
      metadata: {
        projectId,
        kind: result.design.kind,
        version: result.design.version,
        status: result.design.status,
      },
    });
    return publicDesign(result.design);
  }

  async function reviewDesign(actorId, workspaceId, projectId, designId, input = {}) {
    const action = 'designs.review';
    await requireManageProject(actorId, workspaceId, projectId, action);
    await requireDesignId(actorId, workspaceId, designId, action);
    const { decision, note } = cleanDecision(plainObject(input));
    const result = await store.reviewDesign({
      workspaceId,
      projectId,
      designId,
      actorId,
      decision,
      note,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, action, result.status, designId, DESIGN_RESOURCE);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action,
      resourceType: DESIGN_RESOURCE,
      resourceId: designId,
      outcome: 'ok',
      metadata: {
        projectId,
        kind: result.design.kind,
        version: result.design.version,
        decision,
        status: result.design.status,
        supersededVersions: result.supersededVersions ?? [],
      },
    });
    return publicDesign(result.design);
  }

  return { submitDesign, reviewDesign };
}
