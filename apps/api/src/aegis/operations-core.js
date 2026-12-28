// AEGIS investigation create, list and read operations (AEG-01).

import { randomUUID } from 'node:crypto';
import {
  InvestigationError,
  INVESTIGATION_STATUSES,
  UUID_RE,
  plainObject,
  cleanName,
  requiredText,
  cleanIdempotencyKey,
} from './validation.js';
import { publicInvestigation, publicInvestigationDetail } from './presenters.js';
import { evaluateAegisReadiness } from './readiness.js';

export function createCoreOperations({ store, ctx, newId = randomUUID }) {
  async function createInvestigation(actorId, workspaceId, input = {}) {
    await ctx.requireManage(actorId, workspaceId, 'investigation.create');
    const body = plainObject(input);
    const name = cleanName(body.name);
    const objective = requiredText(body.objective, 4000, 'invalid_objective');
    const idempotencyKey = cleanIdempotencyKey(body.idempotencyKey);
    const correlationId = newId();
    const result = await store.createInvestigation({
      workspaceId,
      actorId,
      investigation: { name, objective, idempotencyKey, correlationId },
    });
    if (!['created', 'ok', 'replay'].includes(result.status)) {
      await ctx.fail(actorId, workspaceId, 'investigation.create', result.status);
    }
    if (result.status === 'created' || result.status === 'ok') {
      await ctx.audit({
        actorUserId: actorId,
        workspaceId,
        action: 'investigation.create',
        resourceId: result.investigation.id,
        outcome: 'ok',
        metadata: { status: 'DRAFT', correlationId },
      });
    }
    return { status: result.status, investigation: publicInvestigation(result.investigation) };
  }

  async function listInvestigations(actorId, workspaceId, filters = {}) {
    await ctx.requireRead(actorId, workspaceId, 'investigation.access');
    let status = null;
    if (filters.status !== undefined && filters.status !== '') {
      if (!INVESTIGATION_STATUSES.includes(filters.status)) throw new InvestigationError('invalid_status', 400);
      status = filters.status;
    }
    const rows = await store.listInvestigations({ workspaceId, status });
    return rows.map(publicInvestigation);
  }

  async function getInvestigation(actorId, workspaceId, investigationId) {
    await ctx.requireRead(actorId, workspaceId, 'investigation.access');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(actorId, workspaceId, 'investigation.access', 'investigation_not_found', 'investigation_not_found', 404);
    }
    const detail = await store.getInvestigationDetail({ workspaceId, investigationId });
    if (!detail) {
      await ctx.deny(actorId, workspaceId, 'investigation.access', 'investigation_not_found', 'investigation_not_found', 404);
    }
    const evidence = detail.evidence ?? [];
    const readiness = evaluateAegisReadiness({
      investigation: detail.investigation,
      evidenceCount: evidence.length,
    });
    return publicInvestigationDetail(detail.investigation, detail.workflows, evidence, readiness);
  }

  return { createInvestigation, listInvestigations, getInvestigation };
}
