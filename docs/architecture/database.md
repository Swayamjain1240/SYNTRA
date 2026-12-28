# SYNTRA — Database Architecture and Data Management

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 1 / CORE-10, Phase 2 / GEN-04 and Phase 3 / AEG-02 |
| Source of truth | `docs/source/SYNTRA_04_Technical_Architecture_v1.1.pdf` §5, §6, §9, §11 |
| Related | ADR 0003, `infrastructure/database/README.md`, `docs/runbooks/backup-restore.md` |

## Data stores and their roles

| Store | Role | Durable source of truth? | Data |
|---|---|---|---|
| PostgreSQL 16 | Control-plane database | **Yes** | users, workspaces, memberships, workflow/task state, approvals, audit metadata |
| Redis 7 | Cache, short-lived coordination, queue state | No | TTL data; state must be rebuildable from PostgreSQL |
| Qdrant v1.21 | Vector store | No (rebuildable) | embeddings + required metadata filters (workspace, division, project/workflow, scope) |
| S3-compatible storage (Silo) | Object store | Yes for artifacts | uploads, generated artifacts, reports, evidence; private buckets |
| Logs / traces | Telemetry | No | structured, redacted, short retention |

## Logical relationships (PDF 04 §6)

```text
User --< Membership >-- Workspace
Workspace --< Projects / Investigations
Project / Investigation --< Workflow --< Task --< Agent Run --< Tool Execution
Workflow --< Approvals
Workflow --< Artifacts
Agent --< Capabilities / Model Policy / Tool Permissions
```

Every durable resource carries `workspace_id`. Division scope is `core`, `genesis` or `aegis` where a row belongs to one division.

## Tables in migration 0001 (control-plane foundation)

| Table | Purpose | Key rules |
|---|---|---|
| `schema_migrations` | Owned by the runner | `version` PK, `checksum` SHA-256, `applied_at` |
| `workspaces` | Tenant boundary | unique lower-case `slug`; `updated_at` trigger |
| `users` | Identity record | unique lower-case `email`; `status` active/disabled; `updated_at` trigger. Credentials and sessions are added in CORE-04 |
| `workspace_members` | User ↔ Workspace link | PK (`workspace_id`, `user_id`); cascades with workspace or user. Roles and `updated_at` are extended in migration 0003 |
| `audit_events` | Append-only audit trail | no UPDATE or DELETE (trigger raises `audit_events is append-only`); `workspace_id`/`actor_user_id` use `ON DELETE RESTRICT`; indexes on (workspace, time) and (actor, time) |

## Tables in migration 0002 (authentication and sessions)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `users` added columns | Credentials and login state | `password_hash` (Argon2id string, max 255), `password_changed_at`, `email_verified_at`, `last_login_at`, `failed_login_count` (>= 0), `locked_until` |
| `sessions` | One row per refresh token | `id` (= token `jti`), `user_id` (cascade), `family_id`, `refresh_token_hash` (unique, 64 hex SHA-256), `rotated_from_session_id`, `user_agent`, `created_at`, `last_used_at`, `expires_at`, `revoked_at`; indexes on (user_id, created_at), (family_id), (expires_at) |

Only the SHA-256 hash of a refresh token is stored, never the token. A family is one login chain; reuse of a revoked token revokes the family. Details: `docs/architecture/authentication.md`, ADR 0004.

## Tables changed in migration 0003 (workspaces and roles)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `workspace_members` added `updated_at` | Membership change time | trigger `workspace_members_set_updated_at`; default `now()` |
| `workspace_members` role check | SRS §5 role set | `owner`, `admin`, `developer`, `security_analyst`, `viewer`; old `member` rows become `developer` |
| `workspace_members_workspace_role_idx` | Role lookups by workspace | index on (`workspace_id`, `role`) |

Membership rules, permission matrix and endpoints: `docs/architecture/workspaces.md`, ADR 0005.

## Tables added in migration 0004 (agent registry)

| Table | Purpose | Key rules |
|---|---|---|
| `agents` | Workspace-scoped agent identity and lifecycle | `workspace_id` (cascade); unique (`workspace_id`, `slug`); `division` genesis/aegis; `lifecycle_state` draft/active/disabled/retired; `updated_at` trigger; indexes on (`workspace_id`, `division`, `lifecycle_state`) and (`workspace_id`, `created_at`, `id`) |
| `agent_versions` | Immutable version history and permission profiles | semver `version`; `contract_version` default `1.0`; JSONB `capabilities`/`model_policy`/`tool_permissions` with type checks; unique (`agent_id`, `version`); composite FK (`workspace_id`, `agent_id`) to `agents`; trigger rejects UPDATE |

