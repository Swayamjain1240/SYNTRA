// Container entry for the GENESIS project sandbox (P2-02).
// Reads one bounded JSON operation from stdin and writes one JSON envelope.
// It has no network, no host mount and no secret access, and runs as non-root.
// The only persistent state is the named project volume mounted at /workspace.

import { createHash } from 'node:crypto';
import { runProjectOperation, SandboxOpError } from './project-ops.js';

const MAX_INPUT_BYTES = 32768;

function finish(payload, code) {
  process.stdout.write(JSON.stringify(payload));
  process.exit(code);
}

const chunks = [];
let total = 0;
let oversized = false;
for await (const chunk of process.stdin) {
  total += chunk.length;
  if (total > MAX_INPUT_BYTES) {
    oversized = true;
    continue;
  }
  chunks.push(chunk);
}
if (oversized) finish({ ok: false, error: 'invalid_input' }, 2);

let payload;
try {
  payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
} catch {
  finish({ ok: false, error: 'invalid_input' }, 2);
}

try {
  const result = runProjectOperation(payload, { root: '/workspace', timeoutMs: 5000 });
  const text = JSON.stringify(result);
  const resultSha256 = createHash('sha256').update(text).digest('hex');
  finish({ ok: true, result, resultSha256 }, 0);
} catch (err) {
  const code = err instanceof SandboxOpError ? err.code : 'sandbox_failed';
  finish({ ok: false, error: code }, 2);
}
