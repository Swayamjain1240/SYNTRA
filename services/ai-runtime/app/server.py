"""Entry point for the SYNTRA AI runtime (CORE-07): load .env, validate config, serve."""

from __future__ import annotations

import os

import uvicorn

from .config import get_secret, read_config
from .env import load_env
from .main import create_app

HOST = "127.0.0.1"


def main() -> None:
    loaded = load_env()
    config = read_config(os.environ)
    token = get_secret(os.environ, "AI_RUNTIME_INTERNAL_TOKEN")
    app = create_app(config, token)
    print(
        f"[ai-runtime] {config.app_name} listening on http://{HOST}:{config.port} "
        f"(env={config.app_env}, loadedKeys={len(loaded)})"
    )
    uvicorn.run(app, host=HOST, port=config.port, log_level="warning")


if __name__ == "__main__":
    main()