Registry rules, permission matrix and endpoints: `docs/architecture/agent-registry.md`; contract schemas: `docs/architecture/agent-contracts.md`; ADR 0006.

## Tables added in migration 0005 (agent runtime and background jobs)

| Table | Purpose | Key rules |
|---|---|---|
| `agent_runs` | One agent execution record with contract task and result | `workspace_id` (cascade); `agent_id`; `agent_version_id`; composite FK (`workspace_id`, `agent_id`) to `agents` and (`workspace_id`, `agent_id`, `agent_version_id`) to `agent_versions`; unique (`workspace_id`, `idempotency_key`) where set; status `CREATED`/`ACTIVE`/`SUCCEEDED`/`FAILED`/`TIMED_OUT`/`CANCELLED`; JSONB `task` and nullable `result`; error code/message; correlation id; timestamps with `updated_at` trigger; indexes on (`workspace_id`, `agent_id`, `created_at DESC`, `id`) and (`workspace_id`, `status`) |
| `background_jobs` | Durable job queue with leases, retries and dead-letter | `workspace_id` (cascade); queue `core`/`genesis`/`aegis`; `job_type`; JSONB `payload`; status `pending`/`running`/`succeeded`/`failed`/`cancelled`/`dead_letter`; `attempts`, `max_attempts` 1–10, `run_at`, `lease_owner`, `lease_expires_at`, `last_error_code`; unique (`queue`, `idempotency_key`) where set; claim index (`queue`, `status`, `run_at`, `id`) and lease index (`status`, `lease_expires_at`) where running; timestamps with `updated_at` trigger |
| `agent_versions` constraint | Support composite run FK | Unique (`workspace_id`, `agent_id`, `id`) added in 0005; migration 0004 remains unchanged |

Run rules and endpoints: `docs/architecture/agent-runtime.md`; queue and worker rules: `docs/architecture/background-jobs.md`; ADR 0007.

## Tables added in migration 0006 (LLM usage ledger)

| Table | Purpose | Key rules |
|---|---|---|
| `llm_usage` | Append-only gateway usage records with workflow attribution (FR-16) | `workspace_id` (cascade); `workflow_id`, `task_id`, plain `run_id`/`agent_id`; `correlation_id`; `provider`, `model`, `task_class`; status `ok`/`failed`/`denied`; prompt/completion/total tokens with `tokens_estimated`; `latency_ms`; `estimated_cost_usd numeric(12,6)` with `cost_estimated`; `attempts` 0–10; `request_id`, `error_code`; `created_at`; indexes on (`workspace_id`, `created_at DESC`, `id DESC`), (`workspace_id`, `workflow_id`, `created_at DESC`), (`workspace_id`, `provider`, `model`); trigger `llm_usage_no_update` rejects UPDATE/DELETE (`llm_usage is append-only`). No prompt or response content is stored |

Usage rules, quota and endpoint: `docs/architecture/usage.md`; ADR 0008.

## Tables added in migration 0007 (workflows and scoped memory)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `workflows` | One orchestrated objective per division | `workspace_id` (cascade); division genesis/aegis; title 1–160; objective 1–4000; status check (9 states, PDF 03 §8); optional unique idempotency key per workspace; `correlation_id`; `max_parallel_tasks` 1–20; error fields; creator; timestamps with `updated_at` trigger |
| `workflow_tasks` | Ordered task nodes with agent and run link | composite FK `(workspace_id, workflow_id)` cascade; composite FK `(workspace_id, agent_id)` to `agents`; task key regex; position; objective; optional capability; `max_attempts` 1–10; `attempt_count`; status check (8 states); plain `run_id` uuid; result summary/error fields; ready/start/finish times; unique `(workflow_id, task_key)` |
| `workflow_task_dependencies` | DAG edges between tasks | PK `(task_id, depends_on_task_id)`; no self dependency; composite FKs to tasks and workflow |
| `workflow_approvals` | Durable plan approval gate | gate, JSONB scope, status PENDING/APPROVED/REJECTED, requester/decider, note <= 1000; one pending approval per workflow gate; trigger `workflow_approvals_final` makes a decision final |
| `workflow_checkpoints` | Append-only workflow state snapshots | sequence per workflow, label, JSONB state; trigger `workflow_checkpoints_no_update` rejects UPDATE/DELETE |
| `memory_records` | Workspace/division/workflow scoped memory | workspace FK cascade; division check; composite workflow FK cascade; key regex; kind fact/note/summary/reference; content 1–8000; JSONB metadata object; optional `expires_at`; unique nulls-not-distinct `(workspace_id, division, workflow_id, key)`; scope, workflow and expiry indexes |

