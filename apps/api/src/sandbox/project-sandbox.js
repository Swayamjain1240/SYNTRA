// Container sandbox runner for GENESIS project tools (P2-02).
// Runs each operation in a short-lived, non-root Docker container with no
// network, no host bind mount, no host socket, dropped capabilities and
// CPU, memory, process, file and wall-clock limits. Only the named project
// volume is mounted at /workspace. Host-side timeout and output validation
// are enforced even if the container misbehaves.

import { spawn, execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';

export const DEFAULT_PROJECT_SANDBOX_IMAGE = 'syntra-genesis-sandbox:local';
export const PROJECT_SANDBOX_LIMITS = Object.freeze({
  cpus: '1',
  memory: '256m',
  memorySwap: '256m',
  pidsLimit: 64,
  nofile: 128,
  tmpfsSize: '16m',
  timeoutMs: 5000,
  maxRequestBytes: 32768,
  maxResultBytes: 16384,
  maxStdoutBytes: 16384,
  maxStderrBytes: 4096,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_ERROR_RE = /^[a-z][a-z0-9_]{1,60}$/;

export class ProjectSandboxError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

export function cleanProjectSandboxImage(value) {
  const image = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._/@:-]{0,200}$/.test(image)) {
    return DEFAULT_PROJECT_SANDBOX_IMAGE;
  }
  return image;
}

export function cleanProjectSandboxTimeout(value) {
  const n = Number(value);
  if (!Number.isInteger(n)) return PROJECT_SANDBOX_LIMITS.timeoutMs;
  return Math.min(30000, Math.max(500, n));
}

export function projectVolumeName(workspaceId, projectId) {
  if (!UUID_RE.test(String(workspaceId)) || !UUID_RE.test(String(projectId))) {
    throw new ProjectSandboxError('invalid_project');
  }
  return `syntra-project-${workspaceId.toLowerCase()}-${projectId.toLowerCase()}`;
}

export function buildProjectDockerArgs({
  image = DEFAULT_PROJECT_SANDBOX_IMAGE,
  name,
  volume,
} = {}) {
  const safeImage = cleanProjectSandboxImage(image);
  if (typeof volume !== 'string' || !/^syntra-project-[a-z0-9-]{1,100}$/.test(volume)) {
    throw new ProjectSandboxError('invalid_project');
  }
  const safeName = typeof name === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$/.test(name)
    ? name
    : `syntra-genesis-${randomUUID()}`;
  return [
    'run',
    '-i',
    '--rm',
    '--name', safeName,
    '--network', 'none',
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges:true',
    '--read-only',
    '--tmpfs', `/tmp:rw,noexec,nosuid,nodev,size=${PROJECT_SANDBOX_LIMITS.tmpfsSize}`,
    '--user', '1000:1000',
    '--cpus', PROJECT_SANDBOX_LIMITS.cpus,
    '--memory', PROJECT_SANDBOX_LIMITS.memory,
    '--memory-swap', PROJECT_SANDBOX_LIMITS.memorySwap,
    '--pids-limit', String(PROJECT_SANDBOX_LIMITS.pidsLimit),
    '--ulimit', `nofile=${PROJECT_SANDBOX_LIMITS.nofile}:${PROJECT_SANDBOX_LIMITS.nofile}`,
    '--stop-timeout', '1',
    '--label', 'syntra.sandbox=genesis-project',
    '--mount', `type=volume,source=${volume},target=/workspace`,
    '--entrypoint', 'node',
    safeImage,
    '/app/entry.mjs',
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
    const raw = payload && typeof payload.error === 'string' ? payload.error : '';
    const code = SAFE_ERROR_RE.test(raw) ? raw : 'sandbox_failed';
    throw new ProjectSandboxError(code);
  }
  const { result, resultSha256 } = payload;
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new ProjectSandboxError('sandbox_failed');
  }
  const text = JSON.stringify(result);
  if (Buffer.byteLength(text, 'utf8') > PROJECT_SANDBOX_LIMITS.maxResultBytes) {
    throw new ProjectSandboxError('sandbox_failed');
  }
  const actual = createHash('sha256').update(text).digest('hex');
  if (typeof resultSha256 !== 'string' || resultSha256 !== actual) {
    throw new ProjectSandboxError('sandbox_failed');
  }
  return result;
}

