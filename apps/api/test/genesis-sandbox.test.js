import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createHash } from 'node:crypto';
import {
  DEFAULT_PROJECT_SANDBOX_IMAGE,
  PROJECT_SANDBOX_LIMITS,
  ProjectSandboxError,
  buildProjectDockerArgs,
  cleanProjectSandboxImage,
  cleanProjectSandboxTimeout,
  createProjectSandbox,
  projectVolumeName,
} from '../src/sandbox/project-sandbox.js';

const WS = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';

function fakeChild(stdoutText, code = 0, { errorEvent = false, neverClose = false } = {}) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.stdin = new PassThrough();
  child.stdin.on('data', () => {});
  child.killed = false;
  child.kill = () => {
    child.killed = true;
    return true;
  };
  setImmediate(() => {
    if (errorEvent) {
      child.emit('error', new Error('docker missing'));
      return;
    }
    if (stdoutText !== null) child.stdout.write(stdoutText);
    child.stdout.end();
    child.stderr.end();
    if (!neverClose) child.emit('close', code);
  });
  return child;
}

function envelopeFor(result) {
  return {
    ok: true,
    result,
    resultSha256: createHash('sha256').update(JSON.stringify(result)).digest('hex'),
  };
}

function runnerWith(child, extra = {}) {
  const calls = { spawn: [], cleanup: [], stdin: [] };
  const spawnImpl = (cmd, args, opts) => {
    calls.spawn.push({ cmd, args, opts });
    child.stdin.on('data', (chunk) => calls.stdin.push(chunk.toString('utf8')));
    return child;
  };
  const cleanupImpl = (cmd, args, cb) => {
    calls.cleanup.push({ cmd, args });
    if (cb) cb(null);
  };
  const run = createProjectSandbox({ spawnImpl, cleanupImpl, ...extra });
  return { run, calls };
}

test('project docker args enforce network-none, non-root, caps, limits and one named workspace volume', () => {
  const volume = projectVolumeName(WS, PROJECT);
  assert.equal(volume, `syntra-project-${WS}-${PROJECT}`);
  const args = buildProjectDockerArgs({
    image: DEFAULT_PROJECT_SANDBOX_IMAGE,
    name: 'syntra-genesis-test',
    volume,
  });
  const joined = args.join(' ');
  assert.ok(args.includes('run'));
  assert.ok(args.includes('-i'));
  assert.ok(args.includes(DEFAULT_PROJECT_SANDBOX_IMAGE));
  assert.ok(args.includes('/app/entry.mjs'));
  assert.ok(joined.includes('--network none'));
  assert.ok(joined.includes('--cap-drop ALL'));
  assert.ok(joined.includes('--security-opt no-new-privileges:true'));
  assert.ok(joined.includes('--read-only'));
  assert.ok(joined.includes(`--tmpfs /tmp:rw,noexec,nosuid,nodev,size=${PROJECT_SANDBOX_LIMITS.tmpfsSize}`));
  assert.ok(joined.includes('--user 1000:1000'));
  assert.ok(joined.includes(`--cpus ${PROJECT_SANDBOX_LIMITS.cpus}`));
  assert.ok(joined.includes(`--memory ${PROJECT_SANDBOX_LIMITS.memory}`));
  assert.ok(joined.includes(`--memory-swap ${PROJECT_SANDBOX_LIMITS.memorySwap}`));
  assert.ok(joined.includes(`--pids-limit ${PROJECT_SANDBOX_LIMITS.pidsLimit}`));
  assert.ok(joined.includes(`--ulimit nofile=${PROJECT_SANDBOX_LIMITS.nofile}:${PROJECT_SANDBOX_LIMITS.nofile}`));
  assert.ok(joined.includes(`--mount type=volume,source=${volume},target=/workspace`));
  const mountIndex = args.indexOf('--mount');
  assert.equal(args.filter((a) => a === '--mount').length, 1, 'only one project volume mount');
  assert.equal(args[mountIndex + 1], `type=volume,source=${volume},target=/workspace`);
  for (const forbidden of [
    '--privileged', '--volume', '--env', '--env-file', '--network=host', '--network host',
    '--pid', '--ipc', 'docker.sock', '/var/run', '-v', ':rw,',
  ]) {
    assert.equal(
      args.some((a) => a === forbidden || a.includes('docker.sock') || a.includes('/var/run')),
      false,
      `forbidden arg ${forbidden}`,
    );
  }
  assert.equal(args.some((a) => /\/var\/run|\/home|\/Users|:\/\/|\.sock/.test(a) && a !== `${volume}`), false);
  assert.throws(() => projectVolumeName('bad', PROJECT), (err) => err.code === 'invalid_project');
  assert.throws(
    () => buildProjectDockerArgs({ volume: 'host-path' }),
    (err) => err.code === 'invalid_project',
  );
  assert.equal(cleanProjectSandboxImage(''), DEFAULT_PROJECT_SANDBOX_IMAGE);
  assert.equal(cleanProjectSandboxTimeout('50'), 500);
  assert.equal(cleanProjectSandboxTimeout('999999'), 30000);
  assert.equal(cleanProjectSandboxTimeout('abc'), PROJECT_SANDBOX_LIMITS.timeoutMs);
});

