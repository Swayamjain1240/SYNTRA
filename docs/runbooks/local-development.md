# Local Development Runbook

## Requirements

- Node.js 22 or newer (`node -v`), npm 11 or newer.
- Python 3.12 or newer (`python --version`).
- Git Bash on Windows.

## First setup

```bash
# From the repository root
npm install                       # links workspaces, no network services needed
cp .env.example .env              # only if .env does not exist yet; then fill secrets
npm run verify:env                # confirms .env is ignored and not tracked
npm test                          # Node tests (contracts, database, shared-config, api)
python -m pip install -r services/ai-runtime/requirements.txt   # pinned FastAPI runtime deps
python -m unittest discover -s services/ai-runtime/tests -v
```

## Local data services (Docker)

```bash
docker compose up -d              # PostgreSQL, Redis, Qdrant, object storage (Silo), bucket init
docker compose ps                 # health status
docker compose down               # stop, keep named volumes
```

- Health endpoints from the host (default ports; use your `.env` values): PostgreSQL `localhost:5432`, Redis `localhost:6379`, Qdrant `http://localhost:6333/readyz`, object storage `http://localhost:9000/minio/health/live`, console `http://localhost:9001`.
- All ports bind to `127.0.0.1` only.
- Host ports come from `.env` keys `POSTGRES_PORT`, `REDIS_PORT`, `QDRANT_HTTP_PORT`, `QDRANT_GRPC_PORT`, `MINIO_PORT`, `MINIO_CONSOLE_PORT`. `.env.example` keeps the defaults.
- Port clash: a local PostgreSQL service or another Docker project can hold 5432 or 6379. Then `docker compose up -d` fails, or a service starts without a host port. Check with `netstat -ano`, set a free `*_PORT` in the local `.env` only, and run `docker compose up -d` again. For example: `POSTGRES_PORT=5434`, `REDIS_PORT=6380`.
- After start, `docker compose ps` must show `127.0.0.1:<port>->...` for all four services. A bare `6379/tcp` means the host port was not published.
- Inside containers use hostnames (`postgres`, `redis`, `qdrant`, `minio`). On the host use the `*_LOCAL` values.
- Details and the MinIO-to-Silo image note: `infrastructure/docker/README.md`, ADR 0002.
- Check the file without starting Docker: `bash infrastructure/scripts/verify-compose.sh`.
- Hardening: every service has `cpus` and `mem_limit`. Redis runs with `--maxmemory 256mb --maxmemory-policy noeviction`. All images are pinned by tag and `@sha256:` digest.

### Database layer (CORE-03)

```bash
npm run db:status             # applied, pending, checksum drift
npm run db:migrate            # apply pending SQL migrations in infrastructure/database/migrations
npm run verify:database       # static checks (no database needed)
npm run test:integration:db   # live test; rolls back its test rows
bash infrastructure/scripts/db-backup.sh
bash infrastructure/scripts/db-restore.sh backups/<file>.sql <empty_db>
```

- Local processes use `DATABASE_URL_LOCAL`. Inside a container use `DATABASE_URL` (CLI flag `--container`).
- Set the local URL ports to match `POSTGRES_PORT` / `REDIS_PORT`: local `.env` uses 5434 and 6380 on this PC.
- The CLI prints only `user@host:port/database`. Never print a URL with its password.
- Migration rules, schema and data policy: `docs/architecture/database.md`, ADR 0003.
- Backup and restore steps: `docs/runbooks/backup-restore.md`.

## Run the API

```bash
npm run db:migrate                # needs the Docker stack up; applies pending migrations
npm run api:start                 # http://127.0.0.1:4000/health
```

The API binds to `127.0.0.1` only. It reads `.env` from the repository root. Routes: `/health`, `/`, `/api/auth/*`, `/api/workspaces/*`, `/api/workspaces/:workspaceId/agents/*`, `/api/workspaces/:workspaceId/agents/:agentId/runs/*`, `/api/workspaces/:workspaceId/usage`, `/api/workspaces/:workspaceId/workflows/*`, `/api/workspaces/:workspaceId/memory`, `/api/workspaces/:workspaceId/commands/*`, `/api/workspaces/:workspaceId/notifications/*` and `/api/workspaces/:workspaceId/observability/*` `/api/workspaces/:workspaceId/genesis/projects/*`, `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements/*`, `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs/*` and `/api/workspaces/:workspaceId/genesis/roster/*`.

## Run the AI runtime and the worker (CORE-07)

```bash
# Terminal A: Python AI runtime on 127.0.0.1:8000
cd services/ai-runtime && python -m app.server

# Terminal B: background worker (serves genesis and aegis queues by default)
npm run worker:start
```

- The runtime needs `AI_RUNTIME_INTERNAL_TOKEN` in the root `.env`; it refuses to start without it. API and runtime share the same `.env`.
- The worker reads jobs from PostgreSQL and sends `POST /internal/agent-runs/execute` to `AI_RUNTIME_URL_LOCAL` (default `http://127.0.0.1:$AI_RUNTIME_PORT`). Without the worker, runs stay `CREATED` and jobs stay `pending`.
- Separate worker pools: `WORKER_QUEUES=genesis npm run worker:start` and `WORKER_QUEUES=aegis npm run worker:start`.
- Optional worker settings in `.env`: `JOB_MAX_ATTEMPTS=3`, `JOB_LEASE_SECONDS=180`, `JOB_RETRY_BASE_MS=1000`, `JOB_POLL_INTERVAL_MS=1000`, `WORKFLOW_RETRY_DELAY_MS=1000`. Keep `JOB_LEASE_SECONDS` above `EXECUTION_TIMEOUT_SECONDS` (default 120) for long runs.
- The worker also handles `workflow.tick` jobs: it reconciles task runs, retries failed tasks up to their attempt cap, dispatches ready tasks within `maxParallelTasks`, and schedules the next tick after each run finishes.
- Runtime endpoints: `GET /health` and `POST /internal/agent-runs/execute` (requires `x-internal-token`). Both processes bind `127.0.0.1` only. Never paste the internal token into logs or chat.

### Authentication (CORE-04)

```bash
npm run test:integration:auth     # live auth test; uses a scratch DB and drops it
```

