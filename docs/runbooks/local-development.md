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

The API binds to `127.0.0.1` only. It reads `.env` from the repository root. Routes: `/health`, `/`, `/api/auth/*`, `/api/workspaces/*` and `/api/workspaces/:workspaceId/agents/*`.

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

## Stop the API

Stop the server with `Ctrl+C` in its terminal. If you started it in the background, find the listener on port 4000 and stop that process.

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
npm run verify:env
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
