"""Contract validation for the SYNTRA AI runtime (CORE-07).

Reads the same JSON Schema files as @syntra/contracts (packages/contracts/schemas/v1)
and applies the documented subset of keywords. Error entries carry path, rule and
message only; payload values are never echoed.
"""

from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path

from .env import find_project_root

UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.I)
DATE_TIME_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$")

SCHEMA_FILES = {
    "agent-task": "agent-task.schema.json",
    "agent-result": "agent-result.schema.json",
    "agent-permission-profile": "agent-permission-profile.schema.json",
    "product-brief": "product-brief.schema.json",
    "requirements-baseline": "requirements-baseline.schema.json",
    "architecture-proposal": "architecture-proposal.schema.json",
    "database-proposal": "database-proposal.schema.json",
    "frontend-implementation": "frontend-implementation.schema.json",
    "backend-implementation": "backend-implementation.schema.json",
    "ai-integration": "ai-integration.schema.json",
    "data-pipeline": "data-pipeline.schema.json",
    "devops-automation": "devops-automation.schema.json",
    "cloud-deployment": "cloud-deployment.schema.json",
    "security-review": "security-review.schema.json",
    "qa-test-plan": "qa-test-plan.schema.json",
    "performance-plan": "performance-plan.schema.json",
    "code-review": "code-review.schema.json",
    "documentation-plan": "documentation-plan.schema.json",
    "coordination-brief": "coordination-brief.schema.json",
    "project-plan": "project-plan.schema.json",
    "release-plan": "release-plan.schema.json",
    "threat-intel-brief": "threat-intel-brief.schema.json",
    "osint-assessment": "osint-assessment.schema.json",
    "network-monitoring-report": "network-monitoring-report.schema.json",
    "log-analysis-report": "log-analysis-report.schema.json",
    "anomaly-detection-report": "anomaly-detection-report.schema.json",
    "vulnerability-analysis-report": "vulnerability-analysis-report.schema.json",
    "incident-investigation-report": "incident-investigation-report.schema.json",
    "digital-forensics-report": "digital-forensics-report.schema.json",
    "identity-security-report": "identity-security-report.schema.json",
    "malware-analysis-report": "malware-analysis-report.schema.json",
    "risk-assessment-report": "risk-assessment-report.schema.json",
    "compliance-report": "compliance-report.schema.json",
    "security-director-brief": "security-director-brief.schema.json",
    "evidence-verification-report": "evidence-verification-report.schema.json",
    "security-report": "security-report.schema.json",
}


@lru_cache(maxsize=None)
def load_schema(schema_id: str) -> dict:
    root = find_project_root()
    path = root / "packages" / "contracts" / "schemas" / "v1" / SCHEMA_FILES[schema_id]
    return json.loads(path.read_text(encoding="utf-8"))


def _is_type(value: object, type_name: str) -> bool:
    if type_name == "object":
        return isinstance(value, dict)
    if type_name == "array":
        return isinstance(value, list)
    if type_name == "string":
        return isinstance(value, str)
    if type_name == "boolean":
        return isinstance(value, bool)
    if type_name == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if type_name == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if type_name == "null":
        return value is None
    return True


def _validate_node(schema: dict, value: object, path: str, errors: list[dict]) -> None:
    schema_type = schema.get("type")
    if schema_type is not None:
        types = schema_type if isinstance(schema_type, list) else [schema_type]
        if not any(_is_type(value, t) for t in types):
            errors.append({"path": path, "rule": "type", "message": "must be " + " or ".join(types)})
            return

    if "const" in schema and value != schema["const"]:
        errors.append({"path": path, "rule": "const", "message": "has an invalid value"})
    enum = schema.get("enum")
    if isinstance(enum, list) and value not in enum:
        errors.append({"path": path, "rule": "enum", "message": "must be one of: " + ", ".join(map(str, enum))})

    if isinstance(value, str):
        if "minLength" in schema and len(value) < schema["minLength"]:
            errors.append({"path": path, "rule": "minLength", "message": f"must have length >= {schema['minLength']}"})
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            errors.append({"path": path, "rule": "maxLength", "message": f"must have length <= {schema['maxLength']}"})
        pattern = schema.get("pattern")
        if pattern and not re.search(pattern, value):
            errors.append({"path": path, "rule": "pattern", "message": "has an invalid format"})
        if schema.get("format") == "uuid" and not UUID_RE.match(value):
            errors.append({"path": path, "rule": "format", "message": "must be a UUID"})
        if schema.get("format") == "date-time" and not DATE_TIME_RE.match(value):
            errors.append({"path": path, "rule": "format", "message": "must be a date-time"})

    if isinstance(value, (int, float)) and not isinstance(value, bool):
        if "minimum" in schema and value < schema["minimum"]:
            errors.append({"path": path, "rule": "minimum", "message": f"must be >= {schema['minimum']}"})
        if "maximum" in schema and value > schema["maximum"]:
            errors.append({"path": path, "rule": "maximum", "message": f"must be <= {schema['maximum']}"})

    if isinstance(value, list):
        if "minItems" in schema and len(value) < schema["minItems"]:
            errors.append({"path": path, "rule": "minItems", "message": f"must have at least {schema['minItems']} items"})
        if "maxItems" in schema and len(value) > schema["maxItems"]:
            errors.append({"path": path, "rule": "maxItems", "message": f"must have at most {schema['maxItems']} items"})
        if schema.get("uniqueItems"):
            seen = set()
            for index, item in enumerate(value):
                key = json.dumps(item, sort_keys=True)
                if key in seen:
                    errors.append({"path": f"{path}[{index}]", "rule": "uniqueItems", "message": "must not contain duplicates"})
                seen.add(key)
        if "items" in schema:
            for index, item in enumerate(value):
                _validate_node(schema["items"], item, f"{path}[{index}]", errors)

    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                errors.append({"path": f"{path}.{key}", "rule": "required", "message": "is required"})
        properties = schema.get("properties", {})
        for key, child in value.items():
            child_schema = properties.get(key)
            if child_schema is not None:
                _validate_node(child_schema, child, f"{path}.{key}", errors)
            elif schema.get("additionalProperties") is False:
                errors.append({"path": f"{path}.{key}", "rule": "additionalProperties", "message": "is not allowed"})


