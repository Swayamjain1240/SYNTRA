"""FastAPI application for the SYNTRA AI runtime (CORE-07)."""

from __future__ import annotations

import hmac
import json
from typing import Callable

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .agents import run_default_task
from .config import RuntimeConfig
from .runtime import InvalidAgentResult, InvalidAgentTask, execute_task

MAX_BODY_BYTES = 64 * 1024
ENVELOPE_KEYS = {"task", "modelPolicy"}


def create_app(
    config: RuntimeConfig,
    internal_token: str,
    executor: Callable[[dict], dict] | None = None,
    gateway=None,
) -> FastAPI:
    if not internal_token:
        raise ValueError("internal token is required")
    app = FastAPI(title="SYNTRA AI Runtime", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers["x-content-type-options"] = "nosniff"
        response.headers["cache-control"] = "no-store"
        response.headers["referrer-policy"] = "no-referrer"
        return response

    @app.get("/health")
    async def health():
        return {"status": "ok", "app": config.app_name, "env": config.app_env}

    @app.get("/internal/llm/health")
    async def llm_health(request: Request):
        supplied = request.headers.get("x-internal-token", "")
        if not hmac.compare_digest(supplied.encode("utf-8"), internal_token.encode("utf-8")):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        if gateway is None:
            return JSONResponse(
                status_code=200,
                content={"enabled": False, "provider": "none", "status": "disabled"},
            )
        try:
            report = gateway.health()
        except Exception:
            report = {"enabled": True, "status": "unavailable", "errorCode": "provider_error"}
        return JSONResponse(status_code=200, content=report)

    @app.post("/internal/agent-runs/execute")
    async def execute(request: Request):
        supplied = request.headers.get("x-internal-token", "")
        if not hmac.compare_digest(supplied.encode("utf-8"), internal_token.encode("utf-8")):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})

        body = await request.body()
        if len(body) > MAX_BODY_BYTES:
            return JSONResponse(status_code=413, content={"error": "payload_too_large"})
        try:
            payload = json.loads(body.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return JSONResponse(status_code=400, content={"error": "invalid_json"})

        task = payload
        policy = None
        if isinstance(payload, dict) and "task" in payload and "contractVersion" not in payload:
            if not set(payload.keys()).issubset(ENVELOPE_KEYS):
                return JSONResponse(status_code=400, content={"error": "invalid_agent_task"})
            task = payload.get("task")
            policy = payload.get("modelPolicy")

        call_executor = executor
        if call_executor is None:
            call_executor = lambda t: run_default_task(t, gateway=gateway, policy=policy)
        try:
            result = execute_task(task, config, executor=call_executor)
        except InvalidAgentTask:
            return JSONResponse(status_code=400, content={"error": "invalid_agent_task"})
        except InvalidAgentResult:
            return JSONResponse(status_code=422, content={"error": "invalid_agent_result"})
        except Exception:
            return JSONResponse(status_code=500, content={"error": "internal_error"})
        return JSONResponse(status_code=200, content=result)

    return app