- Endpoints: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/logout-all`.
- The access token (15 minutes) is in the JSON body; send it as `Authorization: Bearer <token>`.
- The refresh token (7 days) is in the `syntra_refresh` HttpOnly cookie with path `/api/auth`. It rotates on every `/refresh`.
- Use a cookie jar with curl: `-c cookies.txt` on login, `-b cookies.txt` on refresh and logout.
- Password policy: 12–128 characters. Five failed logins lock the account for 15 minutes.
- Reuse of an old refresh token revokes every session of that login chain. Log in again.
- Design, error codes and data model: `docs/architecture/authentication.md`, ADR 0004.
- Never paste real account cookies or tokens into logs or chat.

### Workspaces, memberships and roles (CORE-05)

```bash
npm run test:integration:workspaces   # live workspace test; uses a scratch DB and drops it
```

- Endpoints: `POST /api/workspaces`, `GET /api/workspaces`, `GET /api/workspaces/:id`, `PATCH /api/workspaces/:id`, `GET /api/workspaces/:id/members`, `POST /api/workspaces/:id/members`, `PATCH /api/workspaces/:id/members/:userId`, `DELETE /api/workspaces/:id/members/:userId`.
- Every route needs the Bearer access token. A non-member gets `404 workspace_not_found`.
- Roles: `owner`, `admin`, `developer`, `security_analyst`, `viewer`. The creator of a workspace is `owner`.
- Adding a member needs the email of an existing account. No email is sent (`SMTP_ENABLED=false`).
- Only owner and admin can change the workspace name or manage members. Only an owner can grant `owner` or `admin`.
- The last owner cannot be demoted or removed (`409 last_owner`). A member can remove their own membership to leave.
- Design, permission matrix and error codes: `docs/architecture/workspaces.md`, ADR 0005.

### Agent registry and contracts (CORE-06)

```bash
npm run test:integration:agents   # live registry test; uses a scratch DB and drops it
```

- Endpoints under `/api/workspaces/:workspaceId/agents`: `GET /`, `POST /`, `GET /:agentId`, `POST /:agentId/versions`, `PATCH /:agentId/status`.
- Every route needs a Bearer access token and workspace membership. All roles read the registry; only owner and admin manage agents.
- List filters: `?division=genesis|aegis` and `?lifecycleState=draft|active|disabled|retired`.
- Lifecycle states: `draft`, `active`, `disabled`, `retired`. Versions use semver (`1.0.0`) and cannot be changed after creation.
- Register request needs name, slug, division, role, version, capabilities, modelPolicy and toolPermissions. See `docs/architecture/agent-registry.md` for an example body.
- Contracts: `@syntra/contracts` version `1.0` provides `agent-task`, `agent-result` and `agent-permission-profile` schemas plus validators. Unit tests run with `npm test`.
- No agent executes code and no model or tool call is made in CORE-06. Runtime arrives in CORE-07.
- Design and error codes: `docs/architecture/agent-registry.md`, `docs/architecture/agent-contracts.md`, ADR 0006.

### Tool registry and execution broker (CORE-11)

```bash
npm run test:integration:tools   # live registry/broker test; uses scratch DB syntra_tools_test
npm run verify:tools             # static checks for the tool registry and broker
```

- Endpoints under `/api/workspaces/:workspaceId/tools`: `GET /`, `POST /`, `GET /:toolId`, `PATCH /:toolId/status`, `POST /:toolId/execute`, `GET /executions`, `GET /executions/:executionId`.
- Register body: `{ "name": "core.text.keywords", "description": "...", "division": "genesis", "handler": "core.text.keywords", "requiresApproval": false }` with optional limits `maxInputBytes`/`maxOutputBytes` (1–16384) and `timeoutMs` (1–5000). Tools start `draft`; activate with `PATCH .../status` `{ "lifecycleState": "active" }`.
- Built-in handler allowlist: `core.echo`, `core.text.keywords`, `core.text.summary` plus the ten P2-02 `genesis.project.*` handlers. Unknown handlers fail with `400 invalid_handler`. Core handlers call no shell, filesystem, network, provider or environment; project handlers send one bounded operation to the isolated project sandbox.
- Execute body: `{ "agentId": "<active agent uuid>", "input": { ... }, "correlationId": "optional", "workflowId": "optional", "taskId": "optional", "runId": "optional", "approvalId": "optional" }`.
- The broker checks role (`tools.execute`), managed division, active tool, active agent in the same division, the agent version `toolPermissions` deny then allow list, input size, context links, approval when `requiresApproval` is true, handler input, timeout and output size. See `docs/architecture/tools.md` for codes.
- A tool with `requiresApproval: true` needs `workflowId` and `approvalId` of an `APPROVED` workflow approval in the same workspace and division. The broker does not decide approvals.
- Raw input is not stored. `tool_executions` rows are append-only and list responses omit `output`; detail returns `output`. Audit rows never include tool input or output text.
- Tools are not executed by agents or the Python runtime yet. P2-02 project tools exist behind the broker, but no workflow calls them automatically; use synthetic data only.
- Project tools need `projectId` in the execute body. File write, terminal exec and Git commit must be registered with `requiresApproval: true` and need `workflowId` + `approvalId` of an `APPROVED` approval. Project file list/read, Git status/diff and test/static/dependency checks do not require approval.
- Project tools run in the short-lived `syntra-genesis-sandbox:local` container with `--network none` and one named project volume at `/workspace`. Build it with `npm run sandbox:genesis:build`; check policy with `npm run verify:genesis-tools`. Missing Docker or image returns `503 sandbox_unavailable`.
- To try it locally, run `npm run db:migrate` to apply migrations 0014 and 0019, start the API, register an active agent with the tool name in `toolPermissions.allow`, register and activate the tool, then call execute.
- Design and error codes: `docs/architecture/tools.md`, `docs/architecture/genesis-tools.md`, ADR 0032, ADR 0040.

### Workspace artifact service (CORE-12)

```bash
npm run test:integration:artifacts   # live artifact test; uses scratch DB syntra_artifacts_test
npm run verify:artifacts             # static checks for the artifact service
```

- Endpoints under `/api/workspaces/:workspaceId/artifacts`: `GET /`, `POST /`, `GET /:artifactId`, `GET /:artifactId/download`.
- Create body: `{ "division": "genesis", "kind": "report", "title": "...", "filename": "report.txt", "mediaType": "text/plain", "description": "...", "contentBase64": "..." }` with optional `sha256`, `correlationId`, `workflowId`, `taskId`, `agentId` and `runId`. Content is canonical base64 of 1–12,288 bytes; kinds are `code`, `report`, `document`, `evidence_ref` and `other`.
- Permissions: all roles list, inspect and download in readable divisions; owner/admin/developer/security_analyst create in a managed division; viewer is read-only.
- Links (`workflowId`, `taskId`, `agentId`, `runId`) must exist in the same workspace and division. List responses omit content; download returns the raw bytes with `content-disposition: attachment`.
- Artifacts are immutable and stored in PostgreSQL `bytea` for this baseline. No MinIO/S3 upload, automatic role-output capture, retention job or UI exists yet. Use synthetic content only.
- To try it locally, run `npm run db:migrate` to apply migration 0015, start the API, create an artifact, then inspect and download it.
- Design and error codes: `docs/architecture/artifacts.md`, ADR 0033.

### Workflow artifact capture (CORE-13)

```bash
npm run test:integration:capture   # live workflow tick capture test; uses scratch DB syntra_capture_test
```

- When the worker tick marks a task `SUCCEEDED`, it stores a JSON artifact `task-<taskKey>.json` with the run summary and structured output when it fits. When the workflow completes, it stores `workflow-<workflowId>.json` with task summaries.
- GENESIS task artifacts use kind `document`; AEGIS task artifacts and workflow reports use kind `report`. Content is capped at 12,288 bytes; large structured output is omitted with a `note`.
- Artifacts are visible through the CORE-12 artifact routes with the same role and division checks.
- Standalone runs do not create artifacts yet. Use synthetic content only.
- Design and rules: `docs/architecture/artifact-capture.md`, ADR 0034.

### Agent runtime and background jobs (CORE-07)

```bash
npm run test:integration:runtime   # live run/worker test; uses scratch DB syntra_runtime_test
npm run verify:runtime             # static checks for the runtime and worker
```

- Endpoints under `/api/workspaces/:workspaceId/agents/:agentId/runs`: `POST /`, `GET /`, `GET /:runId`, `POST /:runId/cancel`.
- Create body: `{ "task": <agent-task contract>, "idempotencyKey": "optional-key" }`. `task.workspaceId`, `task.agentId` and `task.division` must match the route and the active agent.
- Roles: owner, admin, developer and security_analyst can create and cancel runs (`agents.run`); all roles can list and read runs. Viewer gets `403 forbidden` on create/cancel.
- Only `active` agents run (`409 agent_not_active`). The same `idempotencyKey` in one workspace returns the existing run with `200`.
- Run states: `CREATED`, `ACTIVE`, `SUCCEEDED`, `FAILED`, `TIMED_OUT`, `CANCELLED`. List supports `?status=`.
- The worker retries transient failures up to `max_attempts` and dead-letters after that. A cancelled run is not executed, and a late result is discarded.
- The base executor makes no model, tool or shell call. Model access arrives in CORE-08; tools and sandboxes in later phases.
- Design, error codes and queue rules: `docs/architecture/agent-runtime.md`, `docs/architecture/background-jobs.md`, ADR 0007.

### LLM Gateway and usage (CORE-08)

```bash
npm run test:integration:usage   # live usage/quota test; uses scratch DB syntra_usage_test
npm run verify:llm               # static checks for gateway and usage rules
```

- The gateway is off by default (`LLM_ENABLED=false`). Runs keep using the base executor. No provider key is needed.
- To enable it for local experiments only: set `LLM_ENABLED=true`, `LLM_PROVIDER=bansos`, `LLM_BASE_URL=https://bansos.gratis/v1`, a model in `LLM_MODEL` or `LLM_TASK_CLASS_MODELS=planning=<model>`, and `LLM_API_KEY` in the root `.env`; then restart the Python runtime and worker. Never paste the key into chat, docs or logs.
- Agent versions need `modelPolicy.allowedProviders` to include the provider (for example `["bansos"]`). Empty or missing allowlists deny the call with `provider_not_allowed`.
- Optional limits in `.env`: `LLM_TIMEOUT_MS`, `LLM_MAX_RETRIES`, `LLM_MAX_CONCURRENT_REQUESTS`, `LLM_MAX_PROMPT_TOKENS`, `LLM_MAX_COMPLETION_TOKENS`, `LLM_RETRY_BASE_MS`, `LLM_COST_INPUT_PER_1K_USD`, `LLM_COST_OUTPUT_PER_1K_USD`, `LLM_WORKSPACE_DAILY_REQUEST_LIMIT`, `LLM_WORKFLOW_DAILY_REQUEST_LIMIT`.
- The experimental provider is untrusted. Use only synthetic data; never send secrets, private code, personal data or real AEGIS evidence. Redaction is best-effort only.
- Usage endpoint: `GET /api/workspaces/:workspaceId/usage` with a Bearer token; all workspace roles can read it. Optional query `?workflowId=&provider=&limit=` (limit 1–100). It returns summary, quota, byModel, byWorkflow and recent rows.
- Quota is enforced by the worker only when `LLM_ENABLED=true`: daily UTC request ceilings per workspace and workflow. A denial fails the run with `workspace_quota_exceeded` or `workflow_quota_exceeded` and does not call the runtime.
- `llm_usage` rows are append-only. No prompt or response text is stored.
- Design and error codes: `docs/architecture/llm-gateway.md`, `docs/architecture/usage.md`, ADR 0008.

