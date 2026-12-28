"""GENESIS and AEGIS role agents for the SYNTRA AI runtime (GEN-02, AEG-03)."""

from .executor import build_baseline, build_role_prompt, parse_json_object, run_default_task, run_role_task
from .roles import ROLE_DEFINITIONS, SCHEMA_BY_ROLE, normalize_role, role_for_task

__all__ = [
    "ROLE_DEFINITIONS",
    "SCHEMA_BY_ROLE",
    "build_baseline",
    "build_role_prompt",
    "normalize_role",
    "parse_json_object",
    "role_for_task",
    "run_default_task",
    "run_role_task",
]
