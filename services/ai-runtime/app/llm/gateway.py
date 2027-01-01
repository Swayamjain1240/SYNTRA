"""Central LLM Gateway (CORE-08, P2-01): policy, ceilings, fallback, usage.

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

# Providers that are experimental and must not receive AEGIS division tasks.
EXPERIMENTAL_PROVIDERS = ("bansos",)
FALLBACK_ERROR_CODES = ("provider_rate_limited", "provider_timeout", "provider_unavailable")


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


def _blocked_for_division(provider: str, division: str | None) -> bool:
    return str(division or "").lower() == "aegis" and provider in EXPERIMENTAL_PROVIDERS


class LlmGateway:
    def __init__(
        self,
        config: LlmConfig,
        api_key: str,
        adapter=None,
        fallback_adapter=None,
        monotonic: Callable[[], float] = time.monotonic,
        sleeper: Callable[[float], None] = time.sleep,
        new_id: Callable[[], str] | None = None,
    ):
        if not config.enabled:
            raise ValueError("LLM gateway needs LLM_ENABLED=true")
        if adapter is None and not api_key:
            raise ValueError("Provider API key is required")
        if config.fallback_provider != "none" and fallback_adapter is None:
            raise ValueError("Fallback provider adapter is required")
        self.config = config
        self._adapter = adapter or OpenAICompatibleProvider(
            config.base_url, api_key, config.timeout_ms / 1000
        )
        self._fallback_adapter = fallback_adapter
        self._monotonic = monotonic
        self._sleeper = sleeper
        self._request_id = new_id or (lambda: str(uuid.uuid4()))
        self._semaphore = threading.BoundedSemaphore(config.max_concurrent_requests)

    def _usage(
        self,
        *,
        provider: str,
        model: str,
        model_version: str,
        prompt_version: str,
        task_class: str,
        status: str,
        error_code: str | None,
        attempts: int,
        latency_ms: int,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        tokens_estimated: bool = False,
        redacted: bool = False,
        fallback_used: bool = False,
        fallback_provider: str | None = None,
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
            "modelVersion": model_version or model or "none",
            "promptVersion": prompt_version,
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
            "fallbackUsed": fallback_used,
            "fallbackProvider": fallback_provider,
        }

    def health(self) -> dict:
        """Return safe provider health without keys, prompts or response bodies."""
        cfg = self.config
        base = {
            "enabled": True,
            "provider": cfg.provider,
            "fallbackConfigured": cfg.fallback_provider != "none",
            "fallbackProvider": cfg.fallback_provider if cfg.fallback_provider != "none" else None,
            "promptVersion": cfg.prompt_version,
        }
        try:
            probe = getattr(self._adapter, "health", None)
            result = probe() if callable(probe) else {"ok": True, "status": "ready"}
        except ProviderError as exc:
            return {**base, "status": "unavailable", "errorCode": exc.code}
        status = result.get("status") if isinstance(result, dict) else "ready"
        if status not in ("ok", "ready"):
            status = "ready"
        return {**base, "status": status}

    def generate(
        self,
        *,
        task_class: str,
        prompt: str,
        allowed_providers=(),
        max_tokens: int | None = None,
        division: str | None = None,
    ) -> dict:
        cfg = self.config
        provider = cfg.provider
        fallback_provider = cfg.fallback_provider
        request_id = self._request_id()
        started = self._monotonic()

        def fail(
            code: str,
            status: str = "failed",
            attempts: int = 0,
            retryable: bool = False,
            active_provider: str | None = None,
            active_model: str | None = None,
            fallback_used: bool = False,
        ):
            latency = int((self._monotonic() - started) * 1000)
            usage = self._usage(
                provider=active_provider or provider,
                model=active_model if active_model is not None else cfg.model_for(task_class),
                model_version=active_model if active_model is not None else cfg.model_for(task_class),
                prompt_version=cfg.prompt_version,
                task_class=task_class,
                status=status,
                error_code=code,
                attempts=attempts,
                latency_ms=latency,
                request_id=request_id,
                fallback_used=fallback_used,
                fallback_provider=fallback_provider if fallback_used else None,
            )
            return LlmError(code, retryable, attempts, usage)

        allowed = [p for p in (allowed_providers or []) if isinstance(p, str)]
        primary_allowed = provider in allowed
        fallback_allowed = fallback_provider != "none" and fallback_provider in allowed
        if not primary_allowed and not fallback_allowed:
            raise fail("provider_not_allowed", status="denied")

        candidates = []
        if primary_allowed and not _blocked_for_division(provider, division):
            model = cfg.model_for(task_class)
            if model:
                candidates.append((provider, model, self._adapter, False))
        if fallback_allowed and not _blocked_for_division(fallback_provider, division):
            candidates.append((fallback_provider, cfg.fallback_model, self._fallback_adapter, True))

        if not candidates:
            if primary_allowed and _blocked_for_division(provider, division):
                raise fail("aegis_provider_blocked", status="denied")
            if fallback_allowed and _blocked_for_division(fallback_provider, division):
                raise fail(
                    "aegis_provider_blocked",
                    status="denied",
                    active_provider=fallback_provider,
                    active_model=cfg.fallback_model,
                    fallback_used=True,
                )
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
        attempts_total = 0
        active_provider, active_model = provider, cfg.model_for(task_class)
        last_fallback_used = False
        with self._semaphore:
            for provider_name, model_name, adapter, is_fallback in candidates:
                active_provider, active_model = provider_name, model_name
                last_fallback_used = is_fallback
                called = 0
                for attempt in range(1, cfg.max_retries + 2):
                    attempts_total += 1
                    called = attempt
                    try:
                        response = adapter.complete(
                            model=model_name, messages=messages, max_tokens=effective_max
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
                            raise fail(
                                "token_limit_exceeded",
                                attempts=attempts_total,
                                active_provider=provider_name,
                                active_model=model_name,
                                fallback_used=is_fallback,
                            )
                        latency = int((self._monotonic() - started) * 1000)
                        usage = self._usage(
                            provider=provider_name,
                            model=model_name,
                            model_version=response.model or model_name,
                            prompt_version=cfg.prompt_version,
                            task_class=task_class,
                            status="ok",
                            error_code=None,
                            attempts=attempts_total,
                            latency_ms=latency,
                            prompt_tokens=prompt_tokens,
                            completion_tokens=completion_tokens,
                            tokens_estimated=tokens_estimated,
                            redacted=was_redacted,
                            fallback_used=is_fallback,
                            fallback_provider=provider_name if is_fallback else None,
                            request_id=request_id,
                        )
                        return {"text": response.text, "usage": usage}
                    except ProviderError as exc:
                        last_code, last_retryable = exc.code, exc.retryable
                        if not exc.retryable or called > cfg.max_retries:
                            break
                        self._sleeper(cfg.retry_base_ms * (2 ** (called - 1)) / 1000)
                    except LlmError:
                        raise
                # Move to the fallback only for safe transient primary failures.
                if is_fallback or last_code not in FALLBACK_ERROR_CODES:
                    break
        raise fail(
            last_code,
            attempts=attempts_total,
            retryable=False,
            active_provider=active_provider,
            active_model=active_model,
            fallback_used=last_fallback_used,
        )
