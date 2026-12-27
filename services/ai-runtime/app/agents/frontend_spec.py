"""Parsing helpers for the Frontend Engineer baseline (GEN-05)."""

from __future__ import annotations

import re

from .inputs import clip

MAX_FILES = 40
SAFE_PATH_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]*$")
API_RE = re.compile(r"^([A-Z]+)\s+(/\S+)(?:\s*:\s*(.+))?$")
FRAMEWORK_KEYWORDS = (
    "react",
    "next.js",
    "nextjs",
    "vue",
    "nuxt",
    "angular",
    "svelte",
    "vite",
    "tailwind",
    "html",
    "css",
)
JSX_FRAMEWORKS = ("react", "next", "vite", "svelte")
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE")


def safe_path(path: object) -> bool:
    if not isinstance(path, str):
        return False
    return bool(SAFE_PATH_RE.match(path)) and ".." not in path.split("/")


def slug(name: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return value or "component"


def route_name(path: str) -> str:
    segments = [s for s in path.split("/") if s and not s.startswith(":") and not s.startswith("*")]
    if not segments:
        return "Home"
    words = re.split(r"[-_]+", re.sub(r"[^A-Za-z0-9_-]", "", segments[-1]))
    name = " ".join(word.capitalize() for word in words if word)
    return clip(name or "Page", 80)


def detect_framework(stack: list[str], explicit: str) -> str:
    if explicit:
        return clip(explicit, 120)
    for item in stack:
        lowered = item.lower()
        if any(keyword in lowered for keyword in FRAMEWORK_KEYWORDS):
            return clip(item, 120)
    return "Not decided"


def file_ext(framework: str) -> str:
    lowered = framework.lower()
    return "jsx" if any(keyword in lowered for keyword in JSX_FRAMEWORKS) else "js"


def parse_routes(items: list[str]) -> list[dict]:
    routes, seen = [], set()
    for raw in items[:20]:
        text = raw.strip()
        if not text.startswith("/"):
            continue
        if ": " in text:
            path, purpose = text.rsplit(": ", 1)
        else:
            path, purpose = text, "Page from project data; confirm at review."
        path = clip(path.strip(), 120)
        if not path.startswith("/") or any(ch.isspace() for ch in path) or path in seen:
            continue
        seen.add(path)
        routes.append(
            {
                "path": path,
                "name": route_name(path),
                "purpose": clip(purpose.strip() or "Page from project data; confirm at review.", 300),
            }
        )
    return routes


def parse_components(items: list[str], ext: str) -> list[dict]:
    components, seen = [], set()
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
        file = f"src/App.{ext}" if name.lower() == "app" else f"src/components/{slug(name)}.{ext}"
        components.append(
            {
                "name": name,
                "responsibility": clip(
                    responsibility.strip() or "Candidate component from project data; confirm at review.",
                    300,
                ),
                "file": file,
            }
        )
    return components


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


def parse_api_calls(items: list[str]) -> list[dict]:
    calls, seen = [], set()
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
        purpose = clip((match.group(3) or "").strip() or "Call the backend endpoint from project data.", 300)
        calls.append({"method": method, "path": path, "purpose": purpose})
    return calls


def blueprint_files(ext: str, components: list[dict]) -> list[dict]:
    files = [
        {"path": "index.html", "purpose": "HTML entry for the single-page application."},
        {"path": f"src/main.{ext}", "purpose": "Client entry that mounts the application shell."},
    ]
    seen = {item["path"] for item in files}
    for component in components:
        if component["file"] not in seen and len(files) < MAX_FILES:
            seen.add(component["file"])
            files.append({"path": component["file"], "purpose": clip(f"Component source for {component['name']}.", 300)})
    return files
