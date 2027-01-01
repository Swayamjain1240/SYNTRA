import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PROJECT_OP_LIMITS,
  SandboxOpError,
  normalizeRelativePath,
  runProjectOperation,
} from '../../../services/genesis-sandbox/project-ops.js';

function makeRoot() {
  return mkdtempSync(join(tmpdir(), 'syntra-project-ops-'));
}

function cleanup(root) {
  rmSync(root, { recursive: true, force: true });
}

function expectOpError(fn, code) {
  assert.throws(fn, (err) => {
    assert.ok(err instanceof SandboxOpError);
    assert.equal(err.code, code);
    return true;
  });
}

test('project path rules reject traversal, absolute paths, backslashes and symlinks', (t) => {
  assert.equal(normalizeRelativePath('src/app.js'), 'src/app.js');
  assert.equal(normalizeRelativePath('', { allowEmpty: true }), '');
  for (const [value, code] of [
    ['../secret', 'path_outside_project'],
    ['a/../../secret', 'path_outside_project'],
    ['/etc/passwd', 'path_outside_project'],
    ['a\\b', 'invalid_path'],
    ['a//b', 'invalid_path'],
    ['', 'invalid_path'],
    ['x'.repeat(PROJECT_OP_LIMITS.maxPathLength + 1), 'invalid_path'],
  ]) {
    expectOpError(() => normalizeRelativePath(value), code);
  }

  const root = makeRoot();
  try {
    writeFileSync(join(root, 'inside.txt'), 'inside');
    expectOpError(() => runProjectOperation({ action: 'file.read', path: '../outside' }, { root }), 'path_outside_project');
    expectOpError(() => runProjectOperation({ action: 'file.list', path: '/etc' }, { root }), 'path_outside_project');
    expectOpError(() => runProjectOperation({ action: 'file.read', path: 'missing.txt' }, { root }), 'not_found');

    let linked = true;
    try {
      symlinkSync(join(root, 'inside.txt'), join(root, 'link.txt'));
    } catch {
      linked = false;
    }
    if (linked) {
      expectOpError(
        () => runProjectOperation({ action: 'file.read', path: 'link.txt' }, { root }),
        'path_outside_project',
      );
      expectOpError(
        () => runProjectOperation({ action: 'file.write', path: 'link.txt', content: 'x' }, { root }),
        'path_outside_project',
      );
    } else {
      t.diagnostic('symlink creation is not permitted on this host; symlink escape check skipped');
    }
  } finally {
    cleanup(root);
  }
});

test('project file list, read and write stay inside the root and enforce size limits', () => {
  const root = makeRoot();
  try {
    const written = runProjectOperation(
      { action: 'file.write', path: 'src/app.js', content: 'export const value = 1;\n' },
      { root },
    );
    assert.deepEqual(written, { path: 'src/app.js', bytes: 24 });
    const read = runProjectOperation({ action: 'file.read', path: 'src/app.js' }, { root });
    assert.equal(read.content, 'export const value = 1;\n');
    assert.equal(read.bytes, 24);
    assert.equal(read.truncated, false);

    writeFileSync(join(root, 'README.md'), '# Synthetic\n');
    mkdirSync(join(root, '.git'));
    const listed = runProjectOperation({ action: 'file.list' }, { root });
    assert.deepEqual(listed.entries.map((e) => e.name), ['README.md', 'src']);
    assert.equal(listed.entries.find((e) => e.name === 'src').type, 'dir');
    assert.equal(listed.truncated, false);
    const nested = runProjectOperation({ action: 'file.list', path: 'src' }, { root });
    assert.deepEqual(nested.entries.map((e) => e.name), ['app.js']);

    expectOpError(
      () => runProjectOperation(
        { action: 'file.write', path: 'large.txt', content: 'x'.repeat(PROJECT_OP_LIMITS.maxWriteBytes + 1) },
        { root },
      ),
      'file_too_large',
    );
    writeFileSync(join(root, 'big.txt'), 'x'.repeat(PROJECT_OP_LIMITS.maxReadBytes + 1));
    expectOpError(() => runProjectOperation({ action: 'file.read', path: 'big.txt' }, { root }), 'file_too_large');
    expectOpError(() => runProjectOperation({ action: 'file.list', path: 'README.md' }, { root }), 'not_a_directory');
    expectOpError(() => runProjectOperation({ action: 'file.write', path: 'src/app.js/child.js', content: 'x' }, { root }), 'not_a_directory');
    expectOpError(() => runProjectOperation({ action: 'file.unknown' }, { root }), 'invalid_input');
    expectOpError(
      () => runProjectOperation({ action: 'file.read', path: 'src/app.js', extra: true }, { root }),
      'invalid_input',
    );
    assert.equal(readFileSync(join(root, 'README.md'), 'utf8'), '# Synthetic\n');
  } finally {
    cleanup(root);
  }
});

test('terminal tool allows only safe allowlisted commands and never uses a shell', () => {
  const root = makeRoot();
  try {
    const ok = runProjectOperation({ action: 'terminal.exec', command: 'node --version' }, { root });
    assert.equal(ok.exitCode, 0);
    assert.match(ok.stdout, /^v\d+\./);
    assert.equal(ok.truncated, false);

    for (const command of [
      'curl http://example.test',
      'rm -rf /workspace',
      'node -e 1;whoami',
      'node $(whoami)',
      'sh -c id',
      'git status && id',
      'node --eval "process.exit(0)"',
      '',
      'node ' + 'a'.repeat(300),
    ]) {
      expectOpError(
        () => runProjectOperation({ action: 'terminal.exec', command }, { root }),
        command === '' || command.length > PROJECT_OP_LIMITS.maxCommandLength
          ? 'invalid_input'
          : 'command_not_allowlisted',
      );
    }
  } finally {
    cleanup(root);
  }
});

