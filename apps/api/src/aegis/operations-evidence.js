// AEGIS evidence ingestion and read operations (AEG-02).

import { createHash, randomUUID } from 'node:crypto';
import { InvestigationError, UUID_RE, plainObject } from './validation.js';
import {
  cleanText,
  cleanFilename,
  cleanEvidenceKind,
  cleanIsoTimestamp,
  decodeEvidenceContent,
  cleanExpectedSha256,
  MAX_EVIDENCE_BYTES,
} from './scope-validation.js';
import { publicEvidence } from './presenters.js';

export function createEvidenceOperations({ store, ctx, newId = randomUUID }) {
  async function requireInvestigationRead(actorId, workspaceId, investigationId, action) {
    await ctx.requireRead(actorId, workspaceId, action, 'evidence');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(actorId, workspaceId, action, 'investigation_not_found', 'investigation_not_found', 404, null, 'evidence');
    }
  }

  async function ingestEvidence(actorId, workspaceId, investigationId, input = {}) {
    await ctx.requireManage(actorId, workspaceId, 'evidence.ingest', 'evidence');
    if (!UUID_RE.test(String(investigationId))) {
      await ctx.deny(actorId, workspaceId, 'evidence.ingest', 'investigation_not_found', 'investigation_not_found', 404, null, 'evidence');
    }
    const body = plainObject(input);
    const filename = cleanFilename(body.filename);
    const kind = cleanEvidenceKind(body.kind);
    const source = cleanText(body.source, 300, 'invalid_evidence_source');
    const collectedAt = cleanIsoTimestamp(body.collectedAt, 'invalid_collected_at');
    const content = decodeEvidenceContent(body.contentBase64);
    const expectedSha256 = cleanExpectedSha256(body.sha256);
    const sha256 = createHash('sha256').update(content).digest('hex');
    if (expectedSha256 && expectedSha256 !== sha256) {
      throw new InvestigationError('evidence_hash_mismatch', 400);
    }
    const correlationId = newId();
    const result = await store.ingestEvidence({
      workspaceId,
      investigationId,
      actorId,
      evidence: {
        filename,
        kind,
        source,
        collectedAt,
        content,
        sha256,
        sizeBytes: content.length,
        correlationId,
      },
    });
    if (result.status !== 'ok') {
      await ctx.fail(actorId, workspaceId, 'evidence.ingest', result.status, investigationId, 'evidence');
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'evidence.ingest',
      resourceType: 'evidence',
      resourceId: result.evidence.id,
      outcome: 'ok',
      metadata: {
        investigationId,
        kind,
        sizeBytes: result.evidence.size_bytes,
        sha256: result.evidence.sha256,
      },
    });
    return { status: 'created', evidence: publicEvidence(result.evidence) };
  }

  async function listEvidence(actorId, workspaceId, investigationId) {
    await requireInvestigationRead(actorId, workspaceId, investigationId, 'evidence.access');
    const rows = await store.listEvidence({ workspaceId, investigationId });
    if (rows === null) {
      await ctx.deny(actorId, workspaceId, 'evidence.access', 'investigation_not_found', 'investigation_not_found', 404, investigationId, 'evidence');
    }
    return rows.map(publicEvidence);
  }

  async function getEvidence(actorId, workspaceId, investigationId, evidenceId) {
    await requireInvestigationRead(actorId, workspaceId, investigationId, 'evidence.access');
    if (!UUID_RE.test(String(evidenceId))) {
      await ctx.deny(actorId, workspaceId, 'evidence.access', 'evidence_not_found', 'evidence_not_found', 404, investigationId, 'evidence');
    }
    const row = await store.getEvidence({ workspaceId, investigationId, evidenceId });
    if (!row) {
      await ctx.deny(actorId, workspaceId, 'evidence.access', 'evidence_not_found', 'evidence_not_found', 404, evidenceId, 'evidence');
    }
    return publicEvidence(row);
  }

  async function downloadEvidence(actorId, workspaceId, investigationId, evidenceId) {
    await requireInvestigationRead(actorId, workspaceId, investigationId, 'evidence.download');
    if (!UUID_RE.test(String(evidenceId))) {
      await ctx.deny(actorId, workspaceId, 'evidence.download', 'evidence_not_found', 'evidence_not_found', 404, investigationId, 'evidence');
    }
    const row = await store.getEvidenceContent({ workspaceId, investigationId, evidenceId });
    if (!row) {
      await ctx.deny(actorId, workspaceId, 'evidence.download', 'evidence_not_found', 'evidence_not_found', 404, evidenceId, 'evidence');
    }
    const content = Buffer.isBuffer(row.content) ? row.content : Buffer.from(row.content ?? []);
    const actual = createHash('sha256').update(content).digest('hex');
    if (actual !== row.sha256 || content.length !== row.size_bytes) {
      await ctx.deny(actorId, workspaceId, 'evidence.download', 'evidence_integrity_failed', 'evidence_integrity_failed', 409, evidenceId, 'evidence');
    }
    await ctx.audit({
      actorUserId: actorId,
      workspaceId,
      action: 'evidence.download',
      resourceType: 'evidence',
      resourceId: evidenceId,
      outcome: 'ok',
      metadata: {
        investigationId,
        kind: row.kind,
        sizeBytes: row.size_bytes,
        sha256: row.sha256,
      },
    });
    return { evidence: publicEvidence(row), content };
  }

  return { ingestEvidence, listEvidence, getEvidence, downloadEvidence };
}

export { MAX_EVIDENCE_BYTES };
