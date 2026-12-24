# SYNTRA — Architecture Overview

| Field | Value |
|---|---|
| Status | Baseline summary — Phase 1 / CORE-06 |
| Source of truth | `docs/source/SYNTRA_04_Technical_Architecture_v1.1.pdf` |
| Related docs | `docs/decisions/0001-repository-layout-and-environment.md` |

## Shape

SYNTRA is a **modular monolith control plane**. One shared control plane (SYNTRA CORE) coordinates two divisions:

- **GENESIS** — autonomous software engineering.
- **AEGIS** — defensive cybersecurity intelligence.

CORE is not a third specialist team. It owns auth, workspaces, roles, the agent registry, the orchestrator, the LLM gateway, memory, tools, approvals, artifacts, audit and observability.

## Runtime components

| Path | Role | Runtime | State |
|---|---|---|---|
| `apps/web` | Command Center frontend | React + Vite | Planned (P10) |
| `apps/api` | Application API | Node.js + Express | Health, auth, workspace and agent registry routes (CORE-06) |
| `services/ai-runtime` | Agent / AI runtime | Python + FastAPI | Skeleton only (`.env` loader) |
| `packages/contracts` | Versioned task/result/permission schemas (`@syntra/contracts`) | JS | Implemented (CORE-06) |
| `packages/shared-config` | Root `.env` loading and typed config | JS | Implemented |
| `packages/database` | PostgreSQL pool, SQL migration runner, safe URL helpers | JS + `pg` | Implemented (CORE-03) |

## Data stores (CORE-02)

Local stack in `docker-compose.yml`: PostgreSQL 16 (source of truth), Redis 7 (cache/jobs), Qdrant v1.21 (vectors), S3-compatible object storage behind the service name `minio` (image: Silo, see ADR 0002). Named volumes keep the data. All host ports bind to `127.0.0.1`. Images are digest-pinned and each service has CPU and memory limits.

PostgreSQL holds the control-plane schema: `workspaces`, `users` (with credentials), `workspace_members`, `audit_events` (append-only), `sessions` (refresh-token chains), `agents`, `agent_versions` and the runner-owned `schema_migrations`. Migrations are forward-only SQL files applied by the `@syntra/database` runner. See `docs/architecture/database.md` and ADR 0003.

Authentication runs in `apps/api` under `/api/auth`: Argon2id passwords, 15-minute JWT access tokens, and 7-day refresh tokens in an HttpOnly cookie with rotation and reuse detection. See `docs/architecture/authentication.md` and ADR 0004.

Workspaces run under `/api/workspaces`: authenticated users create workspaces and become `owner`; owner/admin roles manage members under the SRS §5 role set (`owner`, `admin`, `developer`, `security_analyst`, `viewer`). Every workspace query checks membership and a non-member gets `404 workspace_not_found`. See `docs/architecture/workspaces.md` and ADR 0005.

Agent registry runs under `/api/workspaces/:workspaceId/agents`: workspace members inspect agents, versions, lifecycle state and permission profiles; owner/admin roles register agents and add immutable semver versions. `@syntra/contracts` (`1.0`) holds versioned task, result and permission-profile schemas with a dependency-free validator. No agent runtime exists yet (CORE-07). See `docs/architecture/agent-registry.md`, `docs/architecture/agent-contracts.md` and ADR 0006.

## Source documents

The approved requirements, design and architecture are the four v1.1 PDFs in `docs/source/`. This file is a summary only. If the summary and a PDF disagree, the PDF wins and this file must be corrected.
