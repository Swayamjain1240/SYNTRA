"""GENESIS role catalog for the Product Manager and Business Analyst agents (GEN-02).

Role behavior is selected from the task metadata field ``agentRole``. Only
GENESIS tasks run a role executor; all other tasks keep the CORE executor.
"""

from __future__ import annotations

import re

SCHEMA_BY_ROLE = {
    "product_manager": "product-brief",
    "business_analyst": "requirements-baseline",
}

ROLE_DEFINITIONS = {
    "product_manager": {
        "key": "product_manager",
        "title": "Product Manager",
        "task_class": "planning",
        "schema": "product-brief",
        "output_name": "product_brief",
        "instructions": [
            "You are the SYNTRA GENESIS Product Manager.",
            "Analyze the project idea and produce a product brief for human review.",
            "Return one JSON object only. Do not use markdown fences or extra text.",
            "Required keys: contractVersion (\"1.0\"), role (\"product_manager\"), mode (\"llm\"), "
            "summary, goals, targetUsers, features, successMetrics, assumptions, openQuestions.",
            "features is a list of objects with name, priority (must|should|could) and value.",
            "All other lists are lists of short strings (1-300 characters).",
            "Goals, users, metrics, assumptions and questions must follow from the given project data. "
            "Do not invent facts; put missing decisions in openQuestions.",
        ],
    },
    "business_analyst": {
        "key": "business_analyst",
        "title": "Business Analyst",
        "task_class": "planning",
        "schema": "requirements-baseline",
        "output_name": "requirements_baseline",
        "instructions": [
            "You are the SYNTRA GENESIS Business Analyst.",
            "Turn the project idea and context into a requirements baseline for human review.",
            "Return one JSON object only. Do not use markdown fences or extra text.",
            "Required keys: contractVersion (\"1.0\"), role (\"business_analyst\"), mode (\"llm\"), "
            "summary, functionalRequirements, nonFunctionalRequirements, constraints, assumptions, "
            "unresolvedQuestions.",
            "functionalRequirements items need id (FR-01..), title, description, priority "
            "(must|should|could) and acceptanceCriteria (1-5 strings).",
            "nonFunctionalRequirements items need id (NFR-01..), category "
            "(security|performance|reliability|maintainability|usability|portability|compliance|other) "
            "and statement.",
            "Constraints, assumptions and unresolvedQuestions are lists of short strings. "
            "Do not invent facts; put missing decisions in unresolvedQuestions.",
        ],
    },
}

_ROLE_KEY_RE = re.compile(r"[\s-]+")


def normalize_role(value: object) -> str | None:
    """Map a free-text role title to a known GENESIS role key."""
    if not isinstance(value, str):
        return None
    key = _ROLE_KEY_RE.sub("_", value.strip().lower())
    return key if key in ROLE_DEFINITIONS else None


def role_for_task(task: object) -> str | None:
    """Return the GENESIS role key for a task, or None for non-role tasks."""
    if not isinstance(task, dict) or task.get("division") != "genesis":
        return None
    metadata = task.get("metadata")
    if not isinstance(metadata, dict):
        return None
    return normalize_role(metadata.get("agentRole"))
