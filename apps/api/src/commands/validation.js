// Command Center input validation, shared error type and status list (CORE-10).

export class CommandError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const COMMAND_STATUSES = [
  'DRAFT',
  'AWAITING_APPROVAL',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'CANCELLED',
];

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY_RE = /^[A-Za-z0-9._:-]{1,120}$/;
const HANDOFF_KEYS = ['target', 'scope', 'artifactRefs', 'investigationId'];

export function plainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

export function requiredText(value, max, code) {
  if (typeof value !== 'string') throw new CommandError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max) throw new CommandError(code, 400);
  return text;
}

export function cleanIdempotencyKey(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !KEY_RE.test(value)) {
    throw new CommandError('invalid_idempotency_key', 400);
  }
  return value;
}

export function cleanHandoff(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CommandError('invalid_handoff', 400);
  }
  for (const key of Object.keys(raw)) {
    if (!HANDOFF_KEYS.includes(key)) throw new CommandError('invalid_handoff', 400);
  }
  const target = requiredText(raw.target, 300, 'invalid_handoff');
  const scope = requiredText(raw.scope, 1000, 'invalid_handoff');
  let artifactRefs = [];
  if (raw.artifactRefs !== undefined && raw.artifactRefs !== null) {
    if (!Array.isArray(raw.artifactRefs) || raw.artifactRefs.length > 20) {
      throw new CommandError('invalid_handoff', 400);
    }
    artifactRefs = raw.artifactRefs.map((ref) => {
      if (typeof ref !== 'string') throw new CommandError('invalid_handoff', 400);
      const text = ref.trim();
      if (text.length < 1 || text.length > 200 || /[\u0000-\u001f]/.test(text)) {
        throw new CommandError('invalid_handoff', 400);
      }
      return text;
    });
  }
  let investigationId = null;
  if (raw.investigationId !== undefined && raw.investigationId !== null && raw.investigationId !== '') {
    if (typeof raw.investigationId !== 'string' || !UUID_RE.test(raw.investigationId)) {
      throw new CommandError('invalid_handoff', 400);
    }
    investigationId = raw.investigationId;
  }
  return { target, scope, artifactRefs, investigationId };
}
