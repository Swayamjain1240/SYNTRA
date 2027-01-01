// Container entry for the AEGIS evidence parser sandbox (AEG-12).
// Reads one bounded evidence buffer from stdin and writes one JSON envelope.
// It has no filesystem writes, network, shell or model access and runs as non-root.

import { runEvidenceSandbox, SandboxError, SANDBOX_LIMITS } from './evidence-sandbox.js';

const ALLOWED_KINDS = ['log', 'telemetry', 'file', 'context', 'other'];
const kindArg = process.argv[2] ?? 'other';
const kind = ALLOWED_KINDS.includes(kindArg) ? kindArg : 'other';

function finish(payload, code) {
  process.stdout.write(JSON.stringify(payload));
  process.exit(code);
}

const chunks = [];
let total = 0;
let oversized = false;
for await (const chunk of process.stdin) {
  total += chunk.length;
  if (total > SANDBOX_LIMITS.maxInputBytes) {
    oversized = true;
    continue;
  }
  chunks.push(chunk);
}
if (oversized) {
  finish({ ok: false, error: 'unsupported_evidence_format' }, 2);
}

try {
  const out = runEvidenceSandbox(Buffer.concat(chunks), { kind });
  finish({ ok: true, ...out }, 0);
} catch (err) {
  const code = err instanceof SandboxError ? err.code : 'sandbox_failed';
  finish({ ok: false, error: code }, 2);
}