### Orchestrator, workflows and memory (CORE-09)

```bash
npm run test:integration:workflows   # live workflow/memory test; uses scratch DB syntra_workflows_test
npm run verify:workflows             # static checks for orchestrator and memory
```

- Workflow endpoints under `/api/workspaces/:workspaceId/workflows`: `POST /`, `GET /`, `GET /:workflowId`, `POST /:workflowId/plan`, `POST /:workflowId/start`, `POST /:workflowId/approvals/:approvalId/decision`, `POST /:workflowId/pause`, `POST /:workflowId/resume`, `POST /:workflowId/cancel`.
- Create body needs `division` (`genesis` or `aegis`), `title`, `objective`; optional `maxParallelTasks` 1–20 and `idempotencyKey`. A workflow is `DRAFT` until planned.
- `POST .../plan` with `{}` uses the division template and creates a pending approval (`AWAITING_APPROVAL`). Approve with `{ "decision": "approved" }` to start, or send `"rejected"` to cancel. Pass `{ "requireApproval": false }` to plan to `PLANNED` and start with `POST .../start`. Custom `tasks` need `key`, `title`, and `capability` or `agentId`; dependencies and `maxAttempts` 1–10 are optional.
- Division roles: owner/admin manage both divisions; developer manages GENESIS only; security_analyst manages AEGIS only; viewer is read-only. Every member reads according to the division read policy in `docs/architecture/workspaces.md`.
- A workflow needs the worker and active agents in its division with the required capabilities; `no_eligible_agent` or `agent_not_eligible` means the plan cannot be assigned. Without a running worker, workflows stay `RUNNING` and jobs stay `pending`.
- Memory endpoints under `/api/workspaces/:workspaceId/memory`: `GET /?division=...` and `POST /`. Optional query `workflowId`, `kind`, `q`, `limit`. POST body: `{ division, key, content }` plus optional `workflowId`, `kind`, `metadata`, `expiresAt`.
- Memory scope: POST with `workflowId` is workflow-scoped; POST without it is division-shared. GET with `workflowId` returns workflow-scoped and division-shared rows; GET without it returns division-shared rows only. Expired rows are hidden. The engine injects up to five active rows into task inputs as `memory.<key>`.
- `WORKFLOW_RETRY_DELAY_MS` (default 1000) sets the retry delay for failed tasks. Failed tasks retry up to `maxAttempts`, then the workflow becomes `FAILED`.
- `409 workflow_not_plannable/startable/pausable/resumable/cancellable` means the workflow status does not allow that action. `409 approval_already_decided` means the approval decision was already saved.
- Design and error codes: `docs/architecture/orchestrator.md`, `docs/architecture/memory.md`, ADR 0009.

### Command Center, observability and notifications (CORE-10)

```bash
npm run test:integration:command-center   # live test; uses scratch DB syntra_command_center_test
npm run verify:command-center             # static checks for CORE-10
```

- Command endpoints under `/api/workspaces/:workspaceId/commands`: `POST /`, `GET /`, `GET /:commandId`, `POST /:commandId/plan`, `POST /:commandId/approvals/:approvalId/decision`.
- Create body: `{ title, objective }` plus optional `divisions` (`genesis`, `aegis` or both) and `idempotencyKey`. Without `divisions`, the classifier reads the objective; no signal defaults to `genesis`.
- A command that includes AEGIS needs a handoff at plan time: `{ "handoff": { "target": "...", "scope": "...", "artifactRefs": ["..."] } }`. GENESIS-only commands must not send a handoff (`400 invalid_handoff`).
- Planning creates one CORE-09 workflow per division (needs active agents with the division template capabilities) and puts the command in `AWAITING_APPROVAL`. Approve the `command_plan` gate and, for AEGIS, the `aegis_handoff` gate. A rejection cancels everything. When every gate is approved, the command and linked workflows become `RUNNING` and the worker picks up the tick jobs.
- Combined commands need owner/admin (manage both divisions); developer manages GENESIS only; security_analyst manages AEGIS only; viewer is read-only. A combined command is readable only by owner/admin/viewer.
- Read the command with `GET /:commandId`: it aggregates workflow status (becomes `COMPLETED`, `FAILED` or `CANCELLED` when all linked workflows are terminal) and lists consolidated `results` from succeeded task summaries.
- Observability endpoints under `/api/workspaces/:workspaceId/observability`: `GET /overview`, `GET /audit?action=&outcome=&division=&resourceType=&limit=`, `GET /traces/:correlationId`. All roles can read; results are scoped by readable division. Non-members get `404 workspace_not_found`.
- Notification endpoints under `/api/workspaces/:workspaceId/notifications`: `GET /` (optional `?status=unread|read&limit=`), `POST /:notificationId/read`, `POST /read-all`. Rows are per user; a foreign notification id returns `404 notification_not_found`.
- Notifications are generated for workflow/command approval waits, workflow/command completion or failure, and LLM daily request quota warning (80%) or exceeded (owner/admin only). They are deduplicated and in-app only; no email is sent.
- Without a running worker, an approved command stays `RUNNING` and its tick jobs stay `pending`; the observability overview shows the queue depth.
- Design and error codes: `docs/architecture/command-center.md`, `docs/architecture/observability.md`, `docs/architecture/notifications.md`, ADR 0010.

