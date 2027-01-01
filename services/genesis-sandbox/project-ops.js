// Deterministic project operations for the GENESIS project sandbox (P2-02).
// Runs only inside the short-lived sandbox container. All paths are relative to
// the mounted project workspace and cannot escape it. No network is used.

import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export class SandboxOpError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export const PROJECT_OP_LIMITS = Object.freeze({
  maxPathLength: 240,
  maxReadBytes: 8192,
  maxWriteBytes: 8192,
  maxListEntries: 200,
  maxCheckFiles: 50,
  maxOutputBytes: 8192,
  maxCommandLength: 200,
  maxCommandArgs: 20,
  maxMessageLength: 200,
  maxDependencyNames: 100,
  defaultTimeoutMs: 5000,
});

const ALLOWED_COMMANDS = Object.freeze(['node', 'npm', 'git']);
const SHELL_META = /[;&|`$<>()\\'"!\n\r]/;
const SAFE_ARG = /^[A-Za-z0-9._/@:=-]{1,80}$/;
const SAFE_PATH = /^[A-Za-z0-9._/@:-]{1,80}$/;
const SKIP_DIRS = new Set(['.git', 'node_modules']);

function assertPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new SandboxOpError('invalid_input');
  }
}

function assertShape(input, allowed, required = []) {
  assertPlainObject(input);
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw new SandboxOpError('invalid_input');
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(input, key)) throw new SandboxOpError('invalid_input');
  }
}

export function normalizeRelativePath(value, { allowEmpty = false } = {}) {
  if (typeof value !== 'string') throw new SandboxOpError('invalid_input');
  if (value === '') {
    if (allowEmpty) return '';
    throw new SandboxOpError('invalid_path');
  }
  if (
    value.length > PROJECT_OP_LIMITS.maxPathLength ||
    /[\u0000-\u001f\\]/.test(value) ||
    value.startsWith('/')
  ) {
    if (value.startsWith('/')) throw new SandboxOpError('path_outside_project');
    throw new SandboxOpError('invalid_path');
  }
  const parts = value.split('/');
  if (parts.includes('..')) throw new SandboxOpError('path_outside_project');
  if (parts.some((part) => part === '' || part === '.')) {
    throw new SandboxOpError('invalid_path');
  }
  return parts.join('/');
}

function ensureInsideRoot(root, relative, { allowMissing = false } = {}) {
  const absRoot = path.resolve(root);
  const abs = path.resolve(absRoot, relative);
  if (abs !== absRoot && !abs.startsWith(absRoot + path.sep)) {
    throw new SandboxOpError('path_outside_project');
  }
  if (relative === '') return abs;
  let current = absRoot;
  for (const part of relative.split('/')) {
    current = path.join(current, part);
    let entry;
    try {
      entry = lstatSync(current);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        if (allowMissing) break;
        throw new SandboxOpError('not_found');
      }
      throw new SandboxOpError('sandbox_failed');
    }
    if (entry.isSymbolicLink()) throw new SandboxOpError('path_outside_project');
  }
  return abs;
}

function assertRealPathInside(root, abs) {
  let realRoot;
  let real;
  try {
    realRoot = realpathSync(root);
    real = realpathSync(abs);
  } catch {
    throw new SandboxOpError('not_found');
  }
  if (real !== realRoot && !real.startsWith(realRoot + path.sep)) {
    throw new SandboxOpError('path_outside_project');
  }
}

function ensureParentDirectory(root, relative) {
  const parts = relative.split('/').slice(0, -1);
  let current = path.resolve(root);
  for (const part of parts) {
    current = path.join(current, part);
    let entry = null;
    try {
      entry = lstatSync(current);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') throw new SandboxOpError('sandbox_failed');
    }
    if (entry) {
      if (entry.isSymbolicLink()) throw new SandboxOpError('path_outside_project');
      if (!entry.isDirectory()) throw new SandboxOpError('not_a_directory');
      continue;
    }
    try {
      mkdirSync(current);
    } catch {
      throw new SandboxOpError('sandbox_failed');
    }
  }
}

function boundText(value, max) {
  const text = typeof value === 'string' ? value : '';
  if (text.length <= max) return { text, truncated: false };
  return { text: text.slice(0, max), truncated: true };
}

function runProcess(argv, { cwd, timeoutMs, maxBuffer = 32768 } = {}) {
  const started = Date.now();
  const result = spawnSync(argv[0], argv.slice(1), {
    cwd,
    timeout: timeoutMs,
    maxBuffer,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
    env: {
      PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
      HOME: '/tmp',
      LANG: 'C',
      LC_ALL: 'C',
      GIT_CONFIG_NOSYSTEM: '1',
    },
  });
  const stdout = boundText(typeof result.stdout === 'string' ? result.stdout : '', PROJECT_OP_LIMITS.maxOutputBytes);
  const stderr = boundText(typeof result.stderr === 'string' ? result.stderr : '', PROJECT_OP_LIMITS.maxOutputBytes);
  const timedOut = Boolean(result.error && result.error.code === 'ETIMEDOUT');
  let exitCode;
  if (typeof result.status === 'number') exitCode = result.status;
  else exitCode = result.error ? 127 : 1;
  return {
    exitCode,
    stdout: stdout.text,
    stderr: stderr.text,
    truncated: stdout.truncated || stderr.truncated,
    timedOut,
    durationMs: Math.max(0, Date.now() - started),
  };
}

function listFiles(root, input) {
  assertShape(input, ['path']);
  const relative = normalizeRelativePath(input.path ?? '', { allowEmpty: true });
  const abs = ensureInsideRoot(root, relative);
  let entry;
  try {
    entry = statSync(abs);
  } catch {
    throw new SandboxOpError('not_found');
  }
  if (!entry.isDirectory()) throw new SandboxOpError('not_a_directory');
  assertRealPathInside(root, abs);
  let names;
  try {
    names = readdirSync(abs, { withFileTypes: true });
  } catch {
    throw new SandboxOpError('sandbox_failed');
  }
  const filtered = names
    .filter((item) => !SKIP_DIRS.has(item.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const entries = filtered.slice(0, PROJECT_OP_LIMITS.maxListEntries).map((item) => {
    const itemAbs = path.join(abs, item.name);
    let size = 0;
    try {
      const st = lstatSync(itemAbs);
      if (st.isFile()) size = st.size;
      return {
        name: item.name,
        type: st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'other',
        size,
      };
    } catch {
      return { name: item.name, type: 'other', size: 0 };
    }
  });
  return {
    path: relative,
    entries,
    count: filtered.length,
    truncated: filtered.length > entries.length,
  };
}

function readProjectFile(root, input) {
  assertShape(input, ['path'], ['path']);
  const relative = normalizeRelativePath(input.path);
  const abs = ensureInsideRoot(root, relative);
  let info;
  try {
    info = statSync(abs);
  } catch {
    throw new SandboxOpError('not_found');
  }
  if (!info.isFile()) throw new SandboxOpError('not_a_file');
  assertRealPathInside(root, abs);
  if (info.size > PROJECT_OP_LIMITS.maxReadBytes) throw new SandboxOpError('file_too_large');
  let content;
  try {
    content = readFileSync(abs, 'utf8');
  } catch {
    throw new SandboxOpError('sandbox_failed');
  }
  if (Buffer.byteLength(content, 'utf8') > PROJECT_OP_LIMITS.maxReadBytes) {
    throw new SandboxOpError('file_too_large');
  }
  return {
    path: relative,
    content,
    bytes: Buffer.byteLength(content, 'utf8'),
    truncated: false,
  };
}

function writeProjectFile(root, input) {
  assertShape(input, ['path', 'content'], ['path', 'content']);
  const relative = normalizeRelativePath(input.path);
  if (typeof input.content !== 'string') throw new SandboxOpError('invalid_input');
  const bytes = Buffer.byteLength(input.content, 'utf8');
  if (bytes > PROJECT_OP_LIMITS.maxWriteBytes) throw new SandboxOpError('file_too_large');
  ensureParentDirectory(root, relative);
  const abs = ensureInsideRoot(root, relative, { allowMissing: true });
  try {
    const existing = lstatSync(abs);
    if (existing.isSymbolicLink()) throw new SandboxOpError('path_outside_project');
    if (existing.isDirectory()) throw new SandboxOpError('not_a_file');
    assertRealPathInside(root, abs);
  } catch (err) {
    if (!(err && err.code === 'ENOENT')) {
      if (err instanceof SandboxOpError) throw err;
      throw new SandboxOpError('sandbox_failed');
    }
  }
  try {
    writeFileSync(abs, input.content, 'utf8');
  } catch {
    throw new SandboxOpError('sandbox_failed');
  }
  return { path: relative, bytes };
}

function parseTerminalCommand(command) {
  if (typeof command !== 'string') throw new SandboxOpError('invalid_input');
  const text = command.trim();
  if (text.length < 1 || text.length > PROJECT_OP_LIMITS.maxCommandLength) {
    throw new SandboxOpError('invalid_input');
  }
  if (SHELL_META.test(text)) throw new SandboxOpError('command_not_allowlisted');
  const tokens = text.split(/\s+/);
  if (tokens.length > PROJECT_OP_LIMITS.maxCommandArgs) {
    throw new SandboxOpError('command_not_allowlisted');
  }
  if (!ALLOWED_COMMANDS.includes(tokens[0])) {
    throw new SandboxOpError('command_not_allowlisted');
  }
  for (const token of tokens.slice(1)) {
    if (!SAFE_ARG.test(token)) throw new SandboxOpError('command_not_allowlisted');
  }
  return tokens;
}

function runTerminal(root, input, timeoutMs) {
  assertShape(input, ['command'], ['command']);
  const argv = parseTerminalCommand(input.command);
  const out = runProcess(argv, { cwd: root, timeoutMs });
  return {
    command: argv.join(' '),
    exitCode: out.exitCode,
    stdout: out.stdout,
    stderr: out.stderr,
    truncated: out.truncated,
    timedOut: out.timedOut,
    durationMs: out.durationMs,
  };
}

function ensureGitRepo(root, timeoutMs) {
  if (existsSync(path.join(root, '.git'))) return true;
  const init = runProcess(['git', 'init', '-q'], { cwd: root, timeoutMs });
  if (init.exitCode !== 0) throw new SandboxOpError('git_failed');
  runProcess(['git', 'config', 'user.email', 'syntra@local.invalid'], { cwd: root, timeoutMs });
  runProcess(['git', 'config', 'user.name', 'SYNTRA Sandbox'], { cwd: root, timeoutMs });
  return true;
}

function gitStatus(root, input, timeoutMs) {
  assertShape(input, []);
  ensureGitRepo(root, timeoutMs);
  const out = runProcess(['git', 'status', '--porcelain', '-uall'], { cwd: root, timeoutMs });
  if (out.exitCode !== 0) throw new SandboxOpError('git_failed');
  const lines = out.stdout.split('\n').filter((line) => line.length > 2);
  const changes = lines.slice(0, 100).map((line) => ({
    status: line.slice(0, 2).trim(),
    path: line.slice(3),
  }));
  return {
    initialised: true,
    clean: lines.length === 0,
    changes,
    count: lines.length,
    truncated: lines.length > changes.length,
  };
}

function gitDiff(root, input, timeoutMs) {
  assertShape(input, []);
  ensureGitRepo(root, timeoutMs);
  const unstaged = runProcess(['git', 'diff', '--no-color'], { cwd: root, timeoutMs });
  const staged = runProcess(['git', 'diff', '--no-color', '--cached'], { cwd: root, timeoutMs });
  if (unstaged.exitCode !== 0 || staged.exitCode !== 0) throw new SandboxOpError('git_failed');
  const combined = [staged.stdout, unstaged.stdout].filter(Boolean).join('\n');
  const bounded = boundText(combined, PROJECT_OP_LIMITS.maxOutputBytes);
  return {
    initialised: true,
    diff: bounded.text,
    bytes: Buffer.byteLength(combined, 'utf8'),
    truncated: bounded.truncated,
  };
}

function gitCommit(root, input, timeoutMs) {
  assertShape(input, ['message'], ['message']);
  if (typeof input.message !== 'string') throw new SandboxOpError('invalid_input');
  const message = input.message.trim();
  if (
    message.length < 1 ||
    message.length > PROJECT_OP_LIMITS.maxMessageLength ||
    /[\u0000-\u001f\u007f]/.test(message)
  ) {
    throw new SandboxOpError('invalid_input');
  }
  ensureGitRepo(root, timeoutMs);
  const before = runProcess(['git', 'status', '--porcelain'], { cwd: root, timeoutMs });
  if (before.exitCode !== 0) throw new SandboxOpError('git_failed');
  if (before.stdout.trim() === '') {
    return { committed: false, message, commit: null, reason: 'nothing_to_commit' };
  }
  const add = runProcess(['git', 'add', '-A'], { cwd: root, timeoutMs });
  if (add.exitCode !== 0) throw new SandboxOpError('git_failed');
  const commit = runProcess(['git', 'commit', '-q', '-m', message], { cwd: root, timeoutMs });
  if (commit.exitCode !== 0) throw new SandboxOpError('git_failed');
  const head = runProcess(['git', 'rev-parse', 'HEAD'], { cwd: root, timeoutMs });
  const hash = head.exitCode === 0 ? head.stdout.trim().slice(0, 40) : null;
  return { committed: true, message, commit: hash || null };
}

function readPackageJson(root) {
  const pkgPath = path.join(root, 'package.json');
  if (!existsSync(pkgPath)) throw new SandboxOpError('check_unavailable');
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(pkgPath, 'utf8'));
  } catch {
    throw new SandboxOpError('check_unavailable');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new SandboxOpError('check_unavailable');
  }
  return parsed;
}

function checkTest(root, input, timeoutMs) {
  assertShape(input, []);
  const pkg = readPackageJson(root);
  const script = pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts.test : null;
  if (typeof script !== 'string' || script.trim() === '') {
    throw new SandboxOpError('check_unavailable');
  }
  const out = runProcess(['npm', 'test', '--silent'], { cwd: root, timeoutMs: Math.min(timeoutMs, 5000) });
  const output = boundText(
    [out.stdout, out.stderr].filter(Boolean).join('\n'),
    PROJECT_OP_LIMITS.maxOutputBytes,
  );
  return {
    kind: 'test',
    passed: out.exitCode === 0 && !out.timedOut,
    exitCode: out.exitCode,
    timedOut: out.timedOut,
    output: output.text,
    truncated: output.truncated,
    durationMs: out.durationMs,
  };
}

function collectCheckFiles(root) {
  const found = [];
  function walk(absDir, relDir, depth) {
    if (found.length >= PROJECT_OP_LIMITS.maxCheckFiles || depth > 8) return;
    let entries;
    try {
      entries = readdirSync(absDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (found.length >= PROJECT_OP_LIMITS.maxCheckFiles) return;
      if (SKIP_DIRS.has(entry.name)) continue;
      if (entry.isSymbolicLink()) continue;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(path.join(absDir, entry.name), rel, depth + 1);
      } else if (entry.isFile() && /\.(?:js|mjs|cjs)$/.test(entry.name)) {
        if (SAFE_PATH.test(rel)) found.push(rel);
      }
    }
  }
  walk(root, '', 0);
  return found;
}

function checkStatic(root, input, timeoutMs) {
  assertShape(input, []);
  const files = collectCheckFiles(root);
  const failures = [];
  for (const file of files) {
    const out = runProcess(['node', '--check', path.join(root, file)], {
      cwd: root,
      timeoutMs: Math.min(timeoutMs, 2000),
    });
    if (out.exitCode !== 0) {
      failures.push({ path: file, exitCode: out.exitCode, timedOut: out.timedOut });
    }
  }
  return {
    kind: 'static',
    checked: files.length,
    passed: failures.length === 0,
    failures: failures.slice(0, 20),
    truncated: failures.length > 20,
  };
}

function checkDependencies(root, input) {
  assertShape(input, []);
  const pkg = readPackageJson(root);
  const names = new Set();
  for (const field of ['dependencies', 'devDependencies']) {
    const block = pkg[field];
    if (!block || typeof block !== 'object' || Array.isArray(block)) continue;
    for (const name of Object.keys(block)) {
      if (names.size >= PROJECT_OP_LIMITS.maxDependencyNames) break;
      if (/^[A-Za-z0-9@/_.:-]{1,120}$/.test(name)) names.add(name);
    }
  }
  const dependencies = [...names].sort();
  let lockfile = null;
  for (const candidate of ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']) {
    if (existsSync(path.join(root, candidate))) {
      lockfile = candidate;
      break;
    }
  }
  return {
    kind: 'dependencies',
    dependencyCount: dependencies.length,
    dependencies,
    lockfile,
    networkUsed: false,
  };
}

const ACTIONS = Object.freeze({
  'file.list': (root, input, timeoutMs) => listFiles(root, input, timeoutMs),
  'file.read': (root, input) => readProjectFile(root, input),
  'file.write': (root, input) => writeProjectFile(root, input),
  'terminal.exec': (root, input, timeoutMs) => runTerminal(root, input, timeoutMs),
  'git.status': (root, input, timeoutMs) => gitStatus(root, input, timeoutMs),
  'git.diff': (root, input, timeoutMs) => gitDiff(root, input, timeoutMs),
  'git.commit': (root, input, timeoutMs) => gitCommit(root, input, timeoutMs),
  'check.test': (root, input, timeoutMs) => checkTest(root, input, timeoutMs),
  'check.static': (root, input, timeoutMs) => checkStatic(root, input, timeoutMs),
  'check.dependencies': (root, input) => checkDependencies(root, input),
});

export function runProjectOperation(
  payload,
  { root = '/workspace', timeoutMs = PROJECT_OP_LIMITS.defaultTimeoutMs } = {},
) {
  assertPlainObject(payload);
  const action = payload.action;
  if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
    throw new SandboxOpError('invalid_input');
  }
  const input = { ...payload };
  delete input.action;
  const clampedTimeout = Math.min(15000, Math.max(100, Number.isInteger(timeoutMs) ? timeoutMs : 5000));
  return ACTIONS[action](root, input, clampedTimeout);
}
