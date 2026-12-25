// Deterministic Command Center objective classifier and AEGIS handoff boundary (CORE-10).
// Classification is keyword based and stores matched signal words only, never the objective text.

export const DIVISION_ORDER = ['genesis', 'aegis'];

const GENESIS_SIGNALS = [
  'api', 'app', 'application', 'backend', 'build', 'code', 'database', 'deploy',
  'documentation', 'endpoint', 'feature', 'fix', 'frontend', 'implement', 'migration',
  'refactor', 'service', 'software', 'test', 'tests', 'website',
];

const AEGIS_SIGNALS = [
  'cyber', 'evidence', 'forensic', 'forensics', 'incident', 'log analysis', 'logs',
  'malware', 'phishing', 'security', 'siem', 'threat', 'vulnerability',
];

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchedSignals(text, signals) {
  return signals.filter((signal) => {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRegExp(signal)}([^a-z0-9]|$)`);
    return re.test(text);
  });
}

function clip(value, max) {
  return value.length > max ? value.slice(0, max) : value;
}

export function classifyObjective(objective) {
  const text = String(objective ?? '').toLowerCase();
  const genesis = matchedSignals(text, GENESIS_SIGNALS);
  const aegis = matchedSignals(text, AEGIS_SIGNALS);
  const divisions = [];
  if (genesis.length > 0) divisions.push('genesis');
  if (aegis.length > 0) divisions.push('aegis');
  if (divisions.length === 0) divisions.push('genesis');
  return {
    divisions,
    source: 'classifier',
    signals: [...genesis, ...aegis],
  };
}

export function normalizeDivisions(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return null;
  const set = new Set(value);
  if (set.size !== value.length) return null;
  for (const division of set) {
    if (!DIVISION_ORDER.includes(division)) return null;
  }
  return DIVISION_ORDER.filter((division) => set.has(division));
}

// AEGIS receives only the approved target, scope and artifact references, never the GENESIS objective.
export function buildAegisObjective(handoff) {
  const refs = Array.isArray(handoff?.artifactRefs) && handoff.artifactRefs.length > 0
    ? handoff.artifactRefs.join(', ')
    : 'none';
  return clip(
    `Authorized target: ${handoff?.target ?? ''}. Scope: ${handoff?.scope ?? ''}. Approved artifacts: ${refs}.`,
    4000,
  );
}
