"""Agent runtime execution for SYNTRA CORE-07.

The base executor makes no model call, no tool call and runs no code. It
validates the task contract, builds a structured baseline result, validates
that result and returns it. Invalid results from a pluggable executor are
rejected, never accepted.
"""

from __future__ import annotations

import concurrent.futures
from typing import Callable

from .config import RuntimeConfig
from .contracts import validate_agent_result, validate_agent_task


class InvalidAgentTask(Exception):
    def __init__(self, errors: list[dict]):
        super().__init__("invalid_agent_task")
        self.errors = errors


class InvalidAgentResult(Exception):
    def __init__(self, errors: list[dict]):
        super().__init__("invalid_agent_result")
        self.errors = errors


class BaseExecutor:
    """Deterministic baseline executor. No LLM, no tools, no shell."""

    def __call__(self, task: dict) -> dict:
        return {
            "contractVersion": task["contractVersion"],
            "taskId": task["taskId"],
            "workspaceId": task["workspaceId"],
            "agentId": task["agentId"],
            "status": "SUCCEEDED",
            "summary": "Base runtime accepted the task. No model or tool call was made.",
            "outputs": [
                {
                    "name": "objective",
                    "kind": "text",
                    "summary": task["objective"][:2000],
                }
            ],
            "artifacts": [],
            "metadata": {
                "runtime": "ai-runtime",
                "executor": "base",
                "modelCalled": False,
                "toolCalled": False,
            },
        }


def _terminal_result(task: dict, status: str, code: str, message: str) -> dict:
    return {
        "contractVersion": task["contractVersion"],
        "taskId": task["taskId"],
        "workspaceId": task["workspaceId"],
        "agentId": task["agentId"],
        "status": status,
        "summary": "Task did not complete successfully.",
        "outputs": [],
        "artifacts": [],
        "metadata": {"runtime": "ai-runtime", "executor": "base"},
        "error": {"code": code, "message": message},
    }


def execute_task(
    task: object,
    config: RuntimeConfig,
    executor: Callable[[dict], dict] | None = None,
    timeout_seconds: float | None = None,
) -> dict:
    """Validate the task, run the executor with a time limit, validate the result."""
    check = validate_agent_task(task)
    if not check["valid"]:
        raise InvalidAgentTask(check["errors"])

    run = executor or BaseExecutor()
    limit = config.execution_timeout_seconds if timeout_seconds is None else timeout_seconds
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    future = pool.submit(run, task)
    try:
        result = future.result(timeout=limit)
    except concurrent.futures.TimeoutError:
        future.cancel()
        pool.shutdown(wait=False, cancel_futures=True)
        result = _terminal_result(
            task, "TIMED_OUT", "execution_timeout", "Task execution exceeded the time limit."
        )
    except Exception:
        pool.shutdown(wait=False, cancel_futures=True)
        result = _terminal_result(task, "FAILED", "executor_error", "Executor failed.")
    else:
        pool.shutdown(wait=False)

    result_check = validate_agent_result(result)
    if not result_check["valid"]:
        raise InvalidAgentResult(result_check["errors"])
    return result