def validate_schema(schema_id: str, data: object) -> dict:
    if schema_id not in SCHEMA_FILES:
        return {"valid": False, "errors": [{"path": "$", "rule": "unknown_schema", "message": "unknown contract schema"}]}
    errors: list[dict] = []
    _validate_node(load_schema(schema_id), data, "$", errors)
    return {"valid": len(errors) == 0, "errors": errors}


def validate_agent_task(data: object) -> dict:
    return validate_schema("agent-task", data)


def validate_product_brief(data: object) -> dict:
    return validate_schema("product-brief", data)


def validate_requirements_baseline(data: object) -> dict:
    return validate_schema("requirements-baseline", data)


def validate_architecture_proposal(data: object) -> dict:
    return validate_schema("architecture-proposal", data)


def validate_database_proposal(data: object) -> dict:
    return validate_schema("database-proposal", data)


def _safe_path_errors(data: dict, fields: tuple[tuple[str, str], ...]) -> list[dict]:
    errors = []
    for field, key in fields:
        for index, item in enumerate(data.get(field) or []):
            value = item.get(key) if isinstance(item, dict) else None
            if isinstance(value, str) and ".." in value.split("/"):
                errors.append(
                    {
                        "path": f"$.{field}[{index}].{key}",
                        "rule": "safe_path",
                        "message": "must not contain parent directory segments",
                    }
                )
    return errors


def validate_frontend_implementation(data: object) -> dict:
    result = validate_schema("frontend-implementation", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"), ("components", "file")))
    return {"valid": False, "errors": errors} if errors else result


def validate_backend_implementation(data: object) -> dict:
    result = validate_schema("backend-implementation", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"), ("modules", "path")))
    return {"valid": False, "errors": errors} if errors else result


def validate_ai_integration(data: object) -> dict:
    result = validate_schema("ai-integration", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_data_pipeline(data: object) -> dict:
    result = validate_schema("data-pipeline", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_devops_automation(data: object) -> dict:
    result = validate_schema("devops-automation", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_cloud_deployment(data: object) -> dict:
    result = validate_schema("cloud-deployment", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_security_review(data: object) -> dict:
    result = validate_schema("security-review", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_qa_test_plan(data: object) -> dict:
    result = validate_schema("qa-test-plan", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_performance_plan(data: object) -> dict:
    result = validate_schema("performance-plan", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_code_review(data: object) -> dict:
    result = validate_schema("code-review", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_documentation_plan(data: object) -> dict:
    result = validate_schema("documentation-plan", data)
    if not result["valid"] or not isinstance(data, dict):
        return result
    errors = _safe_path_errors(data, (("files", "path"),))
    return {"valid": False, "errors": errors} if errors else result


def validate_coordination_brief(data: object) -> dict:
    return validate_schema("coordination-brief", data)


def validate_project_plan(data: object) -> dict:
    return validate_schema("project-plan", data)


def validate_release_plan(data: object) -> dict:
    return validate_schema("release-plan", data)


def validate_threat_intel_brief(data: object) -> dict:
    return validate_schema("threat-intel-brief", data)


def validate_osint_assessment(data: object) -> dict:
    return validate_schema("osint-assessment", data)


def validate_network_monitoring_report(data: object) -> dict:
    return validate_schema("network-monitoring-report", data)


def validate_log_analysis_report(data: object) -> dict:
    return validate_schema("log-analysis-report", data)


def validate_anomaly_detection_report(data: object) -> dict:
    return validate_schema("anomaly-detection-report", data)


def validate_vulnerability_analysis_report(data: object) -> dict:
    return validate_schema("vulnerability-analysis-report", data)


def validate_incident_investigation_report(data: object) -> dict:
    return validate_schema("incident-investigation-report", data)


def validate_digital_forensics_report(data: object) -> dict:
    return validate_schema("digital-forensics-report", data)


def validate_identity_security_report(data: object) -> dict:
    return validate_schema("identity-security-report", data)


def validate_malware_analysis_report(data: object) -> dict:
    return validate_schema("malware-analysis-report", data)


def validate_risk_assessment_report(data: object) -> dict:
    return validate_schema("risk-assessment-report", data)


def validate_compliance_report(data: object) -> dict:
    return validate_schema("compliance-report", data)


def validate_security_director_brief(data: object) -> dict:
    return validate_schema("security-director-brief", data)


def validate_evidence_verification_report(data: object) -> dict:
    return validate_schema("evidence-verification-report", data)


def validate_security_report(data: object) -> dict:
    return validate_schema("security-report", data)


def validate_agent_result(data: object) -> dict:
    result = validate_schema("agent-result", data)
    if result["valid"] and isinstance(data, dict) and data.get("status") in ("FAILED", "TIMED_OUT") and not data.get("error"):
        return {
            "valid": False,
            "errors": [{"path": "$.error", "rule": "required", "message": "error is required for FAILED or TIMED_OUT"}],
        }
    return result