### GENESIS foundation and project management (GEN-01)

```bash
npm run test:integration:genesis   # live project test; uses scratch DB syntra_genesis_test
npm run verify:genesis             # static checks for GEN-01
```

- Project endpoints under `/api/workspaces/:workspaceId/genesis/projects`: `POST /`, `GET /`, `GET /:projectId`, `PATCH /:projectId`, `PUT /:projectId/configuration`, `POST /:projectId/activate`, `POST /:projectId/archive`.
- Create body: `{ "name": "Shop API", "objective": "Build a local-first shop API.", "idempotencyKey": "optional-key" }`. A project starts in `DRAFT`.
- Configure body: `{ "stack": ["Node.js", "PostgreSQL"], "constraints": ["No paid APIs"] }`. `stack` needs 1–20 items (1–80 characters); `constraints` allows 0–20 items (1–200 characters). Lists are trimmed and deduplicated; the project becomes `CONFIGURED`.
- Lifecycle: `DRAFT -> CONFIGURED -> ACTIVE -> ARCHIVED`. Configure before activate; only `ACTIVE` projects accept workflows. Archive works from `DRAFT`, `CONFIGURED` or `ACTIVE` and frees the name. Archived projects are read-only.
- Roles: owner/admin/developer manage GENESIS projects; viewer reads only; security_analyst is AEGIS-only and gets `403 forbidden`. Non-members get `404 workspace_not_found`.
- Workflow link: `POST /api/workspaces/:workspaceId/workflows` accepts an optional `projectId` for `division: "genesis"`. The project must exist (`404 project_not_found`) and be `ACTIVE` (`409 project_not_active`). A non-GENESIS workflow with `projectId` returns `400 invalid_project`. `GET /genesis/projects/:projectId` lists linked workflows.
- Active project names are unique per workspace (`409 project_name_taken`); archive frees the name.
- Requirements analysis, review and approval are later GENESIS subparts (GEN-02, GEN-03).
- Design and error codes: `docs/architecture/genesis-projects.md`, ADR 0011.

### GENESIS Product Manager and Business Analyst agents (GEN-02)

```bash
npm run test:integration:genesis-agents   # live role agent test; scratch DB syntra_gen02_test
npm run verify:genesis-agents             # static checks for GEN-02
```

- Roster endpoint: `POST /api/workspaces/:workspaceId/genesis/roster/install`. Body `{}` installs both roles; `{ "roles": ["product_manager"] }` installs a subset; other input returns `400 invalid_roles`. Response `{ roster: { roles, created, existing, agents } }` with `201` when an agent is created and `200` when all exist. Install is idempotent by slug and never changes existing agents.
- Roster permission: owner or admin only (needs `agents.manage`, `projects.manage` and GENESIS division management). Developer, viewer and security_analyst get `403 forbidden`; non-members get `404 workspace_not_found`. Audit action `genesis.roster_install`, `resource_type = "roster"`.
- Agents start in `draft`. Activate them: `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` with `{ "lifecycleState": "active" }`.
- Role tasks: plan GENESIS tasks with capabilities `product.analysis` (Product Manager) and `requirements.analysis` (Business Analyst), then start and run the worker. The task metadata carries `agentRole` and `agentSlug`; the Python runtime returns the product brief or requirements baseline.
- With `LLM_ENABLED=false` (default) the role output is a deterministic extractive baseline (`mode: deterministic`, `modelCalled: false`) built from the workflow objective and named inputs (`requirements.idea`, `project.stack`, `project.constraints`, `requirements.features`, `requirements.functional`, `requirements.non_functional`, `requirements.target_users`, `requirements.success_metrics`). Missing decisions become open or unresolved questions.
- The structured role output is in `metadata.structuredOutput = { schema, data }`; `outputs` has one JSON-named item (`product_brief` or `requirements_baseline`).
- With the gateway enabled, a non-JSON or schema-invalid answer fails the run with `invalid_role_output`; the model text is never copied into the result.
- Design and error codes: `docs/architecture/genesis-agents.md`, ADR 0012.

### GENESIS requirements analysis and approval (GEN-03)

```bash
npm run test:integration:genesis-requirements   # live requirements test; scratch DB syntra_gen03_test
npm run verify:genesis-requirements             # static checks for GEN-03
```

- Requirement endpoints under `/api/workspaces/:workspaceId/genesis/projects/:projectId/requirements`: `GET /` (optional `?status=`), `POST /analyze`, `GET /approved`, `GET /:requirementId`, `PATCH /:requirementId`, `POST /:requirementId/submit`, `POST /:requirementId/revise`, `POST /:requirementId/review`.
- States: `DRAFT -> IN_REVIEW -> APPROVED | REJECTED`; an approved draft can become new `DRAFT` versions through `revise`; approving a version supersedes the previous `APPROVED` version. Content is editable only in `DRAFT`; decisions are final.
- Analyze body: `{}` builds a deterministic baseline from the project objective, stack and constraints; `{ "productBrief": {...}, "requirementsBaseline": {...} }` accepts GEN-02 role outputs after contract validation. Each analyze call creates the next version in `DRAFT`.
- Draft edit body: any of `summary`, `functionalRequirements`, `nonFunctionalRequirements`, `constraints`, `assumptions`, `unresolvedQuestions`; the merged content must pass the requirements-baseline contract limits.
- Review body: `{ "decision": "approved" | "rejected", "note": "optional" }`. The response shows `reviewedByUserId`, `reviewedAt` and `reviewNote`; audit metadata records decision, version and superseded versions only.
- Roles: owner/admin/developer manage; viewer reads only (`403 forbidden` on writes); security_analyst `403 forbidden`; non-members `404 workspace_not_found`. Archived projects return `409 project_archived` on requirement writes.
- Design and error codes: `docs/architecture/genesis-requirements.md`, ADR 0013.

### GENESIS design proposals (GEN-04)

```bash
npm run test:integration:genesis-designs   # live design test; scratch DB syntra_gen04_test
npm run verify:genesis-designs             # static checks for GEN-04
```

- Design endpoints under `/api/workspaces/:workspaceId/genesis/projects/:projectId/designs`: `GET /` (optional `?kind=&status=`), `POST /`, `GET /approved` (optional `?kind=`), `GET /:designId`, `POST /:designId/submit`, `POST /:designId/review`.
- Kinds: `architecture` (System Architect, contract `architecture-proposal`) and `database` (Database Architect, contract `database-proposal`). Each kind has its own version sequence per project.
- Create body: `{ "kind": "architecture" | "database" }` builds a deterministic baseline from the project record and the current `APPROVED` requirements version; add `architectureProposal` or `databaseProposal` (matching the kind) to store a role output after contract validation. Without an approved requirements version the call returns `409 requirement_not_approved`.
- States: `DRAFT -> IN_REVIEW -> APPROVED | REJECTED`; approving a version supersedes the previous `APPROVED` version of the same kind. There is no draft edit or revise route yet; create a new version for changes.
- Review body: `{ "decision": "approved" | "rejected", "note": "optional" }`. Roles: owner/admin/developer manage; viewer reads only; security_analyst `403 forbidden`; non-members `404 workspace_not_found`. Archived projects return `409 project_archived` on design writes.
- Roster install now registers eleven agents by default (product manager, business analyst, system architect, database architect, frontend engineer, backend engineer, AI engineer, data engineer, DevOps engineer, cloud engineer, security engineer). Activate the architect agents before you plan GENESIS tasks with `architecture.design` or `database.design`.
- Design and error codes: `docs/architecture/genesis-designs.md`, ADR 0014.

