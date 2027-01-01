// AEGIS evidence parsing operations through the bounded sandbox baseline (AEG-11).

import { randomUUID } from 'node:crypto';
import { InvestigationError, UUID_RE, plainObject } from './validation.js';
import { publicEvidenceAnalysis } from './presenters.js';
import { createContainerEvidenceSandbox } from './container-sandbox.js';

export function createAnalysisOperations({
  store,
  ctx,
  newId = randomUUID,
  sandboxRunner = createContainerEvidenceSandbox(),
}) {
  async function parseEvidence(actorId, workspaceId, investigationId, evidenceId, input = {}) {
    await ctx.requireManage(actorId, workspaceId, 'evidence.analyze', 'evidence');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(
        actorId, workspaceId, 'evidence.analyze', 'investigation_not_found',
        'investigation_not_found', 404, null, 'evidence',
      );
    }
    if (!UUID_RE.test(String(evidenceId))) {
      await ctx.deny(
        actorId, workspaceId, 'evidence.analyze', 'evidence_not_found',
        'evidence_not_found', 404, evidenceId, 'evidence',
      );
    }
    const body = plainObject(input);
    if (Object.keys(body).length !== 0) {
      throw new InvestigationError('invalid_analysis_request', 400);
    }
    const correlationId = newId();
    const response = await store.analyzeEvidence({
      workspaceId,
      investigationId,
      evidenceId,
      actorId,
      correlationId,
      analyze: sandboxRunner,
    });
    if (response.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'evidence.analyze', response.status, evidenceId, 'evidence');
    }
    const row = response.analysis;
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'evidence.analyze',
      resourceType: 'evidence',
      resourceId: evidenceId,
      outcome: 'ok',
      metadata: {
        investigationId,
        analysisId: row.id,
        format: row.format,
        lineCount: row.line_count,
        truncated: row.truncated,
        resultSha256: row.result_sha256,
      },
    });
    return publicEvidenceAnalysis(row);
  }

  async function listEvidenceAnalyses(actorId, workspaceId, investigationId, evidenceId) {
    await ctx.requireRead(actorId, workspaceId, 'evidence.access', 'evidence');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(
        actorId, workspaceId, 'evidence.access', 'investigation_not_found',
        'investigation_not_found', 404, null, 'evidence',
      );
    }
    if (!UUID_RE.test(String(evidenceId))) {
      await ctx.deny(
        actorId, workspaceId, 'evidence.access', 'evidence_not_found',
        'evidence_not_found', 404, evidenceId, 'evidence',
      );
    }
    const investigation = await store.getInvestigation({ workspaceId, investigationId });
    if (!investigation) {
      await ctx.deny(
        actorId, workspaceId, 'evidence.access', 'investigation_not_found',
        'investigation_not_found', 404, investigationId, 'evidence',
      );
    }
    const rows = await store.listEvidenceAnalyses({ workspaceId, investigationId, evidenceId });
    if (rows === null) {
      await ctx.deny(
        actorId, workspaceId, 'evidence.access', 'evidence_not_found',
        'evidence_not_found', 404, evidenceId, 'evidence',
      );
    }
    return rows.map(publicEvidenceAnalysis);
  }

  return { parseEvidence, listEvidenceAnalyses };
}
