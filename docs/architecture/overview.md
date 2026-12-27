# SYNTRA — Architecture Overview

| Field | Value |
|---|---|
| Status | Baseline summary — Phase 1 / CORE-10 and Phase 2 / GEN-08 |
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
| `apps/api` | Application API | Node.js + Express | Health, auth, workspace, agent registry, run, usage, workflow, memory, command, GENESIS project, roster, requirements and design routes, notification and observability routes; background job worker with workflow ticks and notifications (CORE-10, GEN-01, GEN-02, GEN-03, GEN-04) |
| `services/ai-runtime` | Agent / AI runtime | Python + FastAPI | Contract checks, base executor, GENESIS Product Manager, Business Analyst, System Architect, Database Architect, Frontend Engineer, Backend Engineer, AI Engineer, Data Engineer, DevOps Engineer, Cloud Engineer and Security Engineer role agents, and LLM Gateway with provider adapter (CORE-08, GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08); no tool call yet |
| `packages/contracts` | Versioned task/result/permission/role-output schemas (`@syntra/contracts`) | JS | Implemented (CORE-06, GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08); enforced at runtime by API, worker and Python runtime (CORE-07) |
| `packages/shared-config` | Root `.env` loading and typed config | JS | Implemented |
| `packages/database` | PostgreSQL pool, SQL migration runner, safe URL helpers | JS + `pg` | Implemented (CORE-03) |

## Data stores (CORE-02)

Local stack in `docker-compose.yml`: PostgreSQL 16 (source of truth), Redis 7 (cache/jobs), Qdrant v1.21 (vectors), S3-compatible object storage behind the service name `minio` (image: Silo, see ADR 0002). Named volumes keep the data. All host ports bind to `127.0.0.1`. Images are digest-pinned and each service has CPU and memory limits.

PostgreSQL holds the control-plane schema: `workspaces`, `users` (with credentials), `workspace_members`, `audit_events` (append-only), `sessions` (refresh-token chains), `agents`, `agent_versions`, `agent_runs`, `background_jobs`, `llm_usage` (append-only), workflows, workflow tasks, dependencies, approvals, checkpoints, scoped memory records, command center records, notifications, GENESIS projects, requirements and designs, and the runner-owned `schema_migrations`. Migrations are forward-only SQL files applied by the `@syntra/database` runner. See `docs/architecture/database.md` and ADR 0003.

Authentication runs in `apps/api` under `/api/auth`: Argon2id passwords, 15-minute JWT access tokens, and 7-day refresh tokens in an HttpOnly cookie with rotation and reuse detection. See `docs/architecture/authentication.md` and ADR 0004.

Workspaces run under `/api/workspaces`: authenticated users create workspaces and become `owner`; owner/admin roles manage members under the SRS §5 role set (`owner`, `admin`, `developer`, `security_analyst`, `viewer`). Every workspace query checks membership and a non-member gets `404 workspace_not_found`. See `docs/architecture/workspaces.md` and ADR 0005.

Agent registry runs under `/api/workspaces/:workspaceId/agents`: workspace members inspect agents, versions, lifecycle state and permission profiles; owner/admin roles register agents and add immutable semver versions. `@syntra/contracts` (`1.0`) holds versioned task, result and permission-profile schemas with a dependency-free validator. See `docs/architecture/agent-registry.md`, `docs/architecture/agent-contracts.md` and ADR 0006.

Agent runtime runs under `/api/workspaces/:workspaceId/agents/:agentId/runs`: owner, admin, developer and security_analyst create and cancel runs; all roles read them. A run stores a contract-validated task and a durable background job in PostgreSQL. The Node worker claims jobs with leases, calls the Python FastAPI runtime with an internal token, validates the result contract again, retries with backoff and dead-letters after the attempt cap. Runs follow `CREATED → ACTIVE → SUCCEEDED / FAILED / TIMED_OUT / CANCELLED`. With the gateway disabled, the base executor makes no model, tool or shell call. See `docs/architecture/agent-runtime.md`, `docs/architecture/background-jobs.md` and ADR 0007.