### GENESIS frontend engineer (GEN-05)

```bash
npm run test:integration:genesis-agents   # live roster and role metadata test; also covers the frontend engineer
npm run verify:genesis-frontend           # static checks for GEN-05
```

- The `frontend-engineer` roster agent has capability `frontend.implementation` and contract `frontend-implementation`. Activate it with `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` before a GENESIS workflow task uses that capability.
- The deterministic baseline reads `frontend.routes` (`/path: purpose`), `frontend.components` (`Name: responsibility`), `frontend.files` (`path: purpose`), `frontend.api_calls` (`METHOD /path: purpose`), `frontend.tests`, `frontend.framework`, `project.stack` and the approved design summaries in `design.architecture` and `design.database` when they are passed as task inputs.
- The output is a reviewed file blueprint (routes, components, files, API calls, tests, assumptions, unresolved questions). It writes no files and stores no artifact.
- Frontend and error details: `docs/architecture/genesis-frontend.md`, ADR 0015.

### GENESIS backend engineer (GEN-06)

```bash
npm run test:integration:genesis-agents   # live roster and role metadata test; also covers the backend engineer
npm run verify:genesis-backend            # static checks for GEN-06
```

- The `backend-engineer` roster agent has capability `backend.implementation` and contract `backend-implementation`. Activate it with `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` before a GENESIS workflow task uses that capability.
- The deterministic baseline reads `backend.endpoints` (`METHOD /path: purpose`), `backend.modules` (`Name: responsibility`), `backend.files` (`path: purpose`), `backend.integrations`, `backend.tests`, `backend.runtime`, `project.stack`, the approved design summaries in `design.architecture` and `design.database`, and entity names in `design.entities` when they are passed as task inputs.
- The output is a reviewed blueprint (runtime, endpoints, modules, files, integrations, tests, assumptions, unresolved questions). It writes no files, runs no tests and stores no artifact.
- Backend and error details: `docs/architecture/genesis-backend.md`, ADR 0016.

### GENESIS AI and data engineers (GEN-07)

```bash
npm run test:integration:genesis-agents   # live roster and role metadata test; also covers the AI and data engineers
npm run verify:genesis-ai-data            # static checks for GEN-07
```

- The `ai-engineer` roster agent has capability `ai.integration` and contract `ai-integration`. The `data-engineer` roster agent has capability `data.pipeline` and contract `data-pipeline`. Activate them with `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` before a GENESIS workflow task uses those capabilities.
- The AI baseline reads `ai.features` and `ai.workflows` (`Name: purpose`), `ai.files` (`path: purpose`), `ai.tests`, `ai.model_access`, `project.stack`, design summaries and requirements when they are passed as task inputs. Model access defaults to `SYNTRA LLM Gateway` and all model calls stay behind the gateway.
- The data baseline reads `data.sources` and `data.destinations` (`Name: type: purpose`, or `Name: purpose` with type `Not decided`), `data.transformations` (`Name: purpose`), `data.files` (`path: purpose`), `data.tests`, `data.schedule`, `project.stack`, design summaries and requirements when they are passed as task inputs.
- Both outputs are reviewed blueprints (assumptions and unresolved questions included). They write no files, run no tests and store no artifact.
- AI and data details: `docs/architecture/genesis-ai-data.md`, ADR 0017.

### GENESIS DevOps, cloud and security engineers (GEN-08)

```bash
npm run test:integration:genesis-agents          # live roster and role metadata test; also covers the DevOps, cloud and security engineers
npm run verify:genesis-devops-cloud-security      # static checks for GEN-08
npm run verify:genesis-quality-docs               # static checks for GEN-09
npm run verify:genesis-planning-release           # static checks for GEN-10
```

- The `devops-engineer` roster agent has capability `devops.automation` and contract `devops-automation`. The `cloud-engineer` roster agent has capability `cloud.deployment` and contract `cloud-deployment`. The `security-engineer` roster agent has capability `security.review` and contract `security-review`. Activate them with `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` before a GENESIS workflow task uses those capabilities.
- The DevOps baseline reads `devops.pipelines` (`Name: trigger: purpose`), `devops.environments` (`Name: purpose`), `devops.checks`, `devops.files` (`path: purpose`), `devops.tests`, `devops.ci_system`, `project.stack`, design summaries and requirements when they are passed as task inputs. The CI system defaults to `GitHub Actions`.
- The cloud baseline reads `cloud.provider`, `cloud.components` (`Name: type: purpose`, or `Name: purpose` with type `Not decided`), `cloud.environments`, `cloud.steps` (`Name: purpose`), `cloud.files`, `cloud.tests`, `project.stack`, design summaries and requirements when they are passed as task inputs. The provider defaults to `Not decided` and deployment stays local-first.
- The security baseline reads `security.scope`, `security.findings` (`Title: severity: recommendation`; unknown severity becomes `unrated`), `security.controls`, `security.files`, `security.tests`, `project.stack`, design summaries and requirements when they are passed as task inputs.
- All three outputs are reviewed blueprints (assumptions and unresolved questions included). They write no files, run no builds or scans, create no cloud resources and store no artifact.
- DevOps, cloud and security details: `docs/architecture/genesis-devops-cloud-security.md`, ADR 0018.
- QA, performance, code review and documentation details: `docs/architecture/genesis-quality-docs.md`, ADR 0019.

### GENESIS planning gate, coordination, project and release roles (GEN-10)

```bash
npm run test:integration:genesis-agents          # live roster (eighteen roles), role metadata, planning gate and approved context test
npm run test:integration:workflows                # CORE-09 workflow behavior with the GEN-10 gate in place
npm run verify:genesis-planning-release           # static checks for GEN-10
```

- The `ceo-coordinator` roster agent has capability `coordination.escalation` and contract `coordination-brief`. The `project-manager` roster agent has capability `project.planning` and contract `project-plan`. The `release-manager` roster agent has capability `release.management` and contract `release-plan`. Activate them through `PATCH /api/workspaces/:workspaceId/agents/:agentId/status`.
- Project-linked GENESIS workflows need an `ACTIVE` project, an `APPROVED` requirements version and `APPROVED` architecture and database designs to plan, start or pass an approved plan decision. Plans fail with `409 requirement_not_approved` or `409 design_not_approved` until the records are approved. See `docs/architecture/genesis-planning-release.md`.
- Approved requirement and design data is loaded into `project.*`, `requirements.*` and `design.*` task inputs when a project workflow task is dispatched. Non-project GENESIS workflows keep CORE-09 behavior.
- GEN-10 details: `docs/architecture/genesis-planning-release.md`, ADR 0020.

### AEGIS foundation and investigation management (AEG-01)

```bash
npm run test:integration:aegis             # live investigation lifecycle, workflow boundary and audit test
npm run test:integration:workflows         # CORE-09 workflow behavior with the investigation link in place
npm run verify:aegis                       # static checks for AEG-01
```

