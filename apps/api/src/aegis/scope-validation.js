// AEGIS authorization, scope and evidence input validation (AEG-02).

import { InvestigationError } from './validation.js';

export const EVIDENCE_KINDS = ['log', 'telemetry', 'file', 'context', 'other'];
export const MAX_EVIDENCE_BYTES = 12288;
export const MAX_EVIDENCE_ITEMS = 100;

const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
const SHA256_RE = /^[0-9a-fA-F]{64}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function cleanText(value, max, code) {
  if (typeof value !== 'string') throw new InvestigationError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max || CONTROL_RE.test(text)) {
    throw new InvestigationError(code, 400);
  }
  return text;
}

export function cleanOptionalText(value, max, code) {
  if (value === undefined || value === null || value === '') return null;
  return cleanText(value, max, code);
}

// Bounded string list: trimmed, no control characters, deduplicated case-insensitively.
export function cleanStringList(value, code, { min = 0, max = 20, itemMax = 300 } = {}) {
  if (value === undefined || value === null) {
    if (min === 0) return [];
    throw new InvestigationError(code, 400);
  }
  if (!Array.isArray(value) || value.length > max) throw new InvestigationError(code, 400);
  const items = [];
  const seen = new Set();
  for (const raw of value) {
    if (typeof raw !== 'string') throw new InvestigationError(code, 400);
    const text = raw.trim();
    if (text.length < 1 || text.length > itemMax || CONTROL_RE.test(text)) {
      throw new InvestigationError(code, 400);
    }
    const key = text.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(text);
    }
  }
  if (items.length < min) throw new InvestigationError(code, 400);
  return items;
}

export function cleanIsoTimestamp(value, code) {
  if (typeof value !== 'string') throw new InvestigationError(code, 400);
  const text = value.trim();
  if (!ISO_RE.test(text)) throw new InvestigationError(code, 400);
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) throw new InvestigationError(code, 400);
  return date.toISOString();
}

export function cleanTimeRange(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new InvestigationError('invalid_time_range', 400);
  }
  for (const key of Object.keys(value)) {
    if (!['from', 'to'].includes(key)) throw new InvestigationError('invalid_time_range', 400);
  }
  const from = cleanIsoTimestamp(value.from, 'invalid_time_range');
  const to = cleanIsoTimestamp(value.to, 'invalid_time_range');
  if (new Date(from).getTime() >= new Date(to).getTime()) {
    throw new InvestigationError('invalid_time_range', 400);
  }
  return { from, to };
}

export function cleanFilename(value) {
  const name = cleanText(value, 200, 'invalid_filename');
  if (name.includes('/') || name.includes('\\') || name.includes('..')) {
    throw new InvestigationError('invalid_filename', 400);
  }
  if (name === '.' || name.startsWith('.')) throw new InvestigationError('invalid_filename', 400);
  return name;
}

export function cleanEvidenceKind(value) {
  if (typeof value !== 'string' || !EVIDENCE_KINDS.includes(value)) {
    throw new InvestigationError('invalid_evidence_kind', 400);
  }
  return value;
}

export function decodeEvidenceContent(value) {
  if (typeof value !== 'string') throw new InvestigationError('invalid_evidence_content', 400);
  const text = value.trim();
  if (text.length < 1 || text.length > 16384 || text.length % 4 !== 0 || !BASE64_RE.test(text)) {
    throw new InvestigationError('invalid_evidence_content', 400);
  }
  const buffer = Buffer.from(text, 'base64');
  if (buffer.length < 1 || buffer.length > MAX_EVIDENCE_BYTES) {
    throw new InvestigationError('invalid_evidence_content', 400);
  }
  if (buffer.toString('base64') !== text) throw new InvestigationError('invalid_evidence_content', 400);
  return buffer;
}

export function cleanExpectedSha256(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !SHA256_RE.test(value.trim())) {
    throw new InvestigationError('invalid_sha256', 400);
  }
  return value.trim().toLowerCase();
}

export function cleanAuthorizationConfirmation(value) {
  if (value !== true) throw new InvestigationError('invalid_authorization_confirmation', 400);
  return true;
}
