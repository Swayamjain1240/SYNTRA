# ADR 0037 — AEGIS Evidence Parser Container Sandbox Runner (AEG-12)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2026-12-31 |
| Phase / milestone | Phase 3 / AEG-12 |

## Context

PDF 04 §8 requires isolated, short-lived analysis environments with CPU, memory, disk, process, wall-clock and egress limits, non-root users, no host socket or secret mounts, copied originals and environment removal after use. AEG-11 delivered a deterministic parser in an in-process boundary and recorded container isolation as deferred. Real untrusted evidence must not run in the API process.

## Decision

1. **Dedicated minimal image.** `services/aegis-sandbox/Dockerfile` builds `syntra-aegis-sandbox:local` from the local `node:22-bookworm` image without network pull. It copies only the parser module and a small stdin/stdout entry script as read-only root-owned files and runs as UID/GID 1000:1000.
2. **No mounts.** Evidence bytes go over stdin; results come over stdout. The container has no bind mount, volume, Docker socket, `.env` file or host environment variables.
3. **Hard limits.** Docker runs with `--network none`, `--read-only`, a small `noexec,nosuid,nodev` tmpfs, `--cap-drop ALL`, `no-new-privileges:true`, `--cpus 0.5`, `--memory 128m`, `--memory-swap 128m`, `--pids-limit 32`, `--ulimit nofile=64:64` and a host wall-clock timeout of 5,000 ms (adjustable 500–30,000 ms).
4. **Host-side enforcement.** The API runner caps stdout at 16,384 bytes and stderr at 4,096 bytes, validates the JSON envelope and result hash, and on timeout or overflow kills the client and force-removes the container. Docker daemon or image failure returns `503 sandbox_unavailable`; timeout returns `504 analysis_timeout`; invalid output returns `500 sandbox_failed`.
5. **Container by default.** The parse route uses the container runner unless `AEGIS_SANDBOX_MODE=inprocess`, which stays only for local diagnostics. The store still re-checks investigation state, authorization, scope, evidence SHA-256 and size before sending a copy.
6. **Same parser.** The container imports the same `evidence-sandbox.js` parser module used by AEG-11, so deterministic output and bounds do not diverge.

## Consequences

- Evidence parsing does not trust the API process with untrusted bytes; the parser runs in a short-lived restricted container and the container is removed after each call.
- Local verification needs Docker and a built image (`npm run sandbox:build`). Unit tests use a fake Docker process and do not need Docker.
- The image contains a full Debian userland and the runner has no per-workspace concurrency cap yet. A smaller rootless image and concurrency budget are later hardening work.
- Binary parsing, malware execution and detonation remain out of scope.

## Alternatives rejected

- **Mount the workspace or evidence file.** Bind mounts widen host exposure and conflict with the "mount only required workspace / no secret mounts" rule. Stdin carries the bounded copy instead.
- **Run Docker from inside a container via the host socket.** Mounting `/var/run/docker.sock` gives full host control and is forbidden by PDF 04 §8. The API host invokes the Docker CLI; production should isolate that role on a dedicated host.
- **Use an egress allowlist proxy now.** No external enrichment is needed for deterministic parsing. `--network none` is the fail-closed baseline.

## Links

- `docs/architecture/aegis-container-sandbox.md`
- `services/aegis-sandbox/Dockerfile`
- `apps/api/src/aegis/container-sandbox.js`