// Create a runner: (payload, { workspaceId, projectId, timeoutMs? }) => Promise<result>.
export function createProjectSandbox({
  image = DEFAULT_PROJECT_SANDBOX_IMAGE,
  timeoutMs = PROJECT_SANDBOX_LIMITS.timeoutMs,
  spawnImpl = spawn,
  cleanupImpl = execFile,
  now = () => Date.now(),
} = {}) {
  const safeImage = cleanProjectSandboxImage(image);
  const defaultTimeout = cleanProjectSandboxTimeout(timeoutMs);

  return function runProjectSandbox(payload, { workspaceId, projectId, timeoutMs: opTimeout } = {}) {
    return new Promise((resolve, reject) => {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        reject(new ProjectSandboxError('invalid_input'));
        return;
      }
      let volume;
      try {
        volume = projectVolumeName(workspaceId, projectId);
      } catch (err) {
        reject(err instanceof ProjectSandboxError ? err : new ProjectSandboxError('invalid_project'));
        return;
      }
      let request;
      try {
        request = JSON.stringify(payload);
      } catch {
        reject(new ProjectSandboxError('invalid_input'));
        return;
      }
      if (Buffer.byteLength(request, 'utf8') > PROJECT_SANDBOX_LIMITS.maxRequestBytes) {
        reject(new ProjectSandboxError('invalid_input'));
        return;
      }
      const safeTimeout = opTimeout === undefined
        ? defaultTimeout
        : cleanProjectSandboxTimeout(opTimeout);
      const start = now();
      const name = `syntra-genesis-${randomUUID()}`;
      let args;
      try {
        args = buildProjectDockerArgs({ image: safeImage, name, volume });
      } catch (err) {
        reject(err instanceof ProjectSandboxError ? err : new ProjectSandboxError('sandbox_failed'));
        return;
      }
      let child;
      try {
        child = spawnImpl('docker', args, {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          shell: false,
        });
      } catch {
        reject(new ProjectSandboxError('sandbox_unavailable'));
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
        settle(new ProjectSandboxError('sandbox_timeout'));
      }, safeTimeout);

      if (child.stdout) {
        child.stdout.on('data', (chunk) => {
          if (settled) return;
          stdoutBytes += chunk.length;
          if (stdoutBytes > PROJECT_SANDBOX_LIMITS.maxStdoutBytes) {
            outputOverflow = true;
            try {
              child.kill('SIGKILL');
            } catch {
              // Ignore kill errors.
            }
            safeCleanup(name, cleanupImpl);
            settle(new ProjectSandboxError('sandbox_failed'));
            return;
          }
          stdout.push(chunk);
        });
      }
      if (child.stderr) {
        child.stderr.on('data', (chunk) => {
          if (stderrBytes >= PROJECT_SANDBOX_LIMITS.maxStderrBytes) return;
          const room = PROJECT_SANDBOX_LIMITS.maxStderrBytes - stderrBytes;
          stderr.push(chunk.subarray(0, room));
          stderrBytes += Math.min(chunk.length, room);
        });
      }
      child.on('error', () => {
        safeCleanup(name, cleanupImpl);
        settle(new ProjectSandboxError('sandbox_unavailable'));
      });
      child.on('close', (code) => {
        if (settled) return;
        if (timedOut || outputOverflow) {
          settle(new ProjectSandboxError(timedOut ? 'sandbox_timeout' : 'sandbox_failed'));
          return;
        }
        const outText = Buffer.concat(stdout).toString('utf8').trim();
        const errText = Buffer.concat(stderr).toString('utf8');
        if (
          code === 125 ||
          code === 127 ||
          /No such image|pull access denied|Cannot connect to the Docker daemon/i.test(errText)
        ) {
          settle(new ProjectSandboxError('sandbox_unavailable'));
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(outText);
        } catch {
          settle(new ProjectSandboxError('sandbox_failed'));
          return;
        }
        try {
          const result = validateEnvelope(parsed);
          settle(null, result);
        } catch (err) {
          settle(err instanceof ProjectSandboxError ? err : new ProjectSandboxError('sandbox_failed'));
        }
      });

      if (child.stdin) {
        child.stdin.on('error', () => {
          // The child may close stdin early on failure; the close handler decides.
        });
        child.stdin.end(request);
      }
    });
  };
}