Workflow and orchestrator rules: `docs/architecture/orchestrator.md`; memory rules: `docs/architecture/memory.md`; ADR 0009.

## Tables added in migration 0008 (Command Center, observability and notifications)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `command_requests` | One combined or single-division Command Center request (FR-03) | `workspace_id` (cascade); title 1–160; objective 1–4000; classification JSONB object (divisions, source, matched signals); status `DRAFT`, `AWAITING_APPROVAL`, `RUNNING`, `COMPLETED`, `FAILED`, `CANCELLED`; handoff JSONB object; `correlation_id`; optional unique idempotency key per workspace; error fields; creator; timestamps with `updated_at` trigger |
| `command_workflows` | Links a command to its division workflows | PK `(command_id, division)`; unique `(workspace_id, workflow_id)`; composite FKs to command and workflow with cascade |
| `command_approvals` | Durable `command_plan` and `aegis_handoff` gates | scope JSONB; PENDING/APPROVED/REJECTED; one pending approval per command and gate; trigger `command_approvals_final` makes a decision final |
| `notifications` | Per-user in-app notifications | workspace and user FKs cascade; kind regex; severity `info`/`warning`/`critical`; title 1–200; body <= 1000; JSONB payload object; optional dedupe key unique per `(workspace_id, user_id, dedupe_key)`; `read_at`; inbox and partial unread indexes |
| Correlation and audit indexes | Trace and audit read paths | Indexes on `(workspace_id, correlation_id)` for `workflows`, `agent_runs`, `background_jobs`, `llm_usage`; `(workspace_id, action, created_at DESC)` and `(workspace_id, division, created_at DESC)` on `audit_events` |

Command rules: `docs/architecture/command-center.md`; observability reads: `docs/architecture/observability.md`; notifications: `docs/architecture/notifications.md`; ADR 0010.

## Tables added in migration 0009 (GENESIS projects)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `genesis_projects` | GENESIS project record and configuration (FR-04) | `workspace_id` (cascade); name 1–120; objective 1–4000; JSONB `stack` and `constraints` arrays; status `DRAFT`, `CONFIGURED`, `ACTIVE`, `ARCHIVED`; `correlation_id`; optional unique idempotency key per workspace; creator; `configured_at`, `archived_at`, `updated_at` trigger; unique active name index on `(workspace_id, lower(name)) WHERE status <> 'ARCHIVED'`; created and status indexes |
| `workflows.project_id` | Project boundary on GENESIS work | nullable uuid; composite FK `(workspace_id, project_id)` to `genesis_projects (workspace_id, id)` with `ON DELETE SET NULL (project_id)`; check `project_id IS NULL OR division = 'genesis'`; partial index `(workspace_id, project_id)` |

Project rules: `docs/architecture/genesis-projects.md`; ADR 0011.

## Tables added in migration 0010 (GENESIS requirements)

| Table | Purpose | Key rules |
|---|---|---|
| `genesis_requirements` | Versioned per-project requirements with review decisions (FR-04, FR-10) | `workspace_id` (cascade) and `project_id` with composite FK to `genesis_projects (workspace_id, id)` cascade; `version` 1–100000 unique per project; status `DRAFT`, `IN_REVIEW`, `APPROVED`, `REJECTED`, `SUPERSEDED`; `analysis_mode` `deterministic`/`llm`; `derived_from_version` lower than `version`; `summary` 1–4000 and JSONB product brief/requirement lists; `correlation_id`; creator; `submitted_at`, `reviewed_by_user_id`, `reviewed_at`, `review_note` ≤ 1000; status-timestamp checks; unique partial `genesis_requirements_one_approved` on `(workspace_id, project_id) WHERE status = 'APPROVED'`; version and status indexes; trigger `genesis_requirements_guard` blocks content changes after draft, disallowed status transitions and changes after a final decision; `updated_at` trigger |

