# SYNTRA AI Runtime

Python + FastAPI agent runtime (CORE-07) with the LLM Gateway (CORE-08).

## Contents

- `app/env.py` — stdlib loader for the root `.env` (same rules as `@syntra/shared-config`).
- `app/config.py` — typed frozen config and required secret reader; errors name keys only.
- `app/contracts.py` — task/result validation against `packages/contracts/schemas/v1/`.
- `app/runtime.py` — base executor and result validation. No model, tool or shell call.
- `app/llm/` — LLM Gateway: typed config, redaction, OpenAI-compatible provider adapter, gateway policy/retry/ceilings/usage, and result executor.
- `app/main.py` — FastAPI app: `GET /health`, `POST /internal/agent-runs/execute` (accepts a bare task or `{ task, modelPolicy }`).
- `app/server.py` — entry point; binds `127.0.0.1:$AI_RUNTIME_PORT`; creates the gateway only when `LLM_ENABLED=true`.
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

The server needs the root `.env` with `AI_RUNTIME_INTERNAL_TOKEN` set. It refuses to start without it. With `LLM_ENABLED=false` (default) it needs no provider key. With `LLM_ENABLED=true` it also needs an allowed `LLM_PROVIDER`, `LLM_BASE_URL`, a model and `LLM_API_KEY`; it fails closed with key names only if a value is missing or invalid.

## Internal endpoint

`POST /internal/agent-runs/execute` with header `x-internal-token` and a JSON body `{ "task": <agent-task>, "modelPolicy": <optional policy> }`.
It validates the task. With the gateway enabled it runs the LLM task with policy enforcement and usage metadata; otherwise it runs the CORE-07 base executor. Both paths validate the result before returning it.
Errors: `401 unauthorized`, `400 invalid_json`, `400 invalid_agent_task`, `413 payload_too_large`, `422 invalid_agent_result`, `500 internal_error`.

No direct provider call exists outside `app/llm/provider.py`; there is no tool or sandbox execution yet. See `docs/architecture/agent-runtime.md`, `docs/architecture/llm-gateway.md`, ADR 0007 and ADR 0008.
