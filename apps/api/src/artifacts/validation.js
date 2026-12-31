// Input validation for the workspace artifact service (CORE-12).

export class ArtifactError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export const ARTIFACT_KINDS = ['code', 'report', 'document', 'evidence_ref', 'other'];
export const MAX_ARTIFACT_BYTES = 12288;

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const SHA256_RE = /^[0-9a-fA-F]{64}$/;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
const MEDIA_TYPE_RE = /^[a-z0-9][a-z0-9.+-]{0,99}\/[a-z0-9][a-z0-9.+-]{0,99}$/;

export function cleanDivision(value) {
  if (value !== 'genesis' && value !== 'aegis') {
    throw new ArtifactError('invalid_division', 400);
  }
  return value;
}

export function cleanKind(value) {
  if (typeof value !== 'string' || !ARTIFACT_KINDS.includes(value)) {
    throw new ArtifactError('invalid_kind', 400);
  }
  return value;
}

export function cleanText(value, max, code) {
  if (typeof value !== 'string') throw new ArtifactError(code, 400);
  const text = value.trim();
  if (text.length < 1 || text.length > max || CONTROL_RE.test(text)) {
    throw new ArtifactError(code, 400);
  }
  return text;
}

export function cleanDescription(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new ArtifactError('invalid_description', 400);
  const text = value.trim();
  if (text.length > 1000 || CONTROL_RE.test(text)) {
    throw new ArtifactError('invalid_description', 400);
  }
  return text;
}

export function cleanFilename(value) {
  const name = cleanText(value, 200, 'invalid_filename');
  if (name.includes('/') || name.includes('\\') || name.includes('..') || name.startsWith('.')) {
    throw new ArtifactError('invalid_filename', 400);
  }
  return name;
}

export function cleanMediaType(value) {
  if (value === undefined || value === null || value === '') return 'text/plain';
  if (typeof value !== 'string') throw new ArtifactError('invalid_media_type', 400);
  const text = value.trim().toLowerCase();
  if (!MEDIA_TYPE_RE.test(text)) throw new ArtifactError('invalid_media_type', 400);
  return text;
}

export function decodeContent(value) {
  if (typeof value !== 'string') throw new ArtifactError('invalid_content', 400);
  const text = value.trim();
  if (text.length < 1) throw new ArtifactError('invalid_content', 400);
  // Base64 of the maximum size is 16384 characters.
  if (text.length > Math.ceil(MAX_ARTIFACT_BYTES / 3) * 4) {
    throw new ArtifactError('content_too_large', 413);
  }
  if (text.length % 4 !== 0 || !BASE64_RE.test(text)) {
    throw new ArtifactError('invalid_content', 400);
  }
  const buffer = Buffer.from(text, 'base64');
  if (buffer.length < 1) throw new ArtifactError('invalid_content', 400);
  if (buffer.length > MAX_ARTIFACT_BYTES) throw new ArtifactError('content_too_large', 413);
  if (buffer.toString('base64') !== text) throw new ArtifactError('invalid_content', 400);
  return buffer;
}

export function cleanExpectedSha256(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !SHA256_RE.test(value.trim())) {
    throw new ArtifactError('invalid_sha256', 400);
  }
  return value.trim().toLowerCase();
}

export function optionalUuid(value, code) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw new ArtifactError(code, 400);
  return value;
}

export function cleanCorrelationId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new ArtifactError('invalid_correlation_id', 400);
  const text = value.trim();
  if (text.length < 1 || text.length > 120 || CONTROL_RE.test(text)) {
    throw new ArtifactError('invalid_correlation_id', 400);
  }
  return text;
}
