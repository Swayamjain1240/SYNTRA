// Tool handler allowlist for the tool execution broker (CORE-11, P2-02).
// Core handlers are pure functions with no network, shell, filesystem,
// environment or provider access. GENESIS project handlers send one bounded
// operation to the isolated project sandbox and never touch host files.

import { createProjectSandbox, ProjectSandboxError } from '../sandbox/project-sandbox.js';

export class HandlerError extends Error {
  constructor(code = 'invalid_input') {
    super(code);
    this.code = code;
  }
}

export class PolicyError extends Error {
  constructor(code, status = 403) {
    super(code);
    this.code = code;
    this.status = status;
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

// Project tool handler rules enforced at registration and execution.
// Mutating and command tools always need an explicit approved workflow approval.
export const PROJECT_HANDLER_POLICIES = Object.freeze({
  'genesis.project.file.list': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
  'genesis.project.file.read': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
  'genesis.project.file.write': Object.freeze({ division: 'genesis', requiresApproval: true, projectScoped: true }),
  'genesis.project.terminal.exec': Object.freeze({ division: 'genesis', requiresApproval: true, projectScoped: true }),
  'genesis.project.git.status': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
  'genesis.project.git.diff': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
  'genesis.project.git.commit': Object.freeze({ division: 'genesis', requiresApproval: true, projectScoped: true }),
  'genesis.project.check.test': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
  'genesis.project.check.static': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
  'genesis.project.check.dependencies': Object.freeze({ division: 'genesis', requiresApproval: false, projectScoped: true }),
});

const PROJECT_SHAPES = Object.freeze({
  'file.list': { allowed: ['path'], required: [] },
  'file.read': { allowed: ['path'], required: ['path'] },
  'file.write': { allowed: ['path', 'content'], required: ['path', 'content'] },
  'terminal.exec': { allowed: ['command'], required: ['command'] },
  'git.status': { allowed: [], required: [] },
  'git.diff': { allowed: [], required: [] },
  'git.commit': { allowed: ['message'], required: ['message'] },
  'check.test': { allowed: [], required: [] },
  'check.static': { allowed: [], required: [] },
  'check.dependencies': { allowed: [], required: [] },
});

const ERROR_CODES = new Set([
  'invalid_input',
  'invalid_path',
  'command_not_allowlisted',
  'file_too_large',
  'not_found',
  'not_a_file',
  'not_a_directory',
  'check_unavailable',
  'git_failed',
]);

function projectHandler(action, sandbox) {
  const shape = PROJECT_SHAPES[action];
  return async function handleProjectOperation(input, context = {}) {
    assertShape(input, shape.allowed, shape.required);
    if (
      typeof context.workspaceId !== 'string' ||
      typeof context.projectId !== 'string' ||
      context.workspaceId.length < 1 ||
      context.projectId.length < 1
    ) {
      throw new HandlerError('invalid_project');
    }
    const payload = { action, ...input };
    let result;
    try {
      result = await sandbox(payload, {
        workspaceId: context.workspaceId,
        projectId: context.projectId,
        timeoutMs: context.timeoutMs,
      });
    } catch (err) {
      if (!(err instanceof ProjectSandboxError)) throw new HandlerError('tool_failed');
      if (err.code === 'sandbox_timeout') throw new HandlerError('tool_timeout');
      if (err.code === 'sandbox_unavailable') throw new HandlerError('sandbox_unavailable');
      if (err.code === 'path_outside_project') throw new PolicyError(err.code, 403);
      if (err.code === 'command_not_allowlisted') throw new PolicyError(err.code, 403);
      if (ERROR_CODES.has(err.code)) throw new HandlerError(err.code);
      throw new HandlerError('tool_failed');
    }
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new HandlerError('tool_failed');
    }
    return result;
  };
}

export function createToolHandlers({ projectSandbox = createProjectSandbox() } = {}) {
  const handlers = {
    'core.echo': echoHandler,
    'core.text.keywords': textKeywordsHandler,
    'core.text.summary': textSummaryHandler,
  };
  for (const name of Object.keys(PROJECT_HANDLER_POLICIES)) {
    const action = name.replace(/^genesis\.project\./, '');
    handlers[name] = projectHandler(action, projectSandbox);
  }
  return Object.freeze(handlers);
}

// Default handler allowlist. Unknown keys are rejected at registration.
export const TOOL_HANDLERS = createToolHandlers();

export const TOOL_HANDLER_NAMES = Object.freeze(Object.keys(TOOL_HANDLERS));
