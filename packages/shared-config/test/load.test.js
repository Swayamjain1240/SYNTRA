import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv, EnvFileMissingError } from '../src/load.js';
import { findProjectRoot } from '../src/root.js';

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'syntra-env-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('loads .env keys into the target env object', () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, '.env'), 'A=1\nB=two\n');
    const env = {};
    const result = loadEnv({ rootDir: dir, env });
    assert.deepEqual(env, { A: '1', B: 'two' });
    assert.deepEqual(result.loaded, ['A', 'B']);
  });
});

test('does not overwrite keys that already exist in the process env', () => {
  withTempDir((dir) => {
    writeFileSync(join(dir, '.env'), 'A=from-file\nB=from-file\n');
    const env = { A: 'from-process' };
    const result = loadEnv({ rootDir: dir, env });
    assert.deepEqual(env, { A: 'from-process', B: 'from-file' });
    assert.deepEqual(result.loaded, ['B']);
  });
});

test('fails clearly when .env is missing', () => {
  withTempDir((dir) => {
    assert.throws(() => loadEnv({ rootDir: dir, env: {} }), EnvFileMissingError);
  });
});

test('finds the repository root from the package directory', () => {
  const root = findProjectRoot();
  assert.match(root.replace(/\\/g, '/'), /SYNTRA$/);
});
