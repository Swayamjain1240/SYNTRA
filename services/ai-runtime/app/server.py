"""Entry point for the SYNTRA AI runtime (CORE-07): load .env, validate config, serve."""

from __future__ import annotations

import os

import uvicorn

from .config import get_secret, read_config
from .env import load_env
from .llm import LlmGateway, OpenAICompatibleProvider, read_llm_config, require_llm_fallback_key, require_llm_key
from .main import create_app

HOST = "127.0.0.1"


def main() -> None:
    loaded = load_env()
    config = read_config(os.environ)
    token = get_secret(os.environ, "AI_RUNTIME_INTERNAL_TOKEN")
    llm_config = read_llm_config(os.environ)
    gateway = None
    if llm_config.enabled:
        fallback_adapter = None
        if llm_config.fallback_provider != "none":
            fallback_adapter = OpenAICompatibleProvider(
                llm_config.fallback_base_url,
                require_llm_fallback_key(os.environ),
                llm_config.timeout_ms / 1000,
            )
        gateway = LlmGateway(
            llm_config,
            require_llm_key(os.environ),
            fallback_adapter=fallback_adapter,
        )
    app = create_app(config, token, gateway=gateway)
    llm_mode = llm_config.provider if llm_config.enabled else "disabled"
    print(
        f"[ai-runtime] {config.app_name} listening on http://{HOST}:{config.port} "
        f"(env={config.app_env}, llm={llm_mode}, loadedKeys={len(loaded)})"
    )
    uvicorn.run(app, host=HOST, port=config.port, log_level="warning")


if __name__ == "__main__":
    main()
