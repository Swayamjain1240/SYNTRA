"""Typed LLM Gateway configuration (CORE-08, P2-01).

Non-secret settings are frozen in LlmConfig. Provider keys are read only
through app.config.get_secret at gateway construction. Error messages name
keys, never values.
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass
from urllib.parse import urlparse

from ..config import ConfigError, get_secret

ALLOWED_PROVIDERS = ("bansos", "openai_compatible")
FALLBACK_PROVIDERS = ("none",) + ALLOWED_PROVIDERS
PROMPT_VERSION_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")


@dataclass(frozen=True)
class LlmConfig:
    enabled: bool = False
    provider: str = "none"
    base_url: str = ""
    model: str = ""
    task_class_models: tuple[tuple[str, str], ...] = ()
    fallback_provider: str = "none"
    fallback_base_url: str = ""
    fallback_model: str = ""
    prompt_version: str = "gateway-v1"
    timeout_ms: int = 60000
    max_retries: int = 2
    max_concurrent_requests: int = 2
    max_prompt_tokens: int = 8000
    max_completion_tokens: int = 2000
    retry_base_ms: int = 500
    cost_input_per_1k_usd: float = 0.0
    cost_output_per_1k_usd: float = 0.0

    def model_for(self, task_class: str) -> str:
        mapping = dict(self.task_class_models)
        return mapping.get(task_class) or self.model


def _value(env, key: str) -> str:
    return str(env.get(key, "")).strip()


def _bool(env, key: str, default: bool) -> bool:
    raw = _value(env, key).lower()
    if raw == "":
        return default
    if raw in ("true", "false"):
        return raw == "true"
    raise ConfigError(f'{key} must be "true" or "false"')


def _int(env, key: str, default: int, low: int, high: int) -> int:
    raw = _value(env, key)
    if raw == "":
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise ConfigError(f"{key} must be an integer") from exc
    if value < low or value > high:
        raise ConfigError(f"{key} must be between {low} and {high}")
    return value


def _float(env, key: str, default: float, low: float, high: float) -> float:
    raw = _value(env, key)
    if raw == "":
        return default
    try:
        value = float(raw)
    except ValueError as exc:
        raise ConfigError(f"{key} must be a number") from exc
    if value < low or value > high:
        raise ConfigError(f"{key} must be between {low} and {high}")
    return value


def _parse_models(raw: str) -> tuple[tuple[str, str], ...]:
    pairs: list[tuple[str, str]] = []
    if raw == "":
        return ()
    for item in raw.split(","):
        part = item.strip()
        if part == "":
            continue
        if "=" not in part:
            raise ConfigError("LLM_TASK_CLASS_MODELS must use task_class=model pairs")
        task_class, model = (s.strip() for s in part.split("=", 1))
        if not task_class or len(task_class) > 80 or not model or len(model) > 160:
            raise ConfigError("LLM_TASK_CLASS_MODELS has an invalid task_class or model")
        pairs.append((task_class, model))
    return tuple(pairs)


def _valid_url(value: str) -> bool:
    parsed = urlparse(value)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def read_llm_config(env: dict[str, str] | None = None) -> LlmConfig:
    """Validate optional LLM settings. Disabled by default (LLM_ENABLED=false)."""
    source = os.environ if env is None else env
    enabled = _bool(source, "LLM_ENABLED", False)
    if not enabled:
        return LlmConfig(enabled=False, provider="none")

    provider = _value(source, "LLM_PROVIDER").lower()
    if provider not in ALLOWED_PROVIDERS:
        raise ConfigError("LLM_PROVIDER must be bansos or openai_compatible when LLM_ENABLED is true")
    base_url = _value(source, "LLM_BASE_URL")
    if not _valid_url(base_url):
        raise ConfigError("LLM_BASE_URL must be a valid http or https URL")
    model = _value(source, "LLM_MODEL")
    if len(model) > 160:
        raise ConfigError("LLM_MODEL is too long")
    task_models = _parse_models(_value(source, "LLM_TASK_CLASS_MODELS"))
    if not model and not task_models:
        raise ConfigError("LLM_MODEL or LLM_TASK_CLASS_MODELS is required when LLM_ENABLED is true")

    prompt_version = _value(source, "LLM_PROMPT_VERSION") or "gateway-v1"
    if not PROMPT_VERSION_RE.fullmatch(prompt_version):
        raise ConfigError("LLM_PROMPT_VERSION has an invalid tag")

    fallback_provider = (_value(source, "LLM_FALLBACK_PROVIDER") or "none").lower()
    if fallback_provider not in FALLBACK_PROVIDERS:
        raise ConfigError("LLM_FALLBACK_PROVIDER must be none, bansos or openai_compatible")
    fallback_base_url = ""
    fallback_model = ""
    if fallback_provider != "none":
        if fallback_provider == provider:
            raise ConfigError("LLM_FALLBACK_PROVIDER must differ from LLM_PROVIDER")
        fallback_base_url = _value(source, "LLM_FALLBACK_BASE_URL")
        if not _valid_url(fallback_base_url):
            raise ConfigError("LLM_FALLBACK_BASE_URL must be a valid http or https URL")
        fallback_model = _value(source, "LLM_FALLBACK_MODEL")
        if not fallback_model or len(fallback_model) > 160:
            raise ConfigError("LLM_FALLBACK_MODEL is required when a fallback provider is set")

    return LlmConfig(
        enabled=True,
        provider=provider,
        base_url=base_url.rstrip("/"),
        model=model,
        task_class_models=task_models,
        fallback_provider=fallback_provider,
        fallback_base_url=fallback_base_url.rstrip("/"),
        fallback_model=fallback_model,
        prompt_version=prompt_version,
        timeout_ms=_int(source, "LLM_TIMEOUT_MS", 60000, 1000, 300000),
        max_retries=_int(source, "LLM_MAX_RETRIES", 2, 0, 5),
        max_concurrent_requests=_int(source, "LLM_MAX_CONCURRENT_REQUESTS", 2, 1, 16),
        max_prompt_tokens=_int(source, "LLM_MAX_PROMPT_TOKENS", 8000, 64, 200000),
        max_completion_tokens=_int(source, "LLM_MAX_COMPLETION_TOKENS", 2000, 1, 100000),
        retry_base_ms=_int(source, "LLM_RETRY_BASE_MS", 500, 0, 60000),
        cost_input_per_1k_usd=_float(source, "LLM_COST_INPUT_PER_1K_USD", 0.0, 0.0, 1000.0),
        cost_output_per_1k_usd=_float(source, "LLM_COST_OUTPUT_PER_1K_USD", 0.0, 0.0, 1000.0),
    )


def require_llm_key(env: dict[str, str] | None = None) -> str:
    """Return LLM_API_KEY or fail closed with the key name only."""
    return get_secret(env, "LLM_API_KEY")


def require_llm_fallback_key(env: dict[str, str] | None = None) -> str:
    """Return LLM_FALLBACK_API_KEY or fail closed with the key name only."""
    return get_secret(env, "LLM_FALLBACK_API_KEY")
