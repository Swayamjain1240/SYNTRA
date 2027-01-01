# SYNTRA — Controlled GENESIS Tool Set (P2-02)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / P2-02 |
| Source of truth | `SYNTRA_01` FR-04, FR-09, FR-10, FR-17, NFR-01, NFR-05, NFR-08; `SYNTRA_04` §8, §9, §14; ADR 0040 |
| Code | `apps/api/src/tools/`, `apps/api/src/sandbox/`, `services/genesis-sandbox/`, migration `0019_genesis_project_tools.sql` |

## Purpose

P2-02 adds a controlled GENESIS project tool set behind the existing tool broker (CORE-11). Agents and users can list, read and write project files, run allowlisted terminal commands, use Git status/diff/commit, and run test, static and dependency checks. Every call still goes through the broker: role and division checks, active tool and agent, agent allowlist, input/output/time limits, project boundary, approval rule and audit row.

Project work runs only in a short-lived Docker container with no network, no host bind mount, no host socket, no secret mount, non-root user, read-only root and resource limits. The only persistent state is a named Docker volume per workspace and project, mounted at `/workspace` inside the container. The API host never reads or writes project files directly.

## Handler allowlist (project additions)

All project handlers are GENESIS-only and project-scoped. Registration with another division fails with `400 invalid_division`. Mutating and command handlers must be registered with `requiresApproval: true`; otherwise registration fails with `400 invalid_requires_approval`.

| Handler | Input schema | Approval | Sandbox action |
|---|---|---|---|
| `genesis.project.file.list` | `{ path? }` (default root) | No | `file.list`: bounded entries, skips `.git` and `node_modules` |
| `genesis.project.file.read` | `{ path }` | No | `file.read`: UTF-8 file, max 8,192 bytes |
| `genesis.project.file.write` | `{ path, content }` | Required | `file.write`: creates parent folders inside the project, max 8,192 bytes |
| `genesis.project.terminal.exec` | `{ command }` | Required | `terminal.exec`: allowlisted `node`, `npm`, `git`; no shell, no operators, max 200 chars and 20 args |
| `genesis.project.git.status` | `{}` | No | `git.status`: branch changes; initialises an empty repo if needed |
| `genesis.project.git.diff` | `{}` | No | `git.diff`: staged and unstaged diff, max 8,192 chars |
| `genesis.project.git.commit` | `{ message }` | Required | `git.commit`: stages all project files, commits, returns hash or `nothing_to_commit` |
| `genesis.project.check.test` | `{}` | No | `check.test`: runs `npm test` when `package.json` has a test script |
| `genesis.project.check.static` | `{}` | No | `check.static`: `node --check` on up to 50 JS/MJS/CJS files |
| `genesis.project.check.dependencies` | `{}` | No | `check.dependencies`: lists dependency names and lockfile presence, no network |

Core handlers `core.echo`, `core.text.keywords` and `core.text.summary` are unchanged. Unknown handler keys still fail with `400 invalid_handler`.

## Broker policy additions

The existing broker order stays in force (`docs/architecture/tools.md`). P2-02 adds these checks after the input-size check:

| Step | Check | Denial code (HTTP) | Status / audit |
|---|---|---|---|
| Project reference | Project-scoped handler needs `projectId` (UUID) in the execute request envelope | `invalid_project` (400) | `DENIED` / denied |
| Project boundary | Project must exist in the same workspace | `invalid_project` (400) | `DENIED` / denied |
| Project state | Archived projects reject tool calls | `project_archived` (409) | `DENIED` / denied |
| Path boundary | Sandbox path must stay inside `/workspace`; traversal, absolute paths, backslashes and symlinks are rejected | `path_outside_project` (403) or `invalid_input` (400) | `DENIED` / denied |
| Command allowlist | Terminal command must use an allowlisted executable and safe arguments; shell operators are rejected | `command_not_allowlisted` (403) | `DENIED` / denied |
| Sandbox errors | Sandbox missing/daemon unavailable; sandbox failure; sandbox timeout | `sandbox_unavailable` (503), `tool_failed` (500), `tool_timeout` (504) | `FAILED` or `TIMED_OUT` / error |
| Check limits | Oversized write/read, unknown check target, git failure | `file_too_large` (413), `check_unavailable` (409), `git_failed` (500) | `FAILED` / error |

Approval uses the existing rule: a `requiresApproval` tool needs `workflowId` and `approvalId` for an `APPROVED` approval in the same workspace, workflow and division. A missing or pending approval is refused with `approval_required` or `approval_not_approved`.

