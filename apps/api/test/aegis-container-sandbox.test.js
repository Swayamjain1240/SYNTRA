import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createHash } from 'node:crypto';
import {
  CONTAINER_LIMITS,
  DEFAULT_SANDBOX_IMAGE,
  buildDockerArgs,
  cleanSandboxImage,
  cleanSandboxTimeout,
  createContainerEvidenceSandbox,
} from '../src/aegis/container-sandbox.js';
import { runEvidenceSandbox, SandboxError } from '../src/aegis/evidence-sandbox.js';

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

function envelopeFor(text, kind = 'log') {
  const out = runEvidenceSandbox(Buffer.from(text), { kind });
  return {
    ok: true,
    ...out,
    resultSha256: createHash('sha256').update(JSON.stringify(out.result)).digest('hex'),
  };
}

function runnerWith(child, extra = {}) {
  const calls = { spawn: [], cleanup: [] };
  const spawnImpl = (cmd, args, opts) => {
    calls.spawn.push({ cmd, args, opts });
    return child;
  };
  const cleanupImpl = (cmd, args, cb) => {
    calls.cleanup.push({ cmd, args });
    if (cb) cb(null);
  };
  const run = createContainerEvidenceSandbox({ spawnImpl, cleanupImpl, ...extra });
  return { run, calls };
}

test('docker args enforce network-none, read-only, non-root, caps and resource limits', () => {
  const args = buildDockerArgs({ image: DEFAULT_SANDBOX_IMAGE, name: 'syntra-aegis-test', kind: 'log' });
  const joined = args.join(' ');
  assert.ok(args.includes('run'));
  assert.ok(args.includes('-i'), 'stdin must stay open for the evidence copy');
  assert.ok(args.includes(DEFAULT_SANDBOX_IMAGE));
  assert.ok(args.includes('/app/entry.mjs'));
  assert.ok(joined.includes('--network none'));
  assert.ok(joined.includes('--cap-drop ALL'));
  assert.ok(joined.includes('--security-opt no-new-privileges:true'));
  assert.ok(joined.includes('--read-only'));
  assert.ok(joined.includes('--tmpfs /tmp:rw,noexec,nosuid,nodev,size=8m'));
  assert.ok(joined.includes('--user 1000:1000'));
  assert.ok(joined.includes(`--cpus ${CONTAINER_LIMITS.cpus}`));
  assert.ok(joined.includes(`--memory ${CONTAINER_LIMITS.memory}`));
  assert.ok(joined.includes(`--memory-swap ${CONTAINER_LIMITS.memorySwap}`));
  assert.ok(joined.includes(`--pids-limit ${CONTAINER_LIMITS.pidsLimit}`));
  assert.ok(joined.includes(`--ulimit nofile=${CONTAINER_LIMITS.nofile}:${CONTAINER_LIMITS.nofile}`));
  for (const forbidden of [
    '--privileged', '--volume', '--mount', '--env', '--env-file', '--network=host', '--network host',
    '--pid', '--ipc', 'docker.sock', '/var/run', '-v',
  ]) {
    assert.equal(
      args.some((a) => a === forbidden || (forbidden === 'docker.sock' && a.includes(forbidden))),
      false,
      `forbidden arg ${forbidden}`,
    );
  }
  assert.equal(buildDockerArgs({ image: 'bad image;rm', name: 'x', kind: 'evil' }).includes(DEFAULT_SANDBOX_IMAGE), true);
  assert.equal(cleanSandboxImage(''), DEFAULT_SANDBOX_IMAGE);
  assert.equal(cleanSandboxTimeout('50'), 500);
  assert.equal(cleanSandboxTimeout('999999'), 30000);
  assert.equal(cleanSandboxTimeout('abc'), CONTAINER_LIMITS.timeoutMs);
});

test('container runner sends a copy over stdin, validates the envelope and returns the analysis', async () => {
  const text = '2026-12-01T10:00:00Z ERROR denied from 10.0.0.5\n';
  const env = envelopeFor(text);
  const child = fakeChild(JSON.stringify(env));
  const { run, calls } = runnerWith(child, { timeoutMs: 2000 });
  const out = await run(Buffer.from(text), { kind: 'log' });
  assert.equal(out.format, 'log');
  assert.equal(out.result.details.events.length, 1);
  assert.equal(out.resultSha256, env.resultSha256);
  assert.equal(out.lineCount, 2);
  assert.equal(out.truncated, false);
  assert.equal(calls.spawn.length, 1);
  assert.equal(calls.spawn[0].cmd, 'docker');
  assert.equal(calls.spawn[0].opts.shell, false);
  assert.ok(calls.spawn[0].args.includes('--network'));
  assert.equal(calls.cleanup.length, 0);
});

test('container runner rejects tampered, oversized, errored and timed-out output', async () => {
  const text = 'plain synthetic evidence line\n';
  const good = envelopeFor(text, 'context');

  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify({ ...good, resultSha256: '0'.repeat(64) })), { timeoutMs: 2000 })
      .run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'sandbox_failed',
  );
  await assert.rejects(
    () => runnerWith(fakeChild('not json'), { timeoutMs: 2000 }).run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'sandbox_failed',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify({ ok: false, error: 'unsupported_evidence_format' }), 2), { timeoutMs: 2000 })
      .run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'unsupported_evidence_format',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(null, 0, { errorEvent: true }), { timeoutMs: 2000 })
      .run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'sandbox_unavailable',
  );
  await assert.rejects(
    () => runnerWith(fakeChild(null, 0, { neverClose: true }), { timeoutMs: 500 })
      .run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'analysis_timeout',
  );

  const overflow = runnerWith(fakeChild('x'.repeat(CONTAINER_LIMITS.maxStdoutBytes + 10)), { timeoutMs: 2000 });
  await assert.rejects(
    () => overflow.run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'sandbox_failed',
  );
  assert.ok(overflow.calls.cleanup.length >= 1, 'overflow must force cleanup');

  const timedOutChild = fakeChild(null, 0, { neverClose: true });
  const timedOut = runnerWith(timedOutChild, { timeoutMs: 500 });
  await assert.rejects(
    () => timedOut.run(Buffer.from(text), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'analysis_timeout',
  );
  assert.equal(timedOutChild.killed, true);
  assert.ok(timedOut.calls.cleanup.some((c) => c.args[0] === 'rm' && c.args[1] === '-f'));

  await assert.rejects(
    () => runnerWith(fakeChild(JSON.stringify(good)), { timeoutMs: 2000 })
      .run(Buffer.alloc(CONTAINER_LIMITS.maxStdoutBytes + 1, 0x41), { kind: 'context' }),
    (err) => err instanceof SandboxError && err.code === 'unsupported_evidence_format',
  );
});
