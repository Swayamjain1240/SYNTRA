"""Typed, non-secret configuration for the SYNTRA AI runtime (CORE-07).

Secrets are read only with get_secret(). Error messages name keys, never values.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


class ConfigError(ValueError):
    """Raised when configuration is missing or invalid. Holds key names only."""


REQUIRED = (
    "APP_NAME",
    "APP_ENV",
    "AI_RUNTIME_PORT",
    "EXECUTION_TIMEOUT_SECONDS",
    "EXECUTION_MEMORY_LIMIT_MB",
    "EXECUTION_CPU_LIMIT",
    "EXECUTION_NETWORK_ENABLED",
)


@dataclass(frozen=True)
class RuntimeConfig:
    app_name: str
    app_env: str
    port: int
    execution_timeout_seconds: int
    execution_memory_limit_mb: int
    execution_cpu_limit: float
    execution_network_enabled: bool


def _parse_bool(env: dict[str, str], key: str) -> bool:
    raw = str(env[key]).strip().lower()
    if raw == "true":
        return True
    if raw == "false":
        return False
    raise ConfigError(f'{key} must be "true" or "false"')


def _parse_int(env: dict[str, str], key: str, low: int, high: int) -> int:
    try:
        value = int(str(env[key]).strip())
    except ValueError as exc:
        raise ConfigError(f"{key} must be an integer") from exc
    if value < low or value > high:
        raise ConfigError(f"{key} must be between {low} and {high}")
    return value


def _parse_float(env: dict[str, str], key: str, low: float, high: float) -> float:
    try:
        value = float(str(env[key]).strip())
    except ValueError as exc:
        raise ConfigError(f"{key} must be a number") from exc
    if value < low or value > high:
        raise ConfigError(f"{key} must be between {low} and {high}")
    return value


def read_config(env: dict[str, str] | None = None) -> RuntimeConfig:
    """Validate the environment and return frozen non-secret runtime config."""
    source = os.environ if env is None else env
    missing = [key for key in REQUIRED if str(source.get(key, "")).strip() == ""]
    if missing:
        raise ConfigError("Missing required config keys: " + ", ".join(missing))
    return RuntimeConfig(
        app_name=str(source["APP_NAME"]).strip(),
        app_env=str(source["APP_ENV"]).strip(),
        port=_parse_int(source, "AI_RUNTIME_PORT", 1, 65535),
        execution_timeout_seconds=_parse_int(source, "EXECUTION_TIMEOUT_SECONDS", 1, 3600),
        execution_memory_limit_mb=_parse_int(source, "EXECUTION_MEMORY_LIMIT_MB", 16, 65536),
        execution_cpu_limit=_parse_float(source, "EXECUTION_CPU_LIMIT", 0.1, 64.0),
        execution_network_enabled=_parse_bool(source, "EXECUTION_NETWORK_ENABLED"),
    )


def get_secret(env: dict[str, str] | None, key: str) -> str:
    """Return one required secret value. Never log or echo the result."""
    source = os.environ if env is None else env
    value = str(source.get(key, "")).strip()
    if value == "":
        raise ConfigError(f"Missing secret environment value: {key}")
    return value