## Sandbox isolation (`services/genesis-sandbox/`, `apps/api/src/sandbox/`)

- Image: `syntra-genesis-sandbox:local` built from local `node:22-bookworm` with `--pull=false`. It copies only `project-ops.js` and `entry.mjs` as root-owned read-only files, creates `/workspace` owned by uid 1000 and runs as `USER 1000:1000`.
- Docker flags: `-i --rm`, `--network none`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`, `--read-only`, tmpfs `/tmp` (`noexec,nosuid,nodev`, 16m), `--user 1000:1000`, `--cpus 1`, `--memory 256m`, `--memory-swap 256m`, `--pids-limit 64`, `--ulimit nofile=128:128`, `--stop-timeout 1`, label `syntra.sandbox=genesis-project`.
- Mount: one named volume `syntra-project-<workspaceId>-<projectId>` mounted at `/workspace` with `--mount type=volume,...`. No host bind, no `--env`, no `--env-file`, no host socket, no privileged mode and no extra mount.
- Input: one JSON operation over stdin, max 32,768 bytes. Output: one JSON envelope over stdout with `resultSha256`; host validates the hash, JSON shape and 16,384-byte cap.
- Limits: host wall-clock timeout (default 5,000 ms, clamped 500–30,000 ms) kills the process and runs `docker rm -f`; inner operation timeout is aligned below the broker tool timeout; stdout overflow triggers kill and cleanup; stderr is capped at 4,096 bytes and never returned.
- Path rules inside the container: relative only, max 240 chars, no control characters, no backslash, no `..`, no empty/`.` segments; each existing path component is checked with `lstat` so symlinks fail closed; existing operations also verify `realpath` stays inside the root.
- Terminal: `spawnSync` with `shell: false`, minimal environment (`PATH`, `HOME=/tmp`, `LANG`, `LC_ALL`, `GIT_CONFIG_NOSYSTEM=1`), allowlisted executables, safe argument pattern, max output 8,192 chars per stream.
- Checks: `check.test` runs the project test script with `npm test --silent`; `check.static` runs `node --check` on at most 50 files; `check.dependencies` reads `package.json` and detects `package-lock.json`, `yarn.lock` or `pnpm-lock.yaml` without installs, audits or network.
- Git: local repository inside the project volume; commit uses local `user.name` and `user.email` (`syntra@local.invalid`); commit messages are trimmed, 1–200 chars, no control characters.

## Data model (migration 0019)

`tool_executions` gets a nullable `project_id` UUID with a composite foreign key `(workspace_id, project_id)` to `genesis_projects (workspace_id, id)` using `ON DELETE SET NULL (project_id)`, a check `project_id IS NULL OR division = 'genesis'` and a partial index `(workspace_id, project_id) WHERE project_id IS NOT NULL`. Existing core and AEGIS tool rows stay valid. The table remains append-only.

The execution response now includes `projectId`. Audit `tool.execute` metadata includes `projectId` only for project-scoped calls; input and output content are never stored in audit metadata, and raw input is not stored in execution rows.

## Configuration

```bash
GENESIS_SANDBOX_IMAGE=syntra-genesis-sandbox:local
GENESIS_SANDBOX_TIMEOUT_MS=5000
```

No provider key or network setting exists for this sandbox. Network is always `none`.

## Checks

```bash
npm run sandbox:genesis:build      # builds syntra-genesis-sandbox:local offline from node:22-bookworm
node --test apps/api/test/genesis-sandbox.test.js apps/api/test/project-ops.test.js apps/api/test/project-tools.test.js
npm run test:integration:tools     # scratch DB; also covers project tools, approval, project_id and audit
npm run verify:genesis-tools       # static checks
```

## Deferred and limits

- No workflow or agent runtime calls these tools automatically yet; P2-03 wires the GENESIS delivery flow. Calls use the existing tool execute route.
- No project workspace bootstrap or source export yet; P2-03 creates the project workspace copy and captures files as artifacts.
- No per-workspace container concurrency cap, no dedicated sandbox host and no smaller rootless image yet; these are tracked hardening items.
- Terminal commands can still run allowed executables with allowed arguments. The command allowlist is deliberately small; expand it only with review.
- No network, install, publish, deploy or cloud mutation is allowed. No real credentials are mounted.
- No UI for project tool calls exists yet; reads use the tool execution API.
