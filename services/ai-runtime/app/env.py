"""Shared root .env loader for the Python AI runtime (stdlib only).

Rules match packages/shared-config: the repository root is the folder that
holds .env.example; real process environment values win; values are never printed.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

_KEY_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
_MARKER = ".env.example"


class EnvParseError(ValueError):
    """Raised when a .env line is malformed."""


class EnvFileMissingError(FileNotFoundError):
    """Raised when the root .env file does not exist."""


def find_project_root(start: Path | None = None) -> Path:
    """Walk up from this file (or `start`) until a folder holds .env.example."""
    here = (start or Path(__file__)).resolve()
    for folder in [here, *here.parents]:
        if (folder / _MARKER).is_file():
            return folder
    raise FileNotFoundError(f"Project root not found: no {_MARKER} above {here}")


def parse_env_file(content: str) -> dict[str, str]:
    """Parse .env text. Skip blank lines and '#' comments; else require KEY=VALUE."""
    text = content.lstrip("\ufeff")
    result: dict[str, str] = {}
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if "=" not in line:
            raise EnvParseError(f"Invalid .env line {number}: missing '='")
        key, value = line.split("=", 1)
        key = key.strip()
        if not _KEY_RE.match(key):
            raise EnvParseError(f"Invalid .env key on line {number}")
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        result[key] = value
    return result


def load_env(root_dir: Path | None = None, file: str = ".env") -> dict[str, str]:
    """Load root .env into os.environ. Return only the key names that were set."""
    root = root_dir.resolve() if root_dir else find_project_root()
    env_path = root / file
    if not env_path.is_file():
        raise EnvFileMissingError(
            f"Missing {env_path}. Copy .env.example to .env and fill the values first."
        )
    loaded: dict[str, str] = {}
    for key, value in parse_env_file(env_path.read_text(encoding="utf-8")).items():
        if key in os.environ:
            continue
        os.environ[key] = value
        loaded[key] = ""
    return loaded