Requirement rules: `docs/architecture/genesis-requirements.md`; ADR 0013.

## Tables added in migration 0011 (GENESIS design proposals)

| Table | Purpose | Key rules |
|---|---|---|
| `genesis_designs` | Versioned per-project architecture and data model proposals with review decisions (PDF 03 §4 step 5) | `workspace_id` (cascade) and `project_id` with composite FK to `genesis_projects (workspace_id, id)` cascade; `requirement_id` with composite FK `(workspace_id, project_id, requirement_id)` to `genesis_requirements` cascade; `requirement_version`; `kind` (`architecture`, `database`); `version` unique per `(workspace_id, project_id, kind)`; status `DRAFT`, `IN_REVIEW`, `APPROVED`, `REJECTED`, `SUPERSEDED`; `analysis_mode`; `summary` 1–4000 and `proposal` JSONB object with role/mode checks against `kind` and `analysis_mode`; `correlation_id`; creator; `submitted_at`, review columns; status-timestamp checks; unique partial `genesis_designs_one_approved` on `(workspace_id, project_id, kind) WHERE status = 'APPROVED'`; version and status indexes; trigger `genesis_designs_guard` blocks content changes after draft, disallowed transitions and changes after a final decision; `updated_at` trigger. Migration 0011 also adds `UNIQUE (workspace_id, project_id, id)` to `genesis_requirements` as the link target |

Design rules: `docs/architecture/genesis-designs.md`; ADR 0014.

## Tables added in migration 0012 (AEGIS investigations)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `aegis_investigations` | AEGIS investigation record with owner, incident type and lifecycle (AEG-01, FR-05 foundation) | `workspace_id` (cascade); name 1–120; objective 1–4000; `incident_type` null or one of `incident`, `forensic`, `threat_intel`, `vulnerability`, `identity`, `malware`, `compliance`, `other`; status `DRAFT`, `CONFIGURED`, `ACTIVE`, `ARCHIVED`; `correlation_id`; optional unique idempotency key per workspace; creator (owner); `configured_at`, `archived_at`, `updated_at` trigger; unique active name index on `(workspace_id, lower(name)) WHERE status <> 'ARCHIVED'`; created and status indexes |
| `workflows.investigation_id` | Investigation boundary on AEGIS work | nullable uuid; composite FK `(workspace_id, investigation_id)` to `aegis_investigations (workspace_id, id)` with `ON DELETE SET NULL (investigation_id)`; check `investigation_id IS NULL OR division = 'aegis'`; partial index `(workspace_id, investigation_id)` |

Investigation rules: `docs/architecture/aegis-investigations.md`; ADR 0021. Authorization, scope and evidence were added in migration 0013 by AEG-02.

## Tables added in migration 0013 (AEGIS scope, authorization and evidence)

| Table / columns | Purpose | Key rules |
|---|---|---|
| `aegis_investigations` scope and authorization columns | Scope, exclusions, authorization and revocation (AEG-02, FR-05, FR-10) | `scope_assets` JSONB array at most 20; `scope_exclusions` JSONB array at most 20; `scope_time_from`/`scope_time_to` together with `from < to`; `scope_defined_at`, `scope_defined_by_user_id`; `authorization_authority` 1–200, `authorization_reference` 1–200, `authorized_by_user_id`, `authorized_at`; checks keep paired fields consistent; scope change clears authorization in application transaction |
| `aegis_evidence` | Immutable uploaded evidence with provenance and hash (AEG-02, FR-05, FR-11) | `workspace_id` cascade and composite FK `(workspace_id, investigation_id)` to `aegis_investigations` cascade; filename 1–200; kind in `log`, `telemetry`, `file`, `context`, `other`; source 1–300; `collected_at`, `ingested_at`; `sha256` 64 lowercase hex; `size_bytes` 1–12,288; `content bytea` with `octet_length(content) = size_bytes`; uploader, correlation id, created time; unique `(workspace_id, investigation_id, sha256)`; ingest index; trigger `aegis_evidence_immutable` rejects UPDATE |

Scope and evidence rules: `docs/architecture/aegis-scope-evidence.md`; ADR 0022. Evidence bytes are capped at 12,288 bytes and stored in PostgreSQL for this baseline; MinIO artifact storage and download are still open.

## Conventions

