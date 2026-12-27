"""Parsing helpers for the Backend Engineer baseline (GEN-06)."""

from __future__ import annotations

import re

from .inputs import clip

MAX_FILES = 40
SAFE_PATH_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]*$")
API_RE = re.compile(r"^([A-Z]+)\s+(/\S+)(?:\s*:\s*(.+))?$")
RUNTIME_KEYWORDS = (
    "node",
    "express",
    "fastify",
    "nest",
    "python",
    "fastapi",
    "django",
    "flask",
    "java",
    "spring",
    "golang",
    "go",
    "ruby",
    "rails",
    "php",
    "laravel",
    ".net",
    "dotnet",
    "c#",
    "rust",
    "deno",
    "bun",
)
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")
EXT_BY_KEYWORD = (
    (("python", "fastapi", "django", "flask"), "py"),
    (("java", "spring"), "java"),
    (("golang", "go"), "go"),
    (("ruby", "rails"), "rb"),
    (("php", "laravel"), "php"),
    (("c#", ".net", "dotnet"), "cs"),
    (("rust",), "rs"),
)


def safe_path(path: object) -> bool:
    if not isinstance(path, str):
        return False
    return bool(SAFE_PATH_RE.match(path)) and ".." not in path.split("/")


def slug(name: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return value or "module"


def detect_runtime(stack: list[str], explicit: str) -> str:
    if explicit:
        return clip(explicit, 120)
    for item in stack:
        lowered = item.lower()
        if any(keyword in lowered for keyword in RUNTIME_KEYWORDS):
            return clip(item, 120)
    return "Not decided"


def file_ext(runtime: str, stack: list[str]) -> str:
    text = (runtime + " " + " ".join(stack)).lower()
    for keywords, ext in EXT_BY_KEYWORD:
        if any(keyword in text for keyword in keywords):
            return ext
    return "js"


def parse_endpoints(items: list[str]) -> list[dict]:
    endpoints, seen = [], set()
    for raw in items[:30]:
        match = API_RE.match(raw.strip())
        if not match:
            continue
        method = match.group(1).upper()
        path = clip(match.group(2).strip(), 200)
        if method not in METHODS or not path.startswith("/"):
            continue
        key = (method, path)
        if key in seen:
            continue
        seen.add(key)
        purpose = clip((match.group(3) or "").strip() or "Endpoint from project data; confirm at review.", 300)
        endpoints.append({"method": method, "path": path, "purpose": purpose})
    return endpoints


def parse_modules(items: list[str], ext: str) -> list[dict]:
    modules, seen = [], set()
    for raw in items[:20]:
        text = raw.strip()
        if not text:
            continue
        if ":" in text:
            name, responsibility = text.split(":", 1)
        else:
            name, responsibility = text, ""
        name = clip(name.strip(), 80)
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        modules.append(
            {
                "name": name,
                "responsibility": clip(
                    responsibility.strip() or "Candidate module from project data; confirm at review.",
                    300,
                ),
                "path": f"src/modules/{slug(name)}.{ext}",
            }
        )
    return modules


def entity_modules(entities: list[str], ext: str) -> list[dict]:
    modules, seen = [], set()
    for raw in entities[:20]:
        text = raw.strip()
        if not text:
            continue
        name = clip(text.split(":", 1)[0].strip(), 80)
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        modules.append(
            {
                "name": name,
                "responsibility": clip(f"Domain logic and service integration for {name}.", 300),
                "path": f"src/modules/{slug(name)}.{ext}",
            }
        )
    return modules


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


def blueprint_files(ext: str, modules: list[dict]) -> list[dict]:
    files = [{"path": f"src/server.{ext}", "purpose": "HTTP server entry and route registration."}]
    seen = {files[0]["path"]}
    for module in modules:
        if module["path"] not in seen and len(files) < MAX_FILES:
            seen.add(module["path"])
            files.append({"path": module["path"], "purpose": clip(f"Module source for {module['name']}.", 300)})
    return files
