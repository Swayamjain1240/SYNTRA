// AEGIS workflow gate: investigation-linked AEGIS workflows need an ACTIVE investigation,
// a defined scope, a current authorization and at least one evidence item (AEG-02).

import { evaluateAegisReadiness } from '../aegis/readiness.js';

export function evaluateAegisGate({ investigation = null, evidenceCount = 0 } = {}) {
  const readiness = evaluateAegisReadiness({ investigation, evidenceCount });
  return readiness.blockers[0] ?? null;
}

export async function loadAegisGate({ db, workspaceId, investigationId }) {
  const invRes = await db.query(
    `SELECT id, status, scope_defined_at, authorized_at
     FROM aegis_investigations WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, investigationId],
  );
  const investigation = invRes.rows[0] ?? null;
  if (!investigation) return { investigation: null, evidenceCount: 0 };
  const evRes = await db.query(
    'SELECT COUNT(*)::int AS count FROM aegis_evidence WHERE workspace_id = $1 AND investigation_id = $2',
    [workspaceId, investigationId],
  );
  return { investigation, evidenceCount: evRes.rows[0].count };
}
