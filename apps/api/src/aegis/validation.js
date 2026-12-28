// AEGIS investigation input validation, shared error type and status types (AEG-01).

export class InvestigationError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const INVESTIGATION_STATUSES = ['DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED'];
export const INCIDENT_TYPES = [
  'incident',
  'forensic',
  'threat_intel',
  'vulnerability',
  'identity',
  'malware',
  'compliance',
  'other',
];

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

export function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function requiredText(value, max, code) {
  if (typeof value !== 'string') throw new InvestigationError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new InvestigationError(code, 400);
  return text;
}

export function cleanName(value) {
  const name = requiredText(value, 120, 'invalid_name');
  if (CONTROL_RE.test(name)) throw new InvestigationError('invalid_name', 400);
  return name;
}

export function cleanIdempotencyKey(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !KEY_RE.test(value)) {
    throw new InvestigationError('invalid_idempotency_key', 400);
  }
  return value;
}

export function cleanIncidentType(value) {
  if (typeof value !== 'string' || !INCIDENT_TYPES.includes(value)) {
    throw new InvestigationError('invalid_incident_type', 400);
  }
  return value;
}
