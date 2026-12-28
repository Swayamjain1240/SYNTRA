// AEGIS scope and authorization operations (AEG-02).

import { InvestigationError, UUID_RE, plainObject } from './validation.js';
import {
  cleanText,
  cleanOptionalText,
  cleanStringList,
  cleanTimeRange,
  cleanAuthorizationConfirmation,
} from './scope-validation.js';
import { publicInvestigation } from './presenters.js';

export function createScopeOperations({ store, ctx }) {
  async function requireInvestigation(actorId, workspaceId, investigationId, action) {
    await ctx.requireManage(actorId, workspaceId, action);
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(actorId, workspaceId, action, 'investigation_not_found', 'investigation_not_found', 404);
    }
    return investigationId;
  }

  async function setScope(actorId, workspaceId, investigationId, input = {}) {
    await requireInvestigation(actorId, workspaceId, investigationId, 'investigation.scope');
    const body = plainObject(input);
    const assets = cleanStringList(body.assets, 'invalid_assets', { min: 1, max: 20, itemMax: 300 });
    const timeRange = cleanTimeRange(body.timeRange);
    const exclusions = cleanStringList(body.exclusions, 'invalid_exclusions', { min: 0, max: 20, itemMax: 200 });
    const result = await store.setScope({
      workspaceId,
      investigationId,
      actorId,
      assets,
      timeFrom: timeRange.from,
      timeTo: timeRange.to,
      exclusions,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'investigation.scope', result.status, investigationId);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'investigation.scope',
      resourceId: investigationId,
      outcome: 'ok',
      metadata: {
        status: result.investigation.status,
        assetCount: assets.length,
        exclusionCount: exclusions.length,
        authorizationCleared: result.authorizationCleared,
      },
    });
    return publicInvestigation(result.investigation);
  }

  async function grantAuthorization(actorId, workspaceId, investigationId, input = {}) {
    await requireInvestigation(actorId, workspaceId, investigationId, 'investigation.authorize');
    const body = plainObject(input);
    cleanAuthorizationConfirmation(body.confirmed);
    const authority = cleanText(body.authority, 200, 'invalid_authority');
    const reference = cleanOptionalText(body.reference, 200, 'invalid_reference');
    const result = await store.grantAuthorization({
      workspaceId,
      investigationId,
      actorId,
      authority,
      reference,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'investigation.authorize', result.status, investigationId);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'investigation.authorize',
      resourceId: investigationId,
      outcome: 'ok',
      metadata: { status: result.investigation.status, authorizationGranted: true },
    });
    return publicInvestigation(result.investigation);
  }

  async function revokeAuthorization(actorId, workspaceId, investigationId) {
    await requireInvestigation(actorId, workspaceId, investigationId, 'investigation.authorization_revoke');
    const result = await store.revokeAuthorization({ workspaceId, investigationId, actorId });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'investigation.authorization_revoke', result.status, investigationId);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'investigation.authorization_revoke',
      resourceId: investigationId,
      outcome: 'ok',
      metadata: { status: result.investigation.status, authorizationGranted: false },
    });
    return publicInvestigation(result.investigation);
  }

  return { setScope, grantAuthorization, revokeAuthorization };
}

export { InvestigationError };
