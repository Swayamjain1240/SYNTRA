# SYNTRA AI Runtime

Python + FastAPI agent runtime (CORE-07).

## Contents

- `app/env.py` — stdlib loader for the root `.env` (same rules as `@syntra/shared-config`).
- `app/config.py` — typed frozen config and required secret reader; errors name keys only.
- `app/contracts.py` — task/result validation against `packages/contracts/schemas/v1/`.
- `app/runtime.py` — base executor and result validation. No model, tool or shell call.
- `app/main.py` — FastAPI app: `GET /health`, `POST /internal/agent-runs/execute`.
- `app/server.py` — entry point; binds `127.0.0.1:$AI_RUNTIME_PORT`.
- `requirements.txt` — pinned dependencies.
- `tests/` — unit tests for env, config, contracts, runtime and app.

## Setup and test

```bash
python -m pip install -r services/ai-runtime/requirements.txt
python -m unittest discover -s services/ai-runtime/tests -v
```

## Run

```bash
cd services/ai-runtime
python -m app.server           # http://127.0.0.1:8000/health
```

The server needs the root `.env` with `AI_RUNTIME_INTERNAL_TOKEN` set. It refuses to start without it.

## Internal endpoint

`POST /internal/agent-runs/execute` with header `x-internal-token` and an `agent-task` JSON body.
It validates the task, runs the base executor with the configured timeout, validates the result and returns it.
Errors: `401 unauthorized`, `400 invalid_json`, `400 invalid_agent_task`, `413 payload_too_large`, `422 invalid_agent_result`, `500 internal_error`.

There is no LLM provider call and no tool or sandbox execution in CORE-07. See `docs/architecture/agent-runtime.md` and ADR 0007.