LLM Gateway runs inside `services/ai-runtime/app/llm`: `LLM_ENABLED=false` by default keeps the base executor; when enabled, the worker sends the run's `modelPolicy`, the gateway enforces the provider allowlist, model choice, redaction, hard token ceilings, timeouts, concurrency and bounded retries, and returns normalized usage. The worker records usage in the append-only `llm_usage` table, checks workspace/workflow daily request quotas when the gateway is enabled, and the API exposes `GET /api/workspaces/:workspaceId/usage` under the new `usage.read` permission (all roles). No other module calls a provider. See `docs/architecture/llm-gateway.md`, `docs/architecture/usage.md` and ADR 0008.

Central orchestrator runs under `/api/workspaces/:workspaceId/workflows`: a deterministic planner decomposes an objective into a task DAG (`genesis` and `aegis` templates or custom tasks), selects active agents in the workflow division by capability, stores the plan and an optional approval gate, and starts durable work. The existing worker handles `workflow.tick` jobs: it locks the workflow row, reconciles task runs, retries failed tasks up to `max_attempts`, dispatches ready tasks up to `max_parallel_tasks` as contract-validated agent runs, and records append-only checkpoints. Run completion schedules the next tick. `docs/architecture/orchestrator.md` and ADR 0009 hold the rules.

Scoped memory runs under `/api/workspaces/:workspaceId/memory`: records are scoped by workspace, division and optional workflow, reads filter by the caller's division role, expired rows are hidden, and the engine injects up to five scoped records into task inputs as `memory.<key>`. Search is keyword based in PostgreSQL; Qdrant vector retrieval is deferred. See `docs/architecture/memory.md` and ADR 0009.

Command Center runs under `/api/workspaces/:workspaceId/commands`: a deterministic classifier maps an objective to `genesis`, `aegis` or both; planning creates one linked CORE-09 workflow per division with a shared correlation id; AEGIS needs an explicit handoff (`target`, `scope`, `artifactRefs`) whose approval gate sits beside the plan gate. AEGIS workflow objectives contain only the approved handoff data. All gates must be approved before linked workflows start; read-time aggregation produces the command status and consolidated task summaries. See `docs/architecture/command-center.md` and ADR 0010.

Observability runs under `/api/workspaces/:workspaceId/observability`: an overview of workflow, task, run, queue, approval, notification, usage and API request state; an audit query with filters; and correlation traces across workflows, tasks, runs, jobs and usage. All views are read-only and scoped by readable division. See `docs/architecture/observability.md`.

In-app notifications run under `/api/workspaces/:workspaceId/notifications`: per-user deduplicated records for approval waits, workflow and command outcomes, and quota warning/exceeded events. Delivery is in-app only; no email or webhook exists. See `docs/architecture/notifications.md`.

GENESIS foundation (GEN-01) runs under `/api/workspaces/:workspaceId/genesis/projects`: project create, list, read, update, stack/constraint configuration and the `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED` lifecycle, with GENESIS-only division permissions. A GENESIS workflow can attach to one `ACTIVE` project.

GENESIS role agents (GEN-02, GEN-04, GEN-05, GEN-06, GEN-07, GEN-08): `POST /api/workspaces/:workspaceId/genesis/roster/install` registers the Product Manager (`product.analysis`), Business Analyst (`requirements.analysis`), System Architect (`architecture.design`), Database Architect (`database.design`), Frontend Engineer (`frontend.implementation`), Backend Engineer (`backend.implementation`), AI Engineer (`ai.integration`), Data Engineer (`data.pipeline`), DevOps Engineer (`devops.automation`), Cloud Engineer (`cloud.deployment`) and Security Engineer (`security.review`) agents, idempotent by slug. The workflow engine passes `agentRole` and `agentSlug` in task metadata; the Python runtime routes GENESIS tasks with a recognized role to an extractive deterministic baseline (default) or to a schema-checked LLM call through the gateway when enabled. Role outputs use the `product-brief`, `requirements-baseline`, `architecture-proposal`, `database-proposal`, `frontend-implementation`, `backend-implementation`, `ai-integration`, `data-pipeline`, `devops-automation`, `cloud-deployment` and `security-review` contracts and stay in `metadata.structuredOutput`. See `docs/architecture/genesis-agents.md`, `docs/architecture/genesis-frontend.md`, `docs/architecture/genesis-backend.md`, `docs/architecture/genesis-ai-data.md`, `docs/architecture/genesis-devops-cloud-security.md`, `docs/architecture/genesis-projects.md`, ADR 0011, ADR 0012, ADR 0014, ADR 0015, ADR 0016, ADR 0017 and ADR 0018.

