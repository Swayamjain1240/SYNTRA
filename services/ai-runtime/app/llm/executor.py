"""LLM-backed agent executor for the SYNTRA AI runtime (CORE-08).

Builds a prompt from the validated task, calls only the LLM Gateway, and turns
the normalized answer into a contract-valid agent result. Provider failures
become a valid FAILED result with a safe error code; usage metadata is kept so
the worker can record it.
"""

from __future__ import annotations

from .gateway import LlmError

ERROR_MESSAGES = {
    "llm_disabled": "The LLM Gateway is disabled.",
    "provider_not_allowed": "The agent model policy does not allow the configured provider.",
    "model_not_configured": "No model is configured for this task class.",
    "prompt_too_large": "The task prompt exceeds the SYNTRA prompt token ceiling.",
    "token_limit_exceeded": "The model response exceeds the SYNTRA token ceiling.",
    "provider_unauthorized": "The model provider rejected the server credential.",
    "provider_rate_limited": "The model provider rate limit was reached.",
    "provider_timeout": "The model provider did not answer in time.",
    "provider_unavailable": "The model provider is not available.",
    "provider_bad_request": "The model provider rejected the request.",
    "provider_invalid_response": "The model provider returned an invalid response.",
    "provider_error": "The model provider returned an error.",
    "aegis_provider_blocked": "AEGIS tasks cannot use an experimental model provider.",
}


def build_prompt(task: dict) -> str:
    lines = [f"Objective: {task['objective']}", f"Division: {task['division']}"]
    inputs = task.get("inputs") or []
    if inputs:
        lines.append("Inputs:")
        for item in inputs:
            parts = [item["name"]]
            if item.get("description"):
                parts.append(item["description"])
            if item.get("artifactRef"):
                parts.append(f"artifact: {item['artifactRef']}")
            lines.append("- " + ": ".join(parts))
    constraints = task.get("constraints") or []
    if constraints:
        lines.append("Constraints:")
        for rule in constraints:
            lines.append(f"- {rule}")
    lines.append("Return a concise, structured text answer.")
    return "\n".join(lines)


def _result(task: dict, *, status: str, summary: str, outputs: list, error: dict | None, llm: dict) -> dict:
    result = {
        "contractVersion": task["contractVersion"],
        "taskId": task["taskId"],
        "workspaceId": task["workspaceId"],
        "agentId": task["agentId"],
        "status": status,
        "summary": summary[:4000],
        "outputs": outputs,
        "artifacts": [],
        "metadata": {
            "runtime": "ai-runtime",
            "executor": "llm-gateway",
            "modelCalled": True,
            "toolCalled": False,
            "llm": llm,
        },
    }
    if error:
        result["error"] = error
    return result


def _fallback_usage(task_class: str, error_code: str) -> dict:
    return {
        "provider": "none",
        "model": "none",
        "modelVersion": "none",
        "promptVersion": "unknown",
        "taskClass": task_class or "default",
        "status": "failed",
        "promptTokens": 0,
        "completionTokens": 0,
        "totalTokens": 0,
        "tokensEstimated": False,
        "latencyMs": 0,
        "estimatedCostUsd": 0.0,
        "costEstimated": True,
        "attempts": 0,
        "requestId": None,
        "errorCode": error_code,
        "redacted": False,
        "fallbackUsed": False,
        "fallbackProvider": None,
    }


def run_llm_task(task: dict, gateway, policy: dict | None = None) -> dict:
    """Call the gateway once within the agent model policy and return a result."""
    raw = policy if isinstance(policy, dict) else {}
    task_class = raw.get("taskClass") if isinstance(raw.get("taskClass"), str) and raw.get("taskClass") else "default"
    allowed = raw.get("allowedProviders") if isinstance(raw.get("allowedProviders"), list) else []
    max_tokens = raw.get("maxTokens") if isinstance(raw.get("maxTokens"), int) else None
    try:
        out = gateway.generate(
            task_class=task_class[:80],
            prompt=build_prompt(task),
            allowed_providers=allowed,
            max_tokens=max_tokens,
            division=task.get("division"),
        )
    except LlmError as exc:
        code = exc.code if exc.code in ERROR_MESSAGES else "provider_error"
        usage = exc.usage if isinstance(exc.usage, dict) else _fallback_usage(task_class, code)
        return _result(
            task,
            status="FAILED",
            summary="The model request did not complete.",
            outputs=[],
            error={"code": code, "message": ERROR_MESSAGES[code]},
            llm=usage,
        )
    text = out["text"].strip()
    summary = text[:4000] if text else "Model response received."
    return _result(
        task,
        status="SUCCEEDED",
        summary=summary,
        outputs=[{"name": "response", "kind": "text", "summary": text[:2000]}],
        error=None,
        llm=out["usage"],
    )
