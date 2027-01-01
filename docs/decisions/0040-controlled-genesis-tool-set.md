# ADR 0040 — Controlled GENESIS Tool Set and Project Sandbox

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2027-01-01 |
| Phase | Phase 2 / P2-02 |
| Source | `SYNTRA_01` FR-04, FR-09, FR-10, FR-17, NFR-01; `SYNTRA_04` §8, §9, §14; `docs/planning/REMAINING_WORK_PLAN.md` |

## Context

GENESIS needs project file, terminal, Git and check tools. PDF 04 §8 requires isolated, short-lived execution with CPU, memory, disk, process and wall-clock limits, non-root users, restricted network egress and no host socket or secret mounts. The existing CORE-11 tool broker already enforces identity, role, division, tool state, agent allowlist, limits, approval and audit. Its handlers are pure local text functions only.

## Decision

1. Add ten project-scoped GENESIS handlers behind the existing tool broker. No agent or route gets a direct shell, filesystem or Docker path.
2. Run every project operation in a short-lived Docker container from a minimal local image (`node:22-bookworm` plus two read-only scripts), non-root, read-only root, dropped capabilities, `--network none`, no host bind, no env file and no host socket. Mount one named volume per workspace/project at `/workspace`.
3. Enforce path boundaries inside the container with relative-path validation, component `lstat` checks and `realpath` checks. Enforce terminal command allowlist with `shell: false`.
4. Require `requiresApproval: true` at registration for file write, terminal exec and Git commit. Approval uses the existing approved workflow approval rule.
5. Add `tool_executions.project_id` (migration 0019) with workspace/project foreign key, GENESIS-only check and index. Return `projectId` in execution responses and add it to project tool audit metadata without content.
6. Keep sandbox configuration minimal and explicit: `GENESIS_SANDBOX_IMAGE` and `GENESIS_SANDBOX_TIMEOUT_MS`. Network is always `none`; no egress allowlist exists yet.

## Consequences

- Project tools inherit broker permissions, limits, correlation IDs and audit rows. Out-of-project paths and non-allowlisted commands are denied and audited.
- The API host still calls the Docker CLI, as with AEG-12. Missing Docker or image returns `503 sandbox_unavailable`. Production needs a dedicated sandbox host and smaller image.
- Named project volumes persist between calls; cleanup of unused volumes is an operational task for later retention work.
- Workflow and agent runtime integration, project bootstrap, artifact capture and UI display stay in P2-03.
- No per-workspace concurrency cap exists yet; add one in hardening.
