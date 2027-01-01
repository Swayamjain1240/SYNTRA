// Container sandbox runner for AEGIS evidence parsing (AEG-12).
// Runs the deterministic parser in a short-lived, read-only, non-root Docker
// container with no network, no bind mounts, no host socket, dropped capabilities
// and CPU, memory, process, file and wall-clock limits. Host-side timeout and
// output validation are enforced even if the container misbehaves.

import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { SandboxError, SANDBOX_LIMITS } from './evidence-sandbox.js';

export const DEFAULT_SANDBOX_IMAGE = 'syntra-aegis-sandbox:local';
export const CONTAINER_LIMITS = Object.freeze({
  cpus: '0.5',
  memory: '128m',
  memorySwap: '128m',
  pidsLimit: 32,
  nofile: 64,
  tmpfsSize: '8m',
  timeoutMs: 5000,
  maxStdoutBytes: 16384,
  maxStderrBytes: 4096,
});

export function cleanSandboxImage(value) {
  const image = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._/@:-]{0,200}$/.test(image)) return DEFAULT_SANDBOX_IMAGE;
  return image;
}

export function cleanSandboxTimeout(value) {
  const n = Number(value);
  if (!Number.isInteger(n)) return CONTAINER_LIMITS.timeoutMs;
  return Math.min(30000, Math.max(500, n));
}

export function buildDockerArgs({ image = DEFAULT_SANDBOX_IMAGE, name, kind = 'other' } = {}) {
  const safeImage = cleanSandboxImage(image);
  const safeName = typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$/.test(name)
    ? name
    : `syntra-aegis-${randomUUID()}`;
  const safeKind = ['log', 'telemetry', 'file', 'context', 'other'].includes(kind) ? kind : 'other';
  return [
    'run',
    '-i',
    '--rm',
    '--name', safeName,
    '--network', 'none',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges:true',
    '--read-only',
    '--tmpfs', `/tmp:rw,noexec,nosuid,nodev,size=${CONTAINER_LIMITS.tmpfsSize}`,
    '--user', '1000:1000',
    '--cpus', CONTAINER_LIMITS.cpus,
    '--memory', CONTAINER_LIMITS.memory,
    '--memory-swap', CONTAINER_LIMITS.memorySwap,
    '--pids-limit', String(CONTAINER_LIMITS.pidsLimit),
    '--ulimit', `nofile=${CONTAINER_LIMITS.nofile}:${CONTAINER_LIMITS.nofile}`,
    '--stop-timeout', '1',
    '--label', 'syntra.sandbox=aegis-evidence',
    '--entrypoint', 'node',
    safeImage,
    '/app/entry.mjs',
    safeKind,
  ];
}

function safeCleanup(name, cleanupImpl) {
  try {
    cleanupImpl('docker', ['rm', '-f', name], () => {});
  } catch {
    // Best effort cleanup; the runner still fails closed on timeout.
  }
}

function validateEnvelope(payload) {
  if (!payload || payload.ok !== true) {
    const code = payload && ['unsupported_evidence_format', 'analysis_timeout'].includes(payload.error)
      ? payload.error
      : 'sandbox_failed';
    throw new SandboxError(code);
  }
  const { result, resultSha256, format, lineCount, truncated, durationMs } = payload;
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new SandboxError('sandbox_failed');
  }
  if (!['json', 'log', 'text'].includes(format)) throw new SandboxError('sandbox_failed');
  if (result.type !== 'evidence-analysis' || result.format !== format) throw new SandboxError('sandbox_failed');
  if (!Number.isInteger(lineCount) || lineCount < 0 || lineCount > 100000) {
    throw new SandboxError('sandbox_failed');
  }
  const resultText = JSON.stringify(result);
  if (Buffer.byteLength(resultText, 'utf8') > SANDBOX_LIMITS.maxOutputBytes) {
    throw new SandboxError('sandbox_failed');
  }
  const actualHash = createHash('sha256').update(resultText).digest('hex');
  if (typeof resultSha256 !== 'string' || resultSha256 !== actualHash) {
    throw new SandboxError('sandbox_failed');
  }
  return {
    result,
    resultSha256,
    format,
    lineCount,
    truncated: Boolean(truncated),
    durationMs: Number.isInteger(durationMs) && durationMs >= 0 ? durationMs : 0,
  };
}

