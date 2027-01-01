// Transactional evidence ingestion and read queries for AEGIS (AEG-02).

import { hasPermission, canManageDivision } from '../workspaces/permissions.js';
import { DIVISION } from './context.js';
import { MAX_EVIDENCE_ITEMS } from './scope-validation.js';

const EVIDENCE_COLUMNS = `id, workspace_id, investigation_id, filename, kind, source,
  collected_at, ingested_at, sha256, size_bytes, uploaded_by_user_id, correlation_id, created_at`;

async function rollback(client) {
  try {
    await client.query('ROLLBACK');
  } catch {
    // Ignore rollback errors; the caller gets the original status or error.
  }
}

async function checkActor(client, workspaceId, actorId) {
  const ws = await client.query('SELECT id FROM workspaces WHERE id = $1 FOR UPDATE', [workspaceId]);
  if (!ws.rowCount) return { ok: false, status: 'workspace_not_found' };
  const actor = await client.query(
    'SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2',
    [workspaceId, actorId],
  );
  if (!actor.rowCount) return { ok: false, status: 'not_member' };
  const role = actor.rows[0].role;
  if (!hasPermission(role, 'investigations.manage')) return { ok: false, status: 'forbidden' };
  if (!canManageDivision(role, DIVISION)) return { ok: false, status: 'division_forbidden' };
  return { ok: true, role };
}

export function createEvidenceReads(pool) {
  return {
    async listEvidence({ workspaceId, investigationId }) {
      const exists = await pool.query(
        'SELECT id FROM aegis_investigations WHERE workspace_id = $1 AND id = $2',
        [workspaceId, investigationId],
      );
      if (!exists.rowCount) return null;
      const res = await pool.query(
        `SELECT ${EVIDENCE_COLUMNS} FROM aegis_evidence
         WHERE workspace_id = $1 AND investigation_id = $2
         ORDER BY ingested_at DESC, id DESC LIMIT 100`,
        [workspaceId, investigationId],
      );
      return res.rows;
    },

    async getEvidence({ workspaceId, investigationId, evidenceId }) {
      const res = await pool.query(
        `SELECT ${EVIDENCE_COLUMNS} FROM aegis_evidence
         WHERE workspace_id = $1 AND investigation_id = $2 AND id = $3`,
        [workspaceId, investigationId, evidenceId],
      );
      return res.rows[0] ?? null;
    },

    async getEvidenceContent({ workspaceId, investigationId, evidenceId }) {
      const res = await pool.query(
        `SELECT ${EVIDENCE_COLUMNS}, content FROM aegis_evidence
         WHERE workspace_id = $1 AND investigation_id = $2 AND id = $3`,
        [workspaceId, investigationId, evidenceId],
      );
      return res.rows[0] ?? null;
    },
  };
}

export async function ingestEvidenceTx(pool, {
  workspaceId,
  investigationId,
  actorId,
  evidence,
}) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const actor = await checkActor(client, workspaceId, actorId);
    if (!actor.ok) {
      await rollback(client);
      return { status: actor.status };
    }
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
    const assets = Array.isArray(investigation.scope_assets) ? investigation.scope_assets : [];
    const allowed = assets.some((asset) => String(asset).trim().toLowerCase() === evidence.source.toLowerCase());
    if (!allowed) {
      await rollback(client);
      return { status: 'evidence_source_outside_scope' };
    }
    const collected = new Date(evidence.collectedAt).getTime();
    const from = new Date(investigation.scope_time_from).getTime();
    const to = new Date(investigation.scope_time_to).getTime();
    if (collected < from || collected > to) {
      await rollback(client);
      return { status: 'evidence_time_outside_scope' };
    }
    const count = await client.query(
      'SELECT COUNT(*)::int AS count FROM aegis_evidence WHERE workspace_id = $1 AND investigation_id = $2',
      [workspaceId, investigationId],
    );
    if (count.rows[0].count >= MAX_EVIDENCE_ITEMS) {
      await rollback(client);
      return { status: 'evidence_limit_reached' };
    }
    const res = await client.query(
      `INSERT INTO aegis_evidence
         (workspace_id, investigation_id, filename, kind, source, collected_at,
          sha256, size_bytes, content, uploaded_by_user_id, correlation_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING ${EVIDENCE_COLUMNS}`,
      [
        workspaceId,
        investigationId,
        evidence.filename,
        evidence.kind,
        evidence.source,
        evidence.collectedAt,
        evidence.sha256,
        evidence.sizeBytes,
        evidence.content,
        actorId,
        evidence.correlationId,
      ],
    );
    await client.query('COMMIT');
    return { status: 'ok', evidence: res.rows[0] };
  } catch (err) {
    await rollback(client);
    if (err && err.code === '23505' && err.constraint === 'aegis_evidence_investigation_sha256') {
      return { status: 'evidence_duplicate' };
    }
    throw err;
  } finally {
    client.release();
  }
}