GENESIS requirements (GEN-03) run under `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements`: analyze creates a new `DRAFT` version from the project record or from GEN-02 role outputs (contract-checked), draft content is editable, `submit` moves it to `IN_REVIEW`, `review` records `approved` or `rejected` with actor and timestamp, `revise` copies an `APPROVED` or `REJECTED` version into a new `DRAFT`, and a new approval supersedes the previous approved version. One `APPROVED` version exists per project, and database triggers keep content and decisions immutable outside the allowed transitions. See `docs/architecture/genesis-requirements.md` and ADR 0013.

GENESIS design proposals (GEN-04) run under `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs`: create a `DRAFT` version per project and kind (`architecture` or `database`) from the current `APPROVED` requirements version or from a GEN-04 role output (contract-checked), `submit` moves it to `IN_REVIEW`, `review` records `approved` or `rejected` with actor and timestamp, and a new approval supersedes the previous approved version of the same kind. One `APPROVED` version exists per kind, and database triggers keep content and decisions immutable outside the allowed transitions. See `docs/architecture/genesis-designs.md` and ADR 0014.

GENESIS frontend engineer (GEN-05): the `frontend_engineer` role reads requirements, project stack, `frontend.*` inputs and approved design summaries (`design.architecture`, `design.database`) when supplied as task inputs. Its deterministic baseline returns a schema-checked `frontend-implementation` plan: framework, routes, components, files, API calls, tests, assumptions and unresolved questions. Relative file paths reject `..` segments in JS and Python. No file is written; artifact storage and real code execution are not built. See `docs/architecture/genesis-frontend.md` and ADR 0015.

GENESIS backend engineer (GEN-06): the `backend_engineer` role reads requirements, project stack, `backend.*` inputs, approved design summaries (`design.architecture`, `design.database`) and approved data entities (`design.entities`) when supplied as task inputs. Its deterministic baseline returns a schema-checked `backend-implementation` plan: runtime, endpoints, modules, files, integrations, tests, assumptions and unresolved questions. Relative module and file paths reject `..` segments in JS and Python. No file is written and no test runs; artifact storage and real code execution are not built. See `docs/architecture/genesis-backend.md` and ADR 0016.

GENESIS AI and data engineers (GEN-07): the `ai_engineer` role reads `ai.*` inputs and the `data_engineer` role reads `data.*` inputs, with requirements, project stack and approved design summaries when supplied as task inputs. Their deterministic baselines return schema-checked `ai-integration` (model access, features, workflows, guardrails, files, tests, assumptions, unresolved questions) and `data-pipeline` (schedule, sources, transformations, destinations, files, tests, assumptions, unresolved questions) plans. Relative file paths reject `..` segments in JS and Python. No file is written and no test runs; every model call in an AI plan goes through the LLM Gateway. See `docs/architecture/genesis-ai-data.md` and ADR 0017.

GENESIS DevOps, cloud and security engineers (GEN-08): the `devops_engineer` role reads `devops.*` inputs, the `cloud_engineer` role reads `cloud.*` inputs and the `security_engineer` role reads `security.*` inputs, with requirements, project stack and approved design summaries when supplied as task inputs. Their deterministic baselines return schema-checked `devops-automation` (CI system, pipelines, environments, checks, files, tests, assumptions, unresolved questions), `cloud-deployment` (provider, components, environments, deployment steps, files, tests, assumptions, unresolved questions) and `security-review` (review scope, findings, controls, files, tests, assumptions, unresolved questions) plans. Relative file paths reject `..` segments in JS and Python. Cloud stays local-first unless a provider is named; no CI job, cloud change or scan runs. See `docs/architecture/genesis-devops-cloud-security.md` and ADR 0018.

## Source documents

The approved requirements, design and architecture are the four v1.1 PDFs in `docs/source/`. This file is a summary only. If the summary and a PDF disagree, the PDF wins and this file must be corrected.