// Create a runner function: (contentBuffer, { kind }) => Promise<analysis>.
export function createContainerEvidenceSandbox({
  image = DEFAULT_SANDBOX_IMAGE,
  timeoutMs = CONTAINER_LIMITS.timeoutMs,
  spawnImpl = spawn,
  cleanupImpl = execFile,
  now = () => Date.now(),
} = {}) {
  const safeImage = cleanSandboxImage(image);
  const safeTimeout = cleanSandboxTimeout(timeoutMs);

  return function runContainerEvidenceSandbox(content, { kind = 'other' } = {}) {
    return new Promise((resolve, reject) => {
      if (!Buffer.isBuffer(content) || content.length < 1 || content.length > SANDBOX_LIMITS.maxInputBytes) {
        reject(new SandboxError('unsupported_evidence_format'));
        return;
      }
      const start = now();
      const name = `syntra-aegis-${randomUUID()}`;
      const args = buildDockerArgs({ image: safeImage, name, kind });
      let child;
      try {
        child = spawnImpl('docker', args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          shell: false,
        });
      } catch {
        reject(new SandboxError('sandbox_unavailable'));
        return;
      }

      const stdout = [];
      const stderr = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let settled = false;
      let timedOut = false;
      let outputOverflow = false;

      function settle(err, value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve(value);
      }

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch {
          // Ignore kill errors; cleanup below force-removes the container.
        }
        safeCleanup(name, cleanupImpl);
        settle(new SandboxError('analysis_timeout'));
      }, safeTimeout);

      if (child.stdout) {
        child.stdout.on('data', (chunk) => {
          if (settled) return;
          stdoutBytes += chunk.length;
          if (stdoutBytes > CONTAINER_LIMITS.maxStdoutBytes) {
            outputOverflow = true;
            try {
              child.kill('SIGKILL');
            } catch {
              // Ignore kill errors.
            }
            safeCleanup(name, cleanupImpl);
            settle(new SandboxError('sandbox_failed'));
            return;
          }
          stdout.push(chunk);
        });
      }
      if (child.stderr) {
        child.stderr.on('data', (chunk) => {
          if (stderrBytes >= CONTAINER_LIMITS.maxStderrBytes) return;
          const room = CONTAINER_LIMITS.maxStderrBytes - stderrBytes;
          stderr.push(chunk.subarray(0, room));
          stderrBytes += Math.min(chunk.length, room);
        });
      }
      child.on('error', () => {
        safeCleanup(name, cleanupImpl);
        settle(new SandboxError('sandbox_unavailable'));
      });
      child.on('close', (code) => {
        if (settled) return;
        if (timedOut || outputOverflow) {
          settle(new SandboxError(timedOut ? 'analysis_timeout' : 'sandbox_failed'));
          return;
        }
        const outText = Buffer.concat(stdout).toString('utf8').trim();
        const errText = Buffer.concat(stderr).toString('utf8');
        if (code === 125 || code === 127 || /No such image|pull access denied|Cannot connect to the Docker daemon/i.test(errText)) {
          settle(new SandboxError('sandbox_unavailable'));
          return;
        }
        let payload;
        try {
          payload = JSON.parse(outText);
        } catch {
          settle(new SandboxError('sandbox_failed'));
          return;
        }
        try {
          const analysis = validateEnvelope(payload);
          if (analysis.durationMs === 0) analysis.durationMs = Math.max(0, now() - start);
          settle(null, analysis);
        } catch (err) {
          settle(err instanceof SandboxError ? err : new SandboxError('sandbox_failed'));
        }
      });

      if (child.stdin) {
        child.stdin.on('error', () => {
          // The child may close stdin early on failure; the close handler decides.
        });
        child.stdin.end(content);
      }
    });
  };
}
