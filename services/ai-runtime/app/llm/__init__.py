"""SYNTRA LLM Gateway package (CORE-08).

All provider access passes through here. No model is called while LLM_ENABLED
is false. Provider keys stay in this process and are never logged or returned.
"""

from .config import LlmConfig, read_llm_config, require_llm_fallback_key, require_llm_key
from .executor import run_llm_task
from .gateway import LlmError, LlmGateway, estimate_tokens
from .provider import OpenAICompatibleProvider, ProviderError, ProviderResponse
from .redact import redact_text

__all__ = [
    "LlmConfig",
    "LlmError",
    "LlmGateway",
    "OpenAICompatibleProvider",
    "ProviderError",
    "ProviderResponse",
    "estimate_tokens",
    "read_llm_config",
    "redact_text",
    "require_llm_fallback_key",
    "require_llm_key",
    "run_llm_task",
]