test('git status, diff and commit run in the root and never write outside it', async (t) => {
  const root = makeRoot();
  try {
    const status = runProjectOperation({ action: 'git.status' }, { root });
    assert.equal(status.clean, true);
    const diff = runProjectOperation({ action: 'git.diff' }, { root });
    assert.equal(diff.diff, '');

    runProjectOperation({ action: 'file.write', path: 'src/app.js', content: 'export const value = 1;\n' }, { root });
    const pending = runProjectOperation({ action: 'git.status' }, { root });
    assert.equal(pending.clean, false);
    assert.ok(pending.changes.some((change) => change.path === 'src/app.js'));

    const first = runProjectOperation({ action: 'git.commit', message: 'Initial synthetic project' }, { root });
    assert.equal(first.committed, true);
    assert.equal(typeof first.commit, 'string');
    assert.equal(first.commit.length, 40);
    assert.equal(runProjectOperation({ action: 'git.status' }, { root }).clean, true);

    const none = runProjectOperation({ action: 'git.commit', message: 'No changes' }, { root });
    assert.equal(none.committed, false);
    assert.equal(none.reason, 'nothing_to_commit');

    runProjectOperation({ action: 'file.write', path: 'src/app.js', content: 'export const value = 2;\n' }, { root });
    const changeDiff = runProjectOperation({ action: 'git.diff' }, { root });
    assert.ok(changeDiff.diff.includes('-export const value = 1;'));
    assert.ok(changeDiff.diff.includes('+export const value = 2;'));
    expectOpError(
      () => runProjectOperation({ action: 'git.commit', message: 'bad\nmessage' }, { root }),
      'invalid_input',
    );
    expectOpError(
      () => runProjectOperation({ action: 'git.commit', message: 'x'.repeat(201) }, { root }),
      'invalid_input',
    );
    const second = runProjectOperation({ action: 'git.commit', message: 'Update value' }, { root });
    assert.equal(second.committed, true);
    assert.notEqual(second.commit, first.commit);
    void t;
  } finally {
    cleanup(root);
  }
});

test('static and dependency checks are bounded and use no network', () => {
  const root = makeRoot();
  try {
    expectOpError(() => runProjectOperation({ action: 'check.test' }, { root }), 'check_unavailable');
    expectOpError(() => runProjectOperation({ action: 'check.dependencies' }, { root }), 'check_unavailable');

    runProjectOperation({ action: 'file.write', path: 'src/good.js', content: 'export const ok = 1;\n' }, { root });
    const good = runProjectOperation({ action: 'check.static' }, { root });
    assert.equal(good.kind, 'static');
    assert.equal(good.checked, 1);
    assert.equal(good.passed, true);

    runProjectOperation({ action: 'file.write', path: 'src/bad.js', content: 'const = ;\n' }, { root });
    const bad = runProjectOperation({ action: 'check.static' }, { root });
    assert.equal(bad.passed, false);
    assert.ok(bad.failures.some((f) => f.path === 'src/bad.js'));

    runProjectOperation(
      {
        action: 'file.write',
        path: 'package.json',
        content: JSON.stringify({
          name: 'synthetic',
          scripts: { test: 'node --version' },
          dependencies: { zeta: '1.0.0', alpha: '2.0.0' },
          devDependencies: { beta: '3.0.0' },
        }),
      },
      { root },
    );
    const deps = runProjectOperation({ action: 'check.dependencies' }, { root });
    assert.deepEqual(deps.dependencies, ['alpha', 'beta', 'zeta']);
    assert.equal(deps.dependencyCount, 3);
    assert.equal(deps.lockfile, null);
    assert.equal(deps.networkUsed, false);
    runProjectOperation({ action: 'file.write', path: 'package-lock.json', content: '{}' }, { root });
    assert.equal(runProjectOperation({ action: 'check.dependencies' }, { root }).lockfile, 'package-lock.json');

    runProjectOperation(
      { action: 'file.write', path: 'package.json', content: JSON.stringify({ name: 'synthetic' }) },
      { root },
    );
    expectOpError(() => runProjectOperation({ action: 'check.test' }, { root }), 'check_unavailable');
  } finally {
    cleanup(root);
  }
});

test('check.test runs the package test script when npm is available', (t) => {
  if (process.platform === 'win32') {
    t.skip('npm is a .cmd shim on Windows; the container image is Linux');
    return;
  }
  const root = makeRoot();
  try {
    runProjectOperation(
      {
        action: 'file.write',
        path: 'package.json',
        content: JSON.stringify({ name: 'synthetic', scripts: { test: 'node --version' } }),
      },
      { root },
    );
    const result = runProjectOperation({ action: 'check.test' }, { root });
    assert.equal(result.kind, 'test');
    assert.equal(result.passed, true);
    assert.equal(result.exitCode, 0);
    assert.ok(result.output.length > 0);
  } finally {
    cleanup(root);
  }
});
