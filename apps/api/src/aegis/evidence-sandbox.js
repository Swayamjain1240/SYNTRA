// Bounded deterministic evidence sandbox baseline (AEG-11).
// This is an in-process analysis boundary, not an OS or container sandbox.
// It has no filesystem, network, shell, process, environment or model access.
// It parses a private copy of an untrusted evidence buffer with hard limits and
// returns bounded JSON output. Originals are never changed.

import { createHash } from 'node:crypto';

export class SandboxError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
    this.sandbox = true;
  }
}

export const SANDBOX_LIMITS = Object.freeze({
  maxInputBytes: 12288,
  maxLines: 500,
  maxEvents: 30,
  maxExcerpts: 5,
  maxKeys: 30,
  maxIndicators: 20,
  maxTextChars: 140,
  maxOutputBytes: 12288,
  timeoutMs: 250,
});

const LEVEL_RE = /\b(DEBUG|INFO|NOTICE|WARN|WARNING|ERROR|CRITICAL|FATAL)\b/i;
const TIMESTAMP_RE = /^\[?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/;
const CONTROL_RE = /[\u0000-\u0008\u000b-\u001f\u007f]/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const URL_RE = /https?:\/\/[^\s"'<>]+/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,120}\.[A-Za-z]{2,16}\b/g;

function cleanText(value, max) {
  const cleaned = String(value).replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 3)}...` : cleaned;
}

function normalizeLevel(raw) {
  const level = raw.toLowerCase();
  if (level === 'warning') return 'warn';
  if (level === 'notice') return 'info';
  if (level === 'fatal') return 'critical';
  return level;
}

function checkDeadline(deadline) {
  if (Date.now() > deadline) throw new SandboxError('analysis_timeout');
}

function decodeEvidence(content) {
  if (!Buffer.isBuffer(content)) throw new SandboxError('unsupported_evidence_format');
  if (content.length < 1 || content.length > SANDBOX_LIMITS.maxInputBytes) {
    throw new SandboxError('unsupported_evidence_format');
  }
  if (content.includes(0)) throw new SandboxError('unsupported_evidence_format');
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(content);
  } catch {
    throw new SandboxError('unsupported_evidence_format');
  }
  return text.replace(/^\uFEFF/, '');
}

function extractIndicators(lines, deadline) {
  const seen = new Set();
  const indicators = [];
  function add(type, value) {
    if (indicators.length >= SANDBOX_LIMITS.maxIndicators) return;
    const clean = cleanText(value, 180);
    const key = `${type}:${clean}`;
    if (!clean || seen.has(key)) return;
    seen.add(key);
    indicators.push({ type, value: clean });
  }
  for (const line of lines) {
    checkDeadline(deadline);
    for (const match of line.match(IPV4_RE) ?? []) {
      const parts = match.split('.').map(Number);
      if (parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) add('ipv4', match);
    }
    for (const match of line.match(URL_RE) ?? []) add('url', match);
    for (const match of line.match(EMAIL_RE) ?? []) add('email', match);
    if (indicators.length >= SANDBOX_LIMITS.maxIndicators) break;
  }
  return indicators;
}

function parseJson(text, deadline) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  checkDeadline(deadline);
  if (Array.isArray(parsed)) {
    return {
      format: 'json',
      details: {
        topLevel: 'array',
        itemCount: parsed.length,
        keys: [],
      },
    };
  }
  if (parsed && typeof parsed === 'object') {
    let keys = Object.keys(parsed);
    if (keys.length > SANDBOX_LIMITS.maxKeys) keys = keys.slice(0, SANDBOX_LIMITS.maxKeys);
    return {
      format: 'json',
      details: {
        topLevel: 'object',
        itemCount: Object.keys(parsed).length,
        keys,
      },
    };
  }
  return {
    format: 'json',
    details: { topLevel: 'scalar', itemCount: 0, keys: [] },
  };
}

function parseLogLines(lines, deadline) {
  const levels = { debug: 0, info: 0, warn: 0, error: 0, critical: 0, other: 0 };
  const events = [];
  let truncated = false;
  for (let i = 0; i < lines.length; i += 1) {
    checkDeadline(deadline);
    const raw = lines[i];
    if (!raw.trim()) continue;
    const levelMatch = raw.match(LEVEL_RE);
    const level = levelMatch ? normalizeLevel(levelMatch[1]) : 'other';
    levels[level] += 1;
    if (events.length >= SANDBOX_LIMITS.maxEvents) {
      truncated = true;
      continue;
    }
    const timestampMatch = raw.match(TIMESTAMP_RE);
    events.push({
      lineNumber: i + 1,
      timestamp: timestampMatch ? timestampMatch[1] : null,
      level,
      message: cleanText(raw, SANDBOX_LIMITS.maxTextChars),
    });
  }
  return {
    format: 'log',
    truncated,
    details: { levels, events },
  };
}

function parseTextLines(lines, nonEmpty) {
  const excerpts = [];
  for (let i = 0; i < lines.length && excerpts.length < SANDBOX_LIMITS.maxExcerpts; i += 1) {
    const line = lines[i].trim();
    if (line) excerpts.push({ lineNumber: i + 1, text: cleanText(line, SANDBOX_LIMITS.maxTextChars) });
  }
  return {
    format: 'text',
    truncated: nonEmpty > excerpts.length,
    details: { excerpts },
  };
}

function boundResult(result) {
  const out = { ...result, details: { ...result.details }, indicators: [...result.indicators] };
  while (Buffer.byteLength(JSON.stringify(out), 'utf8') > SANDBOX_LIMITS.maxOutputBytes) {
    let changed = false;
    for (const key of ['events', 'excerpts']) {
      const list = out.details[key];
      if (Array.isArray(list) && list.length > 0) {
        out.details[key] = list.slice(0, Math.floor(list.length / 2));
        out.truncated = true;
        changed = true;
        break;
      }
    }
    if (changed) continue;
    if (out.indicators.length > 0) {
      out.indicators = out.indicators.slice(0, Math.floor(out.indicators.length / 2));
      out.truncated = true;
      continue;
    }
    out.details = { topLevel: out.details.topLevel ?? null };
    break;
  }
  return out;
}

// Parse one evidence copy inside the bounded analysis boundary.
export function runEvidenceSandbox(content, { kind = 'other', now = () => Date.now() } = {}) {
  const deadline = now() + SANDBOX_LIMITS.timeoutMs;
  const start = now();
  const copy = Buffer.isBuffer(content) ? Buffer.from(content) : null;
  const text = decodeEvidence(copy);
  checkDeadline(deadline);
  const normalized = text.replace(/\r\n?/g, '\n');
  const allLines = normalized.split('\n');
  const lineCount = allLines.length;
  const lines = allLines.slice(0, SANDBOX_LIMITS.maxLines);
  const truncatedLines = lineCount > lines.length;
  const nonEmpty = lines.filter((line) => line.trim().length > 0).length;

  const looksJson = /^[\s]*[[{]/.test(normalized);
  let parsed = looksJson ? parseJson(normalized, deadline) : null;
  if (!parsed) {
    checkDeadline(deadline);
    const looksLog = kind === 'log'
      || kind === 'telemetry'
      || lines.some((line) => LEVEL_RE.test(line) && TIMESTAMP_RE.test(line));
    parsed = looksLog ? parseLogLines(lines, deadline) : parseTextLines(lines, nonEmpty);
  }

  let truncated = truncatedLines || Boolean(parsed.truncated);
  if (truncatedLines) {
    if (Array.isArray(parsed.details.events)) parsed.details.events = parsed.details.events.slice(0, 0);
    if (Array.isArray(parsed.details.excerpts)) parsed.details.excerpts = parsed.details.excerpts.slice(0, 0);
  }
  const indicators = extractIndicators(lines, deadline);
  if (indicators.length >= SANDBOX_LIMITS.maxIndicators) truncated = true;

  const result = boundResult({
    contractVersion: '1.0',
    type: 'evidence-analysis',
    format: parsed.format,
    mode: 'deterministic-sandbox',
    summary: `Deterministic ${parsed.format} parse of ${copy.length} bytes and ${lineCount} lines. No content was executed.`,
    stats: {
      byteSize: copy.length,
      lineCount,
      processedLineCount: lines.length,
      nonEmptyLineCount: nonEmpty,
    },
    indicators,
    details: parsed.details,
    truncated,
    limitations: [
      'This is a bounded in-process parse, not an OS or container sandbox and not malware execution.',
      'Parsed fields, indicators and excerpts are unverified and need human review.',
      'No network, shell, filesystem or model call was made. Original evidence is unchanged.',
    ],
  });
  if (result.truncated !== truncated && result.truncated) truncated = true;
  result.truncated = Boolean(result.truncated || truncated);
  const resultSha256 = createHash('sha256').update(JSON.stringify(result)).digest('hex');
  checkDeadline(deadline);
  return {
    result,
    resultSha256,
    format: result.format,
    lineCount,
    truncated: result.truncated,
    durationMs: Math.max(0, now() - start),
  };
}
