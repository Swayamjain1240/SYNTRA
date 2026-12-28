// AEGIS analysis readiness checks shared by investigation detail and workflow gates (AEG-02).

export function evaluateAegisReadiness({ investigation = null, evidenceCount = 0 } = {}) {
  const checks = {
    investigationActive: false,
    scopeDefined: false,
    authorized: false,
    evidencePresent: false,
  };
  const blockers = [];
  if (!investigation) {
    blockers.push('investigation_not_found');
  } else if (investigation.status !== 'ACTIVE') {
    blockers.push('investigation_not_active');
  } else {
    checks.investigationActive = true;
  }
  if (investigation && investigation.scope_defined_at) checks.scopeDefined = true;
  else blockers.push('scope_not_defined');
  if (investigation && investigation.authorized_at) checks.authorized = true;
  else blockers.push('authorization_required');
  if (Number.isInteger(evidenceCount) && evidenceCount > 0) checks.evidencePresent = true;
  else blockers.push('evidence_required');
  return { ready: blockers.length === 0, checks, blockers };
}
