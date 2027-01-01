// Transactional evidence analysis storage for AEGIS (AEG-11).
// Re-checks readiness, authorization, evidence integrity and stores bounded results only.

import { createHash } from 'node:crypto';
import { SandboxError } from './evidence-sandbox.js';

const ANALYSIS_COLUMNS = `id, workspace_id, investigation_id, evidence_id, format,
  evidence_sha256, result_sha256, result, line_count, truncated,
  created_by_user_id, correlation_id, created_at`;

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

export function createAnalysisReads(pool) {
  return {
    async listEvidenceAnalyses({ workspaceId, investigationId, evidenceId }) {
      const evidence = await pool.query(
        'SELECT id FROM aegis_evidence WHERE workspace_id = $1 AND investigation_id = $2 AND id = $3',
        [workspaceId, investigationId, evidenceId],
      );
      if (!evidence.rowCount) return null;
      const res = await pool.query(
        `SELECT ${ANALYSIS_COLUMNS} FROM aegis_evidence_analyses
         WHERE workspace_id = $1 AND investigation_id = $2 AND evidence_id = $3
         ORDER BY created_at DESC, id DESC LIMIT 20`,
        [workspaceId, investigationId, evidenceId],
      );
      return res.rows;
    },
  };
}

export async function analyzeEvidenceTx(pool, {
  workspaceId,
  investigationId,
  evidenceId,
  actorId,
  correlationId,
  analyze,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query(
      'SELECT * FROM aegis_investigations WHERE workspace_id = $1 AND id = $2 FOR UPDATE',
      [workspaceId, investigationId],
    );
    if (!found.rowCount) {
      await rollback(client);
      return { status: 'investigation_not_found' };
    }
    const investigation = found.rows[0];
    if (investigation.status === 'ARCHIVED') {
      await rollback(client);
      return { status: 'investigation_archived' };
    }
    if (investigation.status !== 'ACTIVE') {
      await rollback(client);
      return { status: 'investigation_not_active' };
    }
    if (!investigation.scope_defined_at) {
      await rollback(client);
      return { status: 'scope_not_defined' };
    }
    if (!investigation.authorized_at) {
      await rollback(client);
      return { status: 'authorization_required' };
    }
    const evidenceRes = await client.query(
      `SELECT id, kind, sha256, size_bytes, content FROM aegis_evidence
       WHERE workspace_id = $1 AND investigation_id = $2 AND id = $3`,
      [workspaceId, investigationId, evidenceId],
    );
    if (!evidenceRes.rowCount) {
      await rollback(client);
      return { status: 'evidence_not_found' };
    }
    const evidence = evidenceRes.rows[0];
    const content = Buffer.isBuffer(evidence.content)
      ? evidence.content
      : Buffer.from(evidence.content ?? []);
    const actualSha = createHash('sha256').update(content).digest('hex');
    if (actualSha !== evidence.sha256 || content.length !== evidence.size_bytes) {
      await rollback(client);
      return { status: 'evidence_integrity_failed' };
    }
    let analysis;
    try {
      analysis = await analyze(Buffer.from(content), { kind: evidence.kind });
    } catch (err) {
      await rollback(client);
      if (err instanceof SandboxError) return { status: err.code };
      throw err;
    }
    const inserted = await client.query(
      `INSERT INTO aegis_evidence_analyses
         (workspace_id, investigation_id, evidence_id, format, evidence_sha256,
          result_sha256, result, line_count, truncated, created_by_user_id, correlation_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11)
       RETURNING ${ANALYSIS_COLUMNS}`,
      [
        workspaceId,
        investigationId,
        evidenceId,
        analysis.format,
        evidence.sha256,
        analysis.resultSha256,
        JSON.stringify(analysis.result),
        analysis.lineCount,
        analysis.truncated,
        actorId,
        correlationId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'ok', analysis: inserted.rows[0], durationMs: analysis.durationMs };
  } catch (err) {
    await rollback(client);
    throw err;
  } finally {
    client.release();
  }
}