- Routes under `/api/workspaces/:workspaceId/aegis/investigations`: create, list, detail, update, configuration, activate and archive. `security_analyst`, `owner` and `admin` manage; `viewer` reads; `developer` gets `403 forbidden`.
- Create body: `{ "name": "Suspicious login", "objective": "Investigate repeated failed logins." }`; optional `idempotencyKey` replays with `200`. Set the incident type with `PUT .../:investigationId/configuration` and body `{ "incidentType": "incident" }` (allowed: `incident`, `forensic`, `threat_intel`, `vulnerability`, `identity`, `malware`, `compliance`, `other`). Then `POST .../:investigationId/activate`.
- AEGIS workflow creation accepts `investigationId` for `division: "aegis"` and only when the investigation is `ACTIVE`. GENESIS workflows reject it with `400 invalid_investigation`; missing or other-workspace investigations get `404 investigation_not_found`; non-active investigations get `409 investigation_not_active`.
- AEG-01 alone stores no authorization, scope, exclusions, assets, time range or evidence. AEG-02 adds them below; do not treat an `ACTIVE` investigation as authorized until scope is set and authorization is granted.
- AEG-01 details: `docs/architecture/aegis-investigations.md`, ADR 0021.

### AEGIS authorization, scope and evidence ingestion (AEG-02)

```bash
npm run test:integration:aegis             # live lifecycle, workflow boundary, scope, authorization, evidence and gate test
npm run verify:aegis-scope                 # static checks for AEG-02
```

- `PUT /api/workspaces/:workspaceId/aegis/investigations/:investigationId/scope` with `{ "assets": ["auth-logs"], "timeRange": { "from": "2026-12-01T00:00:00Z", "to": "2026-12-02T00:00:00Z" }, "exclusions": ["Admin console"] }` in `DRAFT` or `CONFIGURED`. Scope locks after `ACTIVE` with `409 scope_locked`. A scope change clears authorization.
- `POST .../:investigationId/authorization` with `{ "confirmed": true, "authority": "Security Manager", "reference": "CASE-42" }` after scope is defined. `DELETE .../:investigationId/authorization` revokes it.
- `POST .../:investigationId/evidence` with `{ "filename": "auth.log", "kind": "log", "source": "auth-logs", "collectedAt": "2026-12-01T10:00:00Z", "contentBase64": "..." }` on an `ACTIVE` investigation with scope and authorization. Decoded content must be 1–12,288 bytes; optional `sha256` must match. Source must be a scope asset and `collectedAt` must be inside the scope time range. Duplicates return `409 evidence_duplicate`.
- Evidence list and detail routes return metadata only. No download, parser, sandbox or malware execution exists in AEG-02. Do not upload real evidence before the artifact and sandbox controls exist.
- Investigation-linked AEGIS workflows need `ACTIVE`, scope, authorization and evidence at plan, start, an approved plan decision and task dispatch (`409 scope_not_defined`, `409 authorization_required`, `409 evidence_required`). Command Center handoff may include an optional `investigationId` and is checked by the same gate.
- AEG-02 details: `docs/architecture/aegis-scope-evidence.md`, ADR 0022.

### AEGIS role agents (AEG-03 to AEG-09) and integration (AEG-10)

```bash
npm run test:integration:aegis-agents       # live roster, orchestration, gate and report test
npm run verify:aegis-agents                 # static checks for AEG-03 to AEG-10
```

- `POST /api/workspaces/:workspaceId/aegis/roster/install` with `{}` or `{ "roles": ["threat_intelligence_agent"] }` registers the fifteen AEGIS roles in `draft` state. Owner/admin only; repeat calls are idempotent (`200`, `created: []`). Activate agents with `PATCH /api/workspaces/:workspaceId/agents/:agentId/status` and `{ "lifecycleState": "active" }`. Existing earlier AEGIS agents are reported as existing and are not changed.
- The runtime chooses a role from task `metadata.agentRole` only inside the task division: `Threat Intelligence Agent`/`threat-intelligence-agent`, `OSINT Agent`/`osint-agent`, `Network Monitoring Agent`/`network-monitoring-agent`, `Log Analysis Agent`/`log-analysis-agent`, `Anomaly Detection Agent`/`anomaly-detection-agent`, `Vulnerability Analysis Agent`/`vulnerability-analysis-agent`, `Incident Investigator`/`incident-investigator`, `Digital Forensics Agent`/`digital-forensics-agent`, `Identity Security Agent`/`identity-security-agent`, `Malware Analysis Agent`/`malware-analysis-agent`, `Risk Assessment Agent`/`risk-assessment-agent`, `Compliance Agent`/`compliance-agent`, `Security Director`/`security-director`, `Evidence Verification Agent`/`evidence-verification-agent` and `Security Reporting Agent`/`security-reporting-agent` run for AEGIS tasks. Other roles or divisions use the base or generic LLM executor.
- With `LLM_ENABLED=false`, all fifteen roles return deterministic extractive outputs (`threat-intel-brief`, `osint-assessment`, `network-monitoring-report`, `log-analysis-report`, `anomaly-detection-report`, `vulnerability-analysis-report`, `incident-investigation-report`, `digital-forensics-report`, `identity-security-report`, `malware-analysis-report`, `risk-assessment-report`, `compliance-report`, `security-director-brief`, `evidence-verification-report`, `security-report`) with explicit limitations. No external provider, public-source collection, live network capture, log file parsing, statistical detection, vulnerability scan, active testing, evidence parsing, timeline reconstruction, forensic acquisition, identity provider query, access-log parsing, malware execution, detonation, sandbox execution, quantitative risk scoring, risk ranking, evidence parsing or mapping, control framework assessment, compliance audit, investigation orchestration, task assignment, escalation routing, evidence hashing or verification, report aggregation or publishing is performed. With the gateway enabled, the answer is schema-checked and invalid output fails safely.
- Role context ignores `evidence.*` inputs and no evidence content is placed in workflow task inputs. Do not put real evidence in other task inputs or enable a provider with real AEGIS evidence. Tool permissions deny shell, filesystem write and network; no tools execute yet.
- AEG-10 adds `POST .../:investigationId/orchestration` (fixed fifteen-role plan), the dispatch-time AEGIS gate, bounded investigation metadata in task inputs, optional Command Center `handoff.investigationId` linking and `GET .../:investigationId/report` (bounded aggregate of role outputs and evidence metadata only). No migration, evidence parsing, sandbox, active action or report publishing exists.
- AEG-03 details: `docs/architecture/aegis-agents.md`, ADR 0023. AEG-04 details: `docs/architecture/aegis-monitoring-log-agents.md`, ADR 0024. AEG-05 details: `docs/architecture/aegis-detection-vulnerability-agents.md`, ADR 0025. AEG-06 details: `docs/architecture/aegis-incident-forensics-agents.md`, ADR 0026. AEG-07 details: `docs/architecture/aegis-identity-malware-agents.md`, ADR 0027. AEG-08 details: `docs/architecture/aegis-risk-compliance-agents.md`, ADR 0028. AEG-09 details: `docs/architecture/aegis-director-verification-reporting-agents.md`, ADR 0029. AEG-10 details: `docs/architecture/aegis-orchestration-integration.md`, ADR 0030.
- AEG-11 adds `POST .../:investigationId/evidence/:evidenceId/parse` and `GET .../analyses`. The parse endpoint runs a bounded deterministic UTF-8 parser in an in-process sandbox baseline: 12,288-byte input, 500 lines, 30 events, 20 indicators, 12,288-byte output, 250 ms deadline, no filesystem/network/shell/model access. It requires `ACTIVE`, scope, authorization and a matching evidence SHA-256. The body must be `{}`. It returns `400 unsupported_evidence_format` for binary or malformed content and `504 analysis_timeout` on deadline overrun. Run migration 0016 first. This is not an OS or container sandbox and does not execute files. Details: `docs/architecture/aegis-evidence-analysis.md`, ADR 0036.
- AEG-11 checks: `npm run verify:aegis-analysis`, `npm run test:integration:aegis-analysis`.
- AEG-12 runs the AEG-11 parser in a short-lived Docker container by default. Run `npm run sandbox:build` once to build `syntra-aegis-sandbox:local` from the local `node:22-bookworm` image (no pull). Hardening: `--network none`, read-only root, tmpfs `/tmp` with `noexec`, `--cap-drop ALL`, `no-new-privileges`, non-root `1000:1000`, 0.5 CPU, 128 MB memory, 32 process limit, 64 open files, 5-second host timeout. No mounts, no host Docker socket, no env file; evidence is sent over stdin. Set `AEGIS_SANDBOX_MODE=inprocess` only for local diagnostics, or `AEGIS_SANDBOX_TIMEOUT_MS` (500–30,000). Errors: `503 sandbox_unavailable` if Docker or the image is missing, `504 analysis_timeout`, `500 sandbox_failed`. Checks: `npm run verify:aegis-sandbox`, `npm run test:integration:aegis-analysis`. Details: `docs/architecture/aegis-container-sandbox.md`, ADR 0037.

