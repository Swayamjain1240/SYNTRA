"""Conservative secret redaction before a prompt leaves SYNTRA (CORE-08).

This is a safety net, not a guarantee. Do not send private or confidential
content to the experimental provider. Redaction replaces matches with a safe
marker and reports whether the text changed.
"""

from __future__ import annotations

import re

_PATTERNS = (
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._\-]{8,}"), r"\1[REDACTED]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b"), "[REDACTED_JWT]"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{8,}\b"), "[REDACTED_KEY]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[REDACTED_KEY]"),
    (re.compile(r"(://[^/\s:@]+:)[^@\s/]+@"), r"\1[REDACTED]@"),
    (
        re.compile(r"(?i)\b(password|passwd|secret|api[_-]?key|token)\s*([:=])\s*[^\s,;]+"),
        r"\1\2[REDACTED]",
    ),
)


def redact_text(text: str) -> tuple[str, bool]:
    """Return (redacted text, changed). Works on plain text only."""
    if not isinstance(text, str):
        return "", False
    output = text
    for pattern, replacement in _PATTERNS:
        output = pattern.sub(replacement, output)
    return output, output != text
