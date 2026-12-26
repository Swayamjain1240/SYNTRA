// GENESIS requirements flow operations: submit, revise and review decision (GEN-03).

import { randomUUID } from 'node:crypto';
import { plainObject } from './validation.js';
import { publicRequirement } from './presenters.js';
import { cleanDecision, cleanEmptyBody } from './requirements-validation.js';
import { REQUIREMENT_RESOURCE, createRequirementAccess } from './requirements-access.js';

export function createRequirementFlowOperations({ store, ctx, newId = randomUUID }) {
  const { requireManageProject, requireRequirementId } = createRequirementAccess({ store, ctx });

  async function transitionRequirement(actorId, workspaceId, projectId, requirementId, action, call, metadataFor) {
    await requireManageProject(actorId, workspaceId, projectId, action);
    await requireRequirementId(actorId, workspaceId, requirementId, action);
    const result = await call();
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
      metadata: metadataFor(result),
    });
    return publicRequirement(result.requirement);
  }

  async function submitRequirement(actorId, workspaceId, projectId, requirementId, input = {}) {
    cleanEmptyBody(input);
    return transitionRequirement(
      actorId,
      workspaceId,
      projectId,
      requirementId,
      'requirements.submit',
      () => store.submitRequirement({ workspaceId, projectId, requirementId, actorId }),
      (result) => ({ projectId, version: result.requirement.version, status: result.requirement.status }),
    );
  }

  async function reviseRequirement(actorId, workspaceId, projectId, requirementId, input = {}) {
    cleanEmptyBody(input);
    return transitionRequirement(
      actorId,
      workspaceId,
      projectId,
      requirementId,
      'requirements.revise',
      () =>
        store.reviseRequirement({
          workspaceId,
          projectId,
          requirementId,
          actorId,
          correlationId: newId(),
        }),
      (result) => ({
        projectId,
        version: result.requirement.version,
        derivedFromVersion: result.requirement.derived_from_version,
        status: 'DRAFT',
      }),
    );
  }

  async function reviewRequirement(actorId, workspaceId, projectId, requirementId, input = {}) {
    const action = 'requirements.review';
    await requireManageProject(actorId, workspaceId, projectId, action);
    await requireRequirementId(actorId, workspaceId, requirementId, action);
    const { decision, note } = cleanDecision(plainObject(input));
    const result = await store.reviewRequirement({
      workspaceId,
      projectId,
      requirementId,
      actorId,
      decision,
      note,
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
      metadata: {
        projectId,
        version: result.requirement.version,
        decision,
        status: result.requirement.status,
        supersededVersions: result.supersededVersions ?? [],
      },
    });
    return publicRequirement(result.requirement);
  }

  return { submitRequirement, reviseRequirement, reviewRequirement };
}