### Web frontend and observability (P10)

```bash
npm run web:dev                              # Vite dev server on http://127.0.0.1:5173, proxies /api to the API
npm run web:build                            # production bundle in ignored apps/web/dist
npm run verify:web                           # static frontend policy check
npm run test -w @syntra/web                  # web unit tests
```

- Start the API on `127.0.0.1:4000` (and the worker for workflows) before you use the web client. Open `http://127.0.0.1:5173`; use a local test account.
- The Vite dev server binds to `127.0.0.1` and proxies `/api` to `API_PUBLIC_URL` (default `http://127.0.0.1:4000`). This keeps the refresh cookie same-origin locally; no CORS headers are added yet. Do not bind it to `0.0.0.0`.
- `apps/web` routes: `#/workspaces`, `#/w/:workspaceId/dashboard`, `/commands`, `/genesis`, `/aegis`, `/monitoring`, `/notifications` and `/usage`. The access token stays in memory; refresh stays in the HttpOnly cookie. No secret is in the browser bundle.
- Do not paste real AEGIS evidence or secrets into the UI. Evidence upload is bounded to 12,288 bytes per file, metadata only on read, and no download exists. `LLM_ENABLED=false` remains the provider control.
- P10 details: `docs/architecture/web-frontend.md`, ADR 0031. Separate-origin CORS/CSRF, Socket.IO live push, report export, production hosting and full browser visual checks remain open.

## Stop the API

Stop the API (port 4000), the Python runtime (port 8000) and the worker (`npm run worker:start`) with `Ctrl+C` in their terminals. If you started one in the background, find the listener on the port and stop that process.

## How `.env` is loaded

| Process | Loader | Rule |
|---|---|---|
| Node (`apps/api`, tools) | `@syntra/shared-config` `loadEnv()` | Root = folder with `.env.example`; existing process env wins |
| Python (`services/ai-runtime`) | `app.env.load_env()` | Same rules, same root file |

- Docker Compose services use the hostnames in `.env` (`postgres`, `redis`, `qdrant`, `minio`, `ai-runtime`).
- Processes running directly on the host use the `*_LOCAL` values.
- `.env` is never passed to `apps/web` or any browser bundle.

## Checks before a commit

```bash
git status --short
git diff --check
npm test
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:env
npm run verify:runtime
npm run verify:llm
npm run verify:workflows
npm run verify:tools
npm run verify:artifacts
npm run verify:security
npm run verify:command-center
npm run verify:genesis
npm run verify:genesis-agents
npm run verify:genesis-requirements
npm run verify:genesis-designs
npm run verify:genesis-frontend
npm run verify:genesis-backend
npm run web:build
npm run verify:web
```

## Common problems

