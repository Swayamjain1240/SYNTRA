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
npm test                          # Node tests (shared-config, api)
python -m unittest discover -s services/ai-runtime/tests -v
```

## Run the API skeleton

```bash
npm run api:start                 # http://127.0.0.1:4000/health
```

The API binds to `127.0.0.1` only. It reads `.env` from the repository root.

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
