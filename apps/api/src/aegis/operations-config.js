// AEGIS investigation update, configuration and lifecycle operations (AEG-01).

import {
  InvestigationError,
  UUID_RE,
  plainObject,
  cleanName,
  requiredText,
  cleanIncidentType,
} from './validation.js';
import { publicInvestigation } from './presenters.js';

export function createConfigOperations({ store, ctx }) {
  async function requireInvestigation(actorId, workspaceId, investigationId, action) {
    await ctx.requireManage(actorId, workspaceId, action);
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(actorId, workspaceId, action, 'investigation_not_found', 'investigation_not_found', 404);
    }
    return investigationId;
  }

  async function updateInvestigation(actorId, workspaceId, investigationId, input = {}) {
    await requireInvestigation(actorId, workspaceId, investigationId, 'investigation.update');
    const body = plainObject(input);
    if (body.name === undefined && body.objective === undefined) {
      throw new InvestigationError('invalid_update', 400);
    }
    const name = body.name === undefined ? null : cleanName(body.name);
    const objective = body.objective === undefined ? null : requiredText(body.objective, 4000, 'invalid_objective');
    const result = await store.updateInvestigation({ workspaceId, investigationId, actorId, name, objective });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'investigation.update', result.status, investigationId);
    }
    const changed = [];
    if (name !== null) changed.push('name');
    if (objective !== null) changed.push('objective');
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'investigation.update',
      resourceId: investigationId,
      outcome: 'ok',
      metadata: { status: result.investigation.status, changed },
    });
    return publicInvestigation(result.investigation);
  }

  async function configureInvestigation(actorId, workspaceId, investigationId, input = {}) {
    await requireInvestigation(actorId, workspaceId, investigationId, 'investigation.configure');
    const body = plainObject(input);
    const incidentType = cleanIncidentType(body.incidentType);
    const result = await store.configureInvestigation({
      workspaceId,
      investigationId,
      actorId,
      incidentType,
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'investigation.configure', result.status, investigationId);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'investigation.configure',
      resourceId: investigationId,
      outcome: 'ok',
      metadata: { status: 'CONFIGURED' },
    });
    return publicInvestigation(result.investigation);
  }

  async function transitionInvestigation(actorId, workspaceId, investigationId, action, auditAction) {
    await requireInvestigation(actorId, workspaceId, investigationId, auditAction);
    const result = await store.transitionInvestigation({ workspaceId, investigationId, actorId, action });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, auditAction, result.status, investigationId);
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: auditAction,
      resourceId: investigationId,
      outcome: 'ok',
      metadata: { status: result.investigation.status },
    });
    return publicInvestigation(result.investigation);
  }

  function activateInvestigation(actorId, workspaceId, investigationId) {
    return transitionInvestigation(actorId, workspaceId, investigationId, 'activate', 'investigation.activate');
  }

  function archiveInvestigation(actorId, workspaceId, investigationId) {
    return transitionInvestigation(actorId, workspaceId, investigationId, 'archive', 'investigation.archive');
  }

  return { updateInvestigation, configureInvestigation, activateInvestigation, archiveInvestigation };
}
