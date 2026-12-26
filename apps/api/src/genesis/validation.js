// GENESIS project input validation, shared error type and status list (GEN-01).

export class ProjectError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const PROJECT_STATUSES = ['DRAFT', 'CONFIGURED', 'ACTIVE', 'ARCHIVED'];

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

export function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function requiredText(value, max, code) {
  if (typeof value !== 'string') throw new ProjectError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new ProjectError(code, 400);
  return text;
}

export function cleanName(value) {
  const name = requiredText(value, 120, 'invalid_name');
  if (CONTROL_RE.test(name)) throw new ProjectError('invalid_name', 400);
  return name;
}

export function cleanIdempotencyKey(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !KEY_RE.test(value)) {
    throw new ProjectError('invalid_idempotency_key', 400);
  }
  return value;
}

// Validates a short text list (stack or constraints): fixed limits, no control characters,
// trimmed and case-insensitive dedupe that keeps the first spelling.
export function cleanList(value, code, { min = 0, max = 20, itemMax = 80 } = {}) {
  if (value === undefined || value === null) {
    if (min === 0) return [];
    throw new ProjectError(code, 400);
  }
  if (!Array.isArray(value) || value.length > max) throw new ProjectError(code, 400);
  const items = [];
  const seen = new Set();
  for (const raw of value) {
    if (typeof raw !== 'string') throw new ProjectError(code, 400);
    const text = raw.trim();
    if (text.length < 1 || text.length > itemMax || CONTROL_RE.test(text)) {
      throw new ProjectError(code, 400);
    }
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(text);
    }
  }
  if (items.length < min) throw new ProjectError(code, 400);
  return items;
}