| Problem | Fix |
|---|---|
| `Missing .../.env` | Copy `.env.example` to `.env` and fill the values |
| `Missing required config keys` | Add the listed key names to `.env`; values stay out of chat |
| `Invalid .env line N` | That line needs `KEY=VALUE`; comments start with `#` |
| `Project root not found` | Run from inside the repo; root must keep `.env.example` |
| Port error on `docker compose up` | Another app holds the port. Run `netstat -ano` to find it. Set a free `*_PORT` value in the local `.env` and run `docker compose up -d` again |
| Service is healthy but has no host port | The host port was taken before start. `docker compose ps` shows only `6379/tcp`. Set a free `*_PORT` in the local `.env`, then recreate the service |
| `db:migrate` connects to the wrong server or port | `DATABASE_URL_LOCAL` in the local `.env` must use the same port as `POSTGRES_PORT` (5434 on this PC). The container URL `DATABASE_URL` uses `postgres:5432` |
| `db: Applied migration changed on disk` | An applied file was edited. Restore the file and add a new migration instead |
| `db: connection refused` on `db:migrate` | The stack is down. Run `docker compose up -d`, then check `docker compose ps` |
| `401 invalid_credentials` on login | Wrong email or password. After 5 failures the account is locked and returns `429 account_locked` with `Retry-After` |
| `401 invalid_token` on refresh | The refresh cookie is old, already rotated, revoked or expired. Log in again. Reuse of an old token revokes the whole login chain |
| `401 unauthorized` on `/api/auth/me` | Missing, expired or tampered access token, or the account is disabled. Log in again or refresh |
| Login fails while the database is down | The API returns `500 internal_error`. Start the stack (`docker compose up -d`), then retry |
| `404 workspace_not_found` on a workspace route | You are not a member of that workspace, or the workspace ID is wrong. A non-member and a missing workspace give the same response |
| `403 forbidden` on workspace or member change | Your role cannot do that action. Only owner and admin update a workspace or manage members |
| `409 last_owner` on demote or remove | A workspace must keep one owner. Add another owner first |
| `404 agent_not_found` on an agent route | The agent is not in that workspace, or the ID is wrong. A non-member gets `404 workspace_not_found` |
| `409 slug_taken` or `version_taken` on an agent | The agent slug already exists in the workspace, or that semver version already exists for the agent |
| `400 invalid_permission_profile` on an agent | Capabilities, modelPolicy or toolPermissions break the contract rules. Check the schema in `packages/contracts/schemas/v1/agent-permission-profile.schema.json` |
| `404 user_not_found` when adding a member | No account exists for that email. The user must register first |
| Run stays `CREATED` and job stays `pending` | The worker is not running. Start `npm run worker:start`; the Python runtime must answer on `AI_RUNTIME_URL_LOCAL` |
| `409 agent_not_active` on a run | The agent is not `active`. Set lifecycle state `active` with `PATCH .../agents/:agentId/status` |
| `409 no_eligible_agent` on workflow plan | No active agent in that division has the required capability. Register or activate an agent, or use an explicit compatible `agentId` |
| Workflow stays `RUNNING` and task stays `READY` | The worker is not running or has no free parallel slot. Start `npm run worker:start`; check `maxParallelTasks` and `background_jobs` |
| `409 memory_key_taken` on memory create | That key already exists in the same workspace, division and workflow scope. Use a new key |
| `403 forbidden` on workflow or memory | Your role cannot manage that division, or you asked for another division's scope. Check the division policy in `docs/architecture/workspaces.md` |
| `400 invalid_agent_task` or `task_mismatch` | The task breaks the v1.0 contract, or its `workspaceId`, `agentId` or `division` does not match the route and agent. See `packages/contracts/schemas/v1/agent-task.schema.json` |
| `500 internal_error` or `runtime_unavailable` in worker logs | The Python runtime is down or `AI_RUNTIME_INTERNAL_TOKEN` differs. Check both terminals share the same root `.env`; do not print the token |
| `401 unauthorized` from the Python runtime | The caller sent a missing or wrong `x-internal-token`. The token comes from `AI_RUNTIME_INTERNAL_TOKEN` in the root `.env` |
| Run is `FAILED` with `invalid_agent_result` or `result_mismatch` | The runtime returned output that breaks the result contract or mismatches the run ids. The job is dead-lettered; fix the runtime or executor |
| `provider_not_allowed` on a run | The agent version's `modelPolicy.allowedProviders` is empty or does not include `LLM_PROVIDER`. Add an agent version with the provider in the allowlist |
| Python runtime exits at start with a missing/invalid `LLM_*` key | With `LLM_ENABLED=true`, provider, base URL, model and `LLM_API_KEY` must be valid. The message names the key only; fix `.env` and restart. Set `LLM_ENABLED=false` to use the base executor |
| Run `FAILED` with `workspace_quota_exceeded` or `workflow_quota_exceeded` | Today's UTC request limit is reached. Raise `LLM_WORKSPACE_DAILY_REQUEST_LIMIT` / `LLM_WORKFLOW_DAILY_REQUEST_LIMIT` (0 = unlimited) or wait for the next UTC day |
| `provider_unavailable`, `provider_timeout` or `provider_rate_limited` in usage | The provider failed after bounded retries. Check provider status and limits; the run ended `FAILED` with safe error code and the attempt was recorded in `llm_usage` |
| `400 invalid_limit`, `invalid_provider` or `invalid_workflow_id` on the usage route | Query values are wrong: limit must be 1–100, provider a simple lower-case name, workflowId a UUID |
| `400 invalid_handoff` on command plan | An AEGIS command needs `handoff: { target, scope, artifactRefs? }`; a GENESIS-only command must not send one. Check field limits and unknown keys |
| `409 no_eligible_agent` on command plan | No active agent in one required division has the division template capabilities. Register or activate an agent there |
| `403 forbidden` on a combined command | Only owner/admin manage both divisions; a combined command is readable by owner/admin/viewer only. Developer and security_analyst read their division workflow directly |
| Command stays `RUNNING` and overview queue is not empty | The worker is not running. Start `npm run worker:start`; inspect `GET .../observability/overview` for `queue.pending` and `approvals` |
| `404 trace_not_found` on an observability trace | No readable workflow, run or job has that correlationId. Copy the `correlationId` from the command or workflow |
| `404 notification_not_found` on mark read | The notification belongs to another user, is not in that workspace, or the ID is wrong. A member only sees own notifications |
| `400 invalid_stack` on project configuration | Send a `stack` array with 1–20 non-empty strings (1–80 characters each). Strings are trimmed; no control characters |
| `409 project_not_active` when creating a workflow with `projectId` | The GENESIS project is not `ACTIVE`. Configure it, then call `POST .../genesis/projects/:projectId/activate` |
| `409 project_not_configurable` or `project_not_editable` | The project is `ACTIVE` or `ARCHIVED`. Only `DRAFT` and `CONFIGURED` projects can change |
| `409 project_name_taken` on project create or rename | Another non-archived project in the workspace has the same name (case-insensitive). Choose another name or archive the old project |
| `400 invalid_roles` on roster install | Send `{}` or `{ "roles": ["product_manager"] }` / `["business_analyst"]` with no duplicates. Unknown role keys are rejected |
| `403 forbidden` on roster install | Roster install needs owner or admin (it needs both `agents.manage` and `projects.manage` plus GENESIS division access) |
| `409 no_eligible_agent` on a GENESIS role workflow plan | Install the roster and activate the agents, or check that the task capability is `product.analysis` or `requirements.analysis` |
| Run `FAILED` with `invalid_role_output` | With the LLM gateway enabled, the model answer was not JSON or did not match the role schema. Check the prompt/model; no model text is stored. With `LLM_ENABLED=false` this error is not expected |
| `400 invalid_requirements` on requirement analyze or edit | Analyze accepts only `productBrief` and `requirementsBaseline` (contract-valid); edits accept only `summary`, `functionalRequirements`, `nonFunctionalRequirements`, `constraints`, `assumptions`, `unresolvedQuestions` and must pass the baseline contract limits |
| `400 invalid_review_decision` on requirement review | Send `{ "decision": "approved" | "rejected", "note": "optional" }`; the note is text up to 1000 characters without control characters |
| `409 requirement_not_editable`, `requirement_not_submittable`, `requirement_not_reviewable`, `requirement_not_revisable` | The version is not in the state for that action: edit/submit need `DRAFT`, review needs `IN_REVIEW`, revise needs `APPROVED` or `REJECTED`. Use `revise` to start a new draft from an approved or rejected version |
| `409 project_archived` on requirement writes | The project is `ARCHIVED`. Archived projects keep requirement history readable but take no new analysis, edits or decisions |
| `400 invalid_design_proposal` on design create | Send only `kind` and the matching `architectureProposal` or `databaseProposal` object that passes the GEN-04 contract, or send just `{ "kind": "..." }` for the deterministic baseline |
| `409 requirement_not_approved` on design create | The project has no `APPROVED` requirements version. Approve requirements first (GEN-03), then create the design |
| `409 design_not_submittable`, `design_not_reviewable` or `400 invalid_kind/invalid_status` | Submit needs `DRAFT`, review needs `IN_REVIEW`; `kind` is `architecture` or `database` and `status` is one of the design states. Use `submit` or `review` in the right order |
| `409 project_archived` on design writes | The project is `ARCHIVED`. Archived projects keep design history readable but take no new versions, submits or decisions |

## Phase 1 local MVP flows

Apply migration 0017 first: `npm run db:migrate`.

- **Account recovery and verification:** `POST /api/auth/verify-email/request` and `POST /api/auth/password/forgot` return a one-time local token when `SMTP_ENABLED=false`. Use `POST /api/auth/verify-email/confirm` with `{ "token": "..." }`, or `POST /api/auth/password/reset` with `{ "token": "...", "password": "..." }`. The web pages are `#/forgot`, `#/reset?token=...` and Settings (`#/settings`). If `SMTP_ENABLED=true` without an SMTP adapter, the routes fail closed with `503 email_delivery_unconfigured`.
- **Invitations:** an owner/admin creates an invitation with `POST /api/workspaces/:workspaceId/invitations` and gets `localToken`. The invited user logs in with the invited email, pastes the token on the Workspaces page, and accepts it with `POST /api/invitations/accept`. Tokens are hashed, expire after 7 days and are single use. Pending invitations are listed and can be revoked with `DELETE /api/workspaces/:workspaceId/invitations/:invitationId`.
- **Preferences:** `GET`/`PATCH /api/auth/preferences` stores the per-user compact preference.
- **Management UI:** workspace views `#/w/:id/members`, `#/w/:id/agents`, `#/w/:id/memory`, `#/w/:id/workflows` and global `#/settings` use the existing API with API-side permissions.
- **AEGIS evidence flow:** the AEGIS page can parse evidence, list analysis history, download verified bytes with `GET .../aegis/investigations/:investigationId/evidence/:evidenceId/download`, load the aggregate report including bounded analysis metadata, and export report JSON. "Create GENESIS rework draft" creates a DRAFT GENESIS workflow that still needs normal planning and approval.
- **Artifacts:** the Artifacts page supports manual upload and manager delete (`DELETE /api/workspaces/:workspaceId/artifacts/:artifactId`). Artifacts stay until an authorized manager deletes them. Deletion is audited with metadata only. See ADR 0038.
- **Checks:** `npm run test:integration:phase1` covers auth tokens, invitations, management surfaces and artifact delete. `npm run test:integration:aegis-analysis` covers parse, analysis history, evidence download and report analyses.

Phase 1 does not enable SMTP, Google OAuth, automatic artifact expiry, signed external sharing or active security action.