- Names: snake_case, plural table names, `_idx` / `_unique` suffixes for indexes.
- Keys: `uuid DEFAULT gen_random_uuid()`; join tables use a composite primary key.
- Time: `timestamptz NOT NULL DEFAULT now()`; mutable tables have `updated_at`.
- Text limits: use `CHECK (char_length(...) <= n)` so limits hold on every path.
- Enums: `CHECK` constraints; change them with a new migration.
- Ownership: `workspace_id uuid NOT NULL REFERENCES workspaces(id)` on workspace-owned tables; index starts with `workspace_id`.
- Audit: no secrets or tokens in `metadata`. Rows are never changed by the app. Purging old rows needs a separate, reviewed migration or script.
- No `DROP DATABASE`, no `TRUNCATE`, no literal credentials in migration files (checked by `verify:database`).

## Migration workflow

```bash
npm run db:status             # applied, pending and checksum drift
npm run db:migrate            # apply pending migrations (host process, DATABASE_URL_LOCAL)
npm run verify:database       # static checks (no database needed)
npm run test:integration:db   # live check; needs docker compose up -d
```

- Files: `infrastructure/database/migrations/NNNN_short_name.sql`, four-digit version, unique.
- Never edit a file that is already applied. Add a new migration.
- Inside a container, call `node packages/database/src/cli.js migrate --container` (uses `DATABASE_URL`).
- The runner takes the advisory lock `794001001`, so parallel runs wait for each other.
- A failed file rolls back its transaction and stops the run. Earlier files keep their records.

## Access from Node

```js
import { loadEnv } from '@syntra/shared-config';
import { createPool } from '@syntra/database';

loadEnv();
const pool = createPool({ env: process.env, target: 'local' });
const { rows } = await pool.query('SELECT id, name FROM workspaces WHERE slug = $1', [slug]);
await pool.end();
```

- Always use `$1, $2` parameters, never string concatenation.
- Scope every workspace-owned query with `workspace_id = $n`.
- Do not log `connectionString` or the URL. Use `describeDatabaseUrl()` or `redactUrl()`.
- The pool is bounded: `max 10`, 15 s statement timeout, 5 s connect timeout.

## Data management rules

- **No secrets in rows or logs.** Secrets stay in `.env` (ignored). Tokens and passwords are stored hashed (CORE-04).
- **Minimisation:** store only fields a workflow needs. Do not copy whole documents into audit metadata.
- **Retention:** exact retention periods and service objectives are an open decision in the SRS (`SYNTRA_01`). Until they are fixed, local data is kept, and no automatic delete runs. Audit history is restricted (`ON DELETE RESTRICT`), not silently removed.
- **Backups:** `bash infrastructure/scripts/db-backup.sh` writes a `pg_dump` file to gitignored `backups/`. Restore steps and test result: `docs/runbooks/backup-restore.md`.
- **Least privilege:** the local Compose user is the container superuser. A separate application role with limited rights is required before shared use (follow-up).
- **Isolation:** only loopback host ports. Object storage buckets are private. Qdrant has no API key locally; metadata filters per query are mandatory when Qdrant is used.
- **Cache rule:** nothing durable may exist only in Redis or Qdrant.

## Open items (non-blocking)

- Prisma/typed query layer decision remains open (ADR 0003).
- Least-privilege database role.
- Retention periods and purge procedure (needs SRS decision).
- Index and query review once domain tables exist (CORE-07+).
- Retention cleanup for old `agent_runs`, terminal `background_jobs` rows and append-only `llm_usage` rows.
- Semantics/vector memory in Qdrant (embeddings and metadata-filtered retrieval) and memory retention/purge.
- Retention cleanup for `command_requests`, `command_approvals` and `notifications` (all grow without automatic cleanup until the retention decision).
- Project- and investigation-scoped memory and artifacts: `workflows.project_id` and `workflows.investigation_id` exist, but `memory_records` and artifact storage are not automatically scoped from them yet.
- Backup scope for Qdrant and object storage (only PostgreSQL is covered now).
- Retention cleanup for `genesis_projects`, `genesis_requirements`, `genesis_designs` versions, `aegis_investigations` and `aegis_evidence` (all grow without automatic cleanup until the retention decision).
- Move AEGIS evidence bytes from PostgreSQL `bytea` (12 KiB cap) to the MinIO artifact service, with download permissions and a retention rule, when the artifact service exists.
