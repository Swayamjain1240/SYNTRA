"""Parsing helpers for the Data Engineer baseline (GEN-07)."""

from __future__ import annotations

import re

from .inputs import clip

MAX_FILES = 40
SAFE_PATH_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]*$")
EXT_BY_KEYWORD = (
    (("python", "fastapi", "django", "flask"), "py"),
    (("java", "spring"), "java"),
    (("golang", "go"), "go"),
    (("ruby", "rails"), "rb"),
    (("php", "laravel"), "php"),
    (("c#", ".net", "dotnet"), "cs"),
    (("rust",), "rs"),
)
DEFAULT_TYPE = "Not decided"


def safe_path(path: object) -> bool:
    if not isinstance(path, str):
        return False
    return bool(SAFE_PATH_RE.match(path)) and ".." not in path.split("/")


def slug(name: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return value or "source"


def file_ext(stack: list[str]) -> str:
    text = " ".join(stack).lower()
    for keywords, ext in EXT_BY_KEYWORD:
        if any(keyword in text for keyword in keywords):
            return ext
    return "js"


def parse_typed_items(items: list[str], *, limit: int, fallback: str) -> list[dict]:
    """Parse lines ``Name: type: purpose``; ``Name: purpose`` leaves type undecided."""
    rows, seen = [], set()
    for raw in items[:limit]:
        text = raw.strip()
        if not text:
            continue
        parts = text.split(":", 2)
        if len(parts) == 3:
            name, item_type, purpose = parts
        elif len(parts) == 2:
            name, purpose, item_type = parts[0], parts[1], DEFAULT_TYPE
        else:
            name, purpose, item_type = text, "", DEFAULT_TYPE
        name = clip(name.strip(), 80)
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        rows.append(
            {
                "name": name,
                "type": clip(item_type.strip() or DEFAULT_TYPE, 80),
                "purpose": clip(purpose.strip() or fallback, 300),
            }
        )
    return rows


def parse_named_pairs(items: list[str], *, limit: int, fallback: str) -> list[dict]:
    pairs, seen = [], set()
    for raw in items[:limit]:
        text = raw.strip()
        if not text:
            continue
        if ":" in text:
            name, purpose = text.split(":", 1)
        else:
            name, purpose = text, ""
        name = clip(name.strip(), 80)
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        pairs.append({"name": name, "purpose": clip(purpose.strip() or fallback, 300)})
    return pairs


def parse_files(items: list[str]) -> list[dict]:
    files, seen = [], set()
    for raw in items[:MAX_FILES]:
        text = raw.strip()
        if not text:
            continue
        if ":" in text:
            path, purpose = text.split(":", 1)
        else:
            path, purpose = text, "File from project data; confirm at review."
        path = clip(path.strip(), 200)
        if not safe_path(path) or path in seen:
            continue
        seen.add(path)
        files.append({"path": path, "purpose": clip(purpose.strip() or "File from project data; confirm at review.", 300)})
    return files


def blueprint_files(ext: str, sources: list[dict]) -> list[dict]:
    files = [{"path": f"src/data/pipeline.{ext}", "purpose": "Pipeline entry and orchestration."}]
    seen = {files[0]["path"]}
    for source in sources:
        path = f"src/data/sources/{slug(source['name'])}.{ext}"
        if path not in seen and len(files) < MAX_FILES:
            seen.add(path)
            files.append({"path": path, "purpose": clip(f"Ingestion connector for {source['name']}.", 300)})
    return files
