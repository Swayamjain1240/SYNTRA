// Deterministic local-only tool handlers for the tool execution broker (CORE-11).
// This file is the handler allowlist. Every handler is pure: no network, shell,
// filesystem, environment or provider access. Inputs and outputs are bounded.

export class HandlerError extends Error {
  constructor(code = 'invalid_input') {
    super(code);
    this.code = code;
  }
}

const STOP_WORDS = new Set([
  'and', 'are', 'but', 'for', 'from', 'has', 'have', 'into', 'its', 'not', 'that', 'the',
  'their', 'then', 'there', 'these', 'they', 'this', 'was', 'were', 'will', 'with', 'you',
  'your', 'about', 'after', 'before', 'between', 'could', 'should', 'would', 'than', 'them',
  'when', 'where', 'which', 'while', 'also', 'been', 'being', 'does', 'each', 'more', 'most',
  'only', 'other', 'over', 'such', 'very', 'can', 'all', 'any', 'how', 'who', 'why', 'our',
]);

function assertShape(input, allowed, required) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new HandlerError('invalid_input');
  }
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw new HandlerError('invalid_input');
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) throw new HandlerError('invalid_input');
  }
}

function boundedText(value, max) {
  if (typeof value !== 'string' || value.length < 1 || value.length > max) {
    throw new HandlerError('invalid_input');
  }
  return value;
}

function boundedInteger(value, min, max, fallback) {
  if (value === undefined || value === null) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new HandlerError('invalid_input');
  }
  return value;
}

function echoHandler(input) {
  assertShape(input, ['text'], ['text']);
  return { text: boundedText(input.text, 4000) };
}

function textKeywordsHandler(input) {
  assertShape(input, ['text', 'limit'], ['text']);
  const text = boundedText(input.text, 8000);
  const limit = boundedInteger(input.limit, 1, 20, 8);
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const counts = new Map();
  for (const word of words) {
    if (word.length < 3 || STOP_WORDS.has(word)) continue;
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const keywords = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([term]) => term);
  return { keywords, wordCount: words.length };
}

function textSummaryHandler(input) {
  assertShape(input, ['text', 'maxSentences'], ['text']);
  const text = boundedText(input.text, 8000);
  const maxSentences = boundedInteger(input.maxSentences, 1, 5, 3);
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
  const summary = sentences.slice(0, maxSentences).join(' ').slice(0, 600);
  return { summary, sentenceCount: sentences.length };
}

// Allowlist of handler keys a tool definition may use. Unknown keys are rejected.
export const TOOL_HANDLERS = Object.freeze({
  'core.echo': echoHandler,
  'core.text.keywords': textKeywordsHandler,
  'core.text.summary': textSummaryHandler,
});

export const TOOL_HANDLER_NAMES = Object.freeze(Object.keys(TOOL_HANDLERS));
