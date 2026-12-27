"""Shared parsing helpers for the DevOps, Cloud and Security Engineer baselines (GEN-08)."""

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
DEFAULT_NOT_DECIDED = "Not decided"
DEFAULT_CI_SYSTEM = "GitHub Actions"
SEVERITIES = ("high", "medium", "low", "unrated")


def safe_path(path: object) -> bool:
    if not isinstance(path, str):
        return False
    return bool(SAFE_PATH_RE.match(path)) and ".." not in path.split("/")


def slug(name: str, fallback: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return value or fallback


def file_ext(stack: list[str]) -> str:
    text = " ".join(stack).lower()
    for keywords, ext in EXT_BY_KEYWORD:
        if any(keyword in text for keyword in keywords):
            return ext
    return "js"


def parse_named_pairs(items: list[str], *, limit: int, fallback: str) -> list[dict]:
    """Parse lines ``Name: purpose`` into ``{name, purpose}`` objects."""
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


def parse_typed_pairs(
    items: list[str], *, limit: int, fallback: str, default_type: str = DEFAULT_NOT_DECIDED
) -> list[dict]:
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
            name, purpose, item_type = parts[0], parts[1], default_type
        else:
            name, purpose, item_type = text, "", default_type
        name = clip(name.strip(), 80)
        if not name or name.lower() in seen:
            continue
        seen.add(name.lower())
        rows.append(
            {
                "name": name,
                "type": clip(item_type.strip() or default_type, 80),
                "purpose": clip(purpose.strip() or fallback, 300),
            }
        )
    return rows


def parse_files(items: list[str]) -> list[dict]:
    """Parse lines ``path: purpose``; unsafe or duplicate paths are skipped."""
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


def make_files(entries: list[tuple[str, str]]) -> list[dict]:
    """Build blueprint file items, skipping unsafe or duplicate paths."""
    files, seen = [], set()
    for path, purpose in entries:
        if not safe_path(path) or path in seen or len(files) >= MAX_FILES:
            continue
        seen.add(path)
        files.append({"path": path, "purpose": clip(purpose, 300)})
    return files


def parse_findings(items: list[str], *, limit: int, fallback: str) -> list[dict]:
    """Parse lines ``Title: severity: recommendation``; unknown severities become undecided."""
    findings, seen = [], set()
    for raw in items[:limit]:
        text = raw.strip()
        if not text:
            continue
        parts = text.split(":", 2)
        if len(parts) == 3:
            title, raw_severity, recommendation = parts
        elif len(parts) == 2:
            title, recommendation, raw_severity = parts[0], parts[1], "unrated"
        else:
            title, recommendation, raw_severity = text, "", "unrated"
        title = clip(title.strip(), 120)
        if not title or title.lower() in seen:
            continue
        seen.add(title.lower())
        severity = raw_severity.strip().lower()
        findings.append(
            {
                "title": title,
                "severity": severity if severity in SEVERITIES else "unrated",
                "recommendation": clip(recommendation.strip() or fallback, 300),
            }
        )
    return findings
