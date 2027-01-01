# SYNTRA — AEGIS Evidence Parser Container Sandbox Runner (AEG-12)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 3 / AEG-12 |
| Source of truth | `SYNTRA_01` FR-05, FR-09, FR-11, NFR-01, NFR-08, §8, §14; `SYNTRA_02` §4, §8, P7; `SYNTRA_03` §5 step 5; `SYNTRA_04` §8–§9, §12; ADR 0036, ADR 0037 |
| Code | `apps/api/src/aegis/container-sandbox.js`, `services/aegis-sandbox/Dockerfile`, `services/aegis-sandbox/entry.mjs`; `infrastructure/scripts/build-aegis-sandbox.sh`, `verify-aegis-sandbox.sh` |

## Scope confirmed from the plan and PDFs

- PDF 04 §8: agent and analysis work runs in isolated, short-lived environments. Apply CPU, memory, disk, process and wall-clock limits. Mount only the required workspace. Use non-root users. Restrict network egress by policy. Prevent host socket and secret mounts. Capture outputs. Destroy or recycle environments after execution.
- PDF 04 §8: AEGIS file and malware triage use dedicated isolated analysis environments. Uploaded evidence is untrusted. Preserve originals and analyze copies. Do not permit silent active scanning, containment or remediation.
- PDF 04 §9 and §12: sandbox tools and restrict network access; track sandbox resource use; logs must be redacted.
- PDF 02 §8: restrict sandbox shell access and outbound network access.
- AEG-11 delivered a bounded deterministic parser in an in-process boundary. Its review deferred OS or container isolation. AEG-12 runs that same parser in a short-lived Docker container by default.

## Container design

- **Image:** `syntra-aegis-sandbox:local`, built by `npm run sandbox:build`. The Dockerfile uses the local `node:22-bookworm` base image without pulling, copies only `evidence-sandbox.js` and `entry.mjs` as root-owned read-only files, sets no package install, and runs as `USER 1000:1000`.
- **No workspace or evidence mount:** the evidence copy is sent over container stdin. The container has no bind mount, no volume, no host Docker socket and no `.env` file.
- **Network egress policy:** `--network none`. No DNS, no outbound TCP/UDP and no host network.
- **Hard limits in `docker run`:**
  - `--cpus 0.5`
  - `--memory 128m` and `--memory-swap 128m`
  - `--pids-limit 32`
  - `--ulimit nofile=64:64`
  - `--read-only` root filesystem with a small `--tmpfs /tmp:rw,noexec,nosuid,nodev,size=8m`
  - `--cap-drop ALL`
  - `--security-opt no-new-privileges:true`
  - `--user 1000:1000`
- **Wall-clock limit:** host timeout `AEGIS_SANDBOX_TIMEOUT_MS` (default 5,000 ms, range 500–30,000). On timeout the host kills the Docker client, runs `docker rm -f <name>` for the short-lived container and returns `504 analysis_timeout`. The container parser also keeps its 250 ms internal deadline.
- **Lifecycle:** every call uses a unique container name, `--rm`, and `--stop-timeout 1`. A short-lived container is created for one evidence item and removed after exit. Output overflow also kills and force-removes it.
- **Output capture and validation:** host reads stdout with a 16,384-byte cap and stderr with a 4,096-byte cap (stderr is never returned to the caller). The JSON envelope must contain `format` in `json`/`log`/`text`, a result object within 12,288 bytes, matching `type` and `format`, integer line count and a SHA-256 of `JSON.stringify(result)` that matches the envelope `resultSha256`. Invalid output returns `500 sandbox_failed` or `503 sandbox_unavailable`.
- **Original evidence:** `store-analysis.js` re-checks readiness, authorization, SHA-256 and size, then passes a fresh copy to the runner. Nothing writes to `aegis_evidence`.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `AEGIS_SANDBOX_MODE` | `container` | `container` runs the Docker runner; `inprocess` uses the AEG-11 local parser for diagnostics only |
| `AEGIS_SANDBOX_IMAGE` | `syntra-aegis-sandbox:local` | Local image name |
| `AEGIS_SANDBOX_TIMEOUT_MS` | `5000` | Host wall-clock limit in milliseconds, clamped to 500–30,000 |

## HTTP behavior

The parse route is unchanged: `POST /api/workspaces/:workspaceId/aegis/investigations/:investigationId/evidence/:evidenceId/parse` with `{}` and Bearer auth.

| Condition | Error code | HTTP |
|---|---|---|
| Container image missing, Docker daemon unavailable or spawn fails | `sandbox_unavailable` | 503 |
| Host timeout, or container parser timeout | `analysis_timeout` | 504 |
| Non-zero exit without a safe parser error, malformed output, bad hash or output overflow | `sandbox_failed` | 500 |
| Container rejects binary, NUL, malformed UTF-8 or oversized input | `unsupported_evidence_format` | 400 |

## Tests and checks

```bash
npm run sandbox:build                 # build local image without pulling
npm test                              # unit tests; fake Docker process for runner tests
npm run test:integration:aegis-analysis # live scratch-DB test through container runner
npm run verify:aegis-sandbox          # static hardening checks
```

## Limits and deferred work

- The base image is `node:22-bookworm`, so it contains a full Debian userland. Root filesystem is read-only, capabilities are dropped, it runs as non-root and has no network, but a smaller distroless or rootless image would reduce attack surface further.
- The container parser still accepts only strict UTF-8 text up to 12,288 bytes. Binary files, archives, PCAP, memory images, malware execution and detonation are not implemented.
- Egress policy is `none` only. There is no allowlist-based egress proxy and no package download inside the sandbox.
- There is no per-workspace concurrency limit on container runs yet. Rate limits from CORE-14 apply at the HTTP layer, but the runner itself does not cap parallel containers.
- The runner needs the Docker CLI and daemon on the API host. In production this must move to a dedicated worker host with a restricted Docker interface and no database/secret env.
- Analysis results remain advisory and are not consumed by role agents, reports or the web UI yet.

Related: `docs/architecture/aegis-evidence-analysis.md`, `docs/security/SECURITY_BASELINE.md`, ADR 0036, ADR 0037.
