// AEGIS workflow gate: investigation-linked AEGIS workflows need an ACTIVE investigation,
// a defined scope, a current authorization and at least one evidence item (AEG-02).
// AEG-10 adds a bounded, metadata-only investigation context loader for framework-free tasks.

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

function iso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

// Bounded investigation metadata only: never evidence content, filenames or hashes.
export async function loadAegisInvestigationMetadata({ db, workspaceId, investigationId }) {
  const res = await db.query(
    `SELECT name, objective, incident_type, scope_assets, scope_time_from, scope_time_to, scope_exclusions
     FROM aegis_investigations WHERE workspace_id = $1 AND id = $2`,
    [workspaceId, investigationId],
  );
  const row = res.rows[0];
  if (!row) return null;
  return {
    name: typeof row.name === 'string' ? row.name : '',
    objective: typeof row.objective === 'string' ? row.objective : '',
    incidentType: typeof row.incident_type === 'string' ? row.incident_type : null,
    assets: Array.isArray(row.scope_assets) ? row.scope_assets.filter((a) => typeof a === 'string') : [],
    exclusions: Array.isArray(row.scope_exclusions) ? row.scope_exclusions.filter((a) => typeof a === 'string') : [],
    timeFrom: iso(row.scope_time_from),
    timeTo: iso(row.scope_time_to),
  };
}