test('project sandbox sends one JSON operation, validates the envelope and returns the bounded result', async () => {
  const result = { path: 'src/app.js', bytes: 18 };
  const child = fakeChild(JSON.stringify(envelopeFor(result)));
  const { run, calls } = runnerWith(child, { timeoutMs: 2000 });
  const out = await run(
    { action: 'file.write', path: 'src/app.js', content: 'export const x = 1;\n' },
    { workspaceId: WS, projectId: PROJECT },
  );
  assert.deepEqual(out, result);
  assert.equal(calls.spawn.length, 1);
  assert.equal(calls.spawn[0].cmd, 'docker');
  assert.equal(calls.spawn[0].opts.shell, false);
  assert.ok(calls.spawn[0].args.includes('--network'));
  assert.equal(JSON.parse(calls.stdin.join('')).action, 'file.write');
  assert.equal(JSON.stringify(calls.spawn[0].args).includes('export const'), false, 'project content is not in docker args');
  assert.equal(calls.cleanup.length, 0);
});

test('project sandbox rejects tampered, oversized, errored, shifted and timed-out runs and cleans up', async () => {
  const good = envelopeFor({ entries: [], count: 0, truncated: false });
  const opts = { workspaceId: WS, projectId: PROJECT };
  const payload = { action: 'file.list', path: '' };

  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify({ ...good, resultSha256: '0'.repeat(64) })), { timeoutMs: 2000 })
      .run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_failed',
  );
  await assert.rejects(
    () => runnerWith(fakeChild('not json'), { timeoutMs: 2000 }).run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_failed',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify({ ok: false, error: 'path_outside_project' }), 2), { timeoutMs: 2000 })
      .run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'path_outside_project',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify({ ok: false, error: 'secret detail' }), 2), { timeoutMs: 2000 })
      .run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_failed',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(null, 0, { errorEvent: true }), { timeoutMs: 2000 }).run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_unavailable',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(null, 125), { timeoutMs: 2000 }).run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_unavailable',
  );

  const overflow = runnerWith(
    fakeChild('x'.repeat(PROJECT_SANDBOX_LIMITS.maxStdoutBytes + 10)),
    { timeoutMs: 2000 },
  );
  await assert.rejects(
    () => overflow.run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_failed',
  );
  assert.ok(overflow.calls.cleanup.length >= 1, 'overflow must force cleanup');

  const timedOutChild = fakeChild(null, 0, { neverClose: true });
  const timedOut = runnerWith(timedOutChild, { timeoutMs: 500 });
  await assert.rejects(
    () => timedOut.run(payload, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'sandbox_timeout',
  );
  assert.equal(timedOutChild.killed, true);
  assert.ok(timedOut.calls.cleanup.some((c) => c.args[0] === 'rm' && c.args[1] === '-f'));

  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify(good)), { timeoutMs: 2000 })
      .run(payload, { workspaceId: 'bad', projectId: PROJECT }),
    (err) => err instanceof ProjectSandboxError && err.code === 'invalid_project',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify(good)), { timeoutMs: 2000 })
      .run({ action: 'file.write', content: 'x'.repeat(PROJECT_SANDBOX_LIMITS.maxRequestBytes + 10) }, opts),
    (err) => err instanceof ProjectSandboxError && err.code === 'invalid_input',
  );
});
