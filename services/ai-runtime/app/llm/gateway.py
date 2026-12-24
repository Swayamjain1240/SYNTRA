"""Central LLM Gateway (CORE-08): policy, ceilings, retries, concurrency, usage.

No agent or API code calls a provider directly. This gateway selects the model,
checks provider policy and hard ceilings, redacts prompts, retries only safe
transient failures within a bound and returns normalized text plus usage.
"""

from __future__ import annotations

import threading
import time
import uuid
from typing import Callable

from .config import LlmConfig
from .provider import OpenAICompatibleProvider, ProviderError
from .redact import redact_text

SYSTEM_PROMPT = (
    "You are a SYNTRA agent. Follow the task objective and constraints. "
    "Return plain text only. Do not request or reveal secrets."
)


class LlmError(Exception):
    def __init__(self, code: str, retryable: bool = False, attempts: int = 0, usage: dict | None = None):
        super().__init__(code)
        self.code = code
        self.retryable = retryable
        self.attempts = attempts
        self.usage = usage


def estimate_tokens(text: str) -> int:
    """Conservative local estimate used for hard ceilings and fallback usage."""
    return max(1, (len(text) + 3) // 4)


class LlmGateway:
    def __init__(
        self,
        config: LlmConfig,
        api_key: str,
        adapter=None,
        monotonic: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], None] = time.sleep,
        new_id: Callable[[], str] | None = None,
    ):
        if not config.enabled:
            raise ValueError("LLM gateway needs LLM_ENABLED=true")
        if adapter is None and not api_key:
            raise ValueError("Provider API key is required")
        self.config = config
        self._adapter = adapter or OpenAICompatibleProvider(
            config.base_url, api_key, config.timeout_ms / 1000
        )
        self._monotonic = monotonic
        self._sleeper = sleeper
        self._request_id = new_id or (lambda: str(uuid.uuid4()))
        self._semaphore = threading.BoundedSemaphore(config.max_concurrent_requests)

    def _usage(
        self,
        *,
        provider: str,
        model: str,
        task_class: str,
        status: str,
        error_code: str | None,
        attempts: int,
        latency_ms: int,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        tokens_estimated: bool = False,
        redacted: bool = False,
        request_id: str,
    ) -> dict:
        total = prompt_tokens + completion_tokens
        cost = round(
            prompt_tokens / 1000 * self.config.cost_input_per_1k_usd
            + completion_tokens / 1000 * self.config.cost_output_per_1k_usd,
            6,
        )
        return {
            "provider": provider,
            "model": model or "none",
            "taskClass": task_class,
            "status": status,
            "promptTokens": prompt_tokens,
            "completionTokens": completion_tokens,
            "totalTokens": total,
            "tokensEstimated": tokens_estimated,
            "latencyMs": max(0, latency_ms),
            "estimatedCostUsd": cost,
            "costEstimated": True,
            "attempts": attempts,
            "requestId": request_id,
            "errorCode": error_code,
            "redacted": redacted,
        }

    def generate(
        self,
        *,
        task_class: str,
        prompt: str,
        allowed_providers=(),
        max_tokens: int | None = None,
    ) -> dict:
        cfg = self.config
        provider = cfg.provider
        model = cfg.model_for(task_class)
        request_id = self._request_id()
        started = self._monotonic()

        def fail(code: str, status: str = "failed", attempts: int = 0, retryable: bool = False):
            latency = int((self._monotonic() - started) * 1000)
            usage = self._usage(
                provider=provider,
                model=model,
                task_class=task_class,
                status=status,
                error_code=code,
                attempts=attempts,
                latency_ms=latency,
                request_id=request_id,
            )
            return LlmError(code, retryable, attempts, usage)

        allowed = [p for p in (allowed_providers or []) if isinstance(p, str)]
        if provider not in allowed:
            raise fail("provider_not_allowed", status="denied")
        if not model:
            raise fail("model_not_configured")

        redacted_prompt, was_redacted = redact_text(prompt)
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": redacted_prompt},
        ]
        estimated_prompt = estimate_tokens(SYSTEM_PROMPT + "\n" + redacted_prompt)
        if estimated_prompt > cfg.max_prompt_tokens:
            raise fail("prompt_too_large")
        requested = max_tokens if isinstance(max_tokens, int) and max_tokens > 0 else cfg.max_completion_tokens
        effective_max = min(requested, cfg.max_completion_tokens)

        last_code, last_retryable = "provider_error", False
        attempts = 0
        with self._semaphore:
            for attempt in range(1, cfg.max_retries + 2):
                attempts = attempt
                try:
                    response = self._adapter.complete(
                        model=model, messages=messages, max_tokens=effective_max
                    )
                    tokens_estimated = (
                        response.prompt_tokens is None or response.completion_tokens is None
                    )
                    prompt_tokens = (
                        response.prompt_tokens
                        if response.prompt_tokens is not None
                        else estimated_prompt
                    )
                    completion_tokens = (
                        response.completion_tokens
                        if response.completion_tokens is not None
                        else estimate_tokens(response.text)
                    )
                    hard_total = cfg.max_prompt_tokens + cfg.max_completion_tokens
                    if completion_tokens > cfg.max_completion_tokens or prompt_tokens + completion_tokens > hard_total:
                        raise fail("token_limit_exceeded", attempts=attempts)
                    latency = int((self._monotonic() - started) * 1000)
                    usage = self._usage(
                        provider=provider,
                        model=model,
                        task_class=task_class,
                        status="ok",
                        error_code=None,
                        attempts=attempts,
                        latency_ms=latency,
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                        tokens_estimated=tokens_estimated,
                        redacted=was_redacted,
                        request_id=request_id,
                    )
                    return {"text": response.text, "usage": usage}
                except ProviderError as exc:
                    last_code, last_retryable = exc.code, exc.retryable
                    if not exc.retryable or attempt > cfg.max_retries:
                        break
                    self._sleeper(cfg.retry_base_ms * (2 ** (attempt - 1)) / 1000)
                except LlmError:
                    raise
        raise fail(last_code, attempts=attempts, retryable=False)
