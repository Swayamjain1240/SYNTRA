"""Task input extraction helpers for GENESIS role agents (GEN-02).

Role agents receive the same agent-task contract as every other agent. Project
context arrives through named inputs (for example ``project.stack`` or
``requirements.features``). The helpers below read those inputs without
treating their text as instructions.
"""

from __future__ import annotations

import json
import re

MAX_IDEA_CHARS = 4000
BULLET_RE = re.compile(r"^\s*(?:[-*\u2022]+|\d+[.)])\s*")
SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|[\n;]+")
PRIORITIES = ("must", "should", "could")
PRIORITY_PREFIX_RE = re.compile(r"^(must|should|could)\s*:\s*(.+)$", re.IGNORECASE)


def clip(text: object, limit: int) -> str:
    value = text if isinstance(text, str) else ""
    return value[:limit]


def default_priority(index: int) -> str:
    return PRIORITIES[min(index, len(PRIORITIES) - 1)]


def parse_priority_prefix(text: str) -> tuple[str | None, str]:
    """Return (priority, text) when the text starts with must:/should:/could:."""
    if not isinstance(text, str):
        return None, ""
    match = PRIORITY_PREFIX_RE.match(text.strip())
    if match:
        return match.group(1).lower(), match.group(2).strip()
    return None, text.strip()


def dedupe(items: list[str], *, max_items: int, item_max: int) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in items:
        if not isinstance(raw, str):
            continue
        text = raw.strip()
        if not text:
            continue
        text = text[:item_max]
        key = text.lower()
        if key in seen:
            continue
        seen.add(key)
        out.append(text)
        if len(out) >= max_items:
            break
    return out


def input_values(task: dict) -> dict[str, list[str]]:
    values: dict[str, list[str]] = {}
    for item in task.get("inputs") or []:
        if not isinstance(item, dict):
            continue
        name = item.get("name")
        description = item.get("description")
        if not isinstance(name, str) or not isinstance(description, str) or not description.strip():
            continue
        values.setdefault(name.strip().lower(), []).append(description.strip())
    return values


def first_input(values: dict[str, list[str]], names: list[str]) -> str:
    for name in names:
        for value in values.get(name.lower(), []):
            if value:
                return value
    return ""


def clean_list(text: object, *, max_items: int = 20, item_max: int = 300, max_chars: int = 4000) -> list[str]:
    """Parse a list input: JSON array of strings, or lines/semicolons with optional bullets."""
    raw = text.strip() if isinstance(text, str) else ""
    if not raw:
        return []
    raw = raw[:max_chars]
    if raw.startswith("["):
        try:
            parsed = json.loads(raw)
        except ValueError:
            parsed = None
        if isinstance(parsed, list):
            items = [value for value in parsed if isinstance(value, str)]
            return dedupe([BULLET_RE.sub("", item) for item in items], max_items=max_items, item_max=item_max)
    parts = re.split(r"[\n;]+", raw)
    return dedupe([BULLET_RE.sub("", part) for part in parts], max_items=max_items, item_max=item_max)


def sentences(text: object, *, max_items: int = 5, item_max: int = 300) -> list[str]:
    raw = text.strip() if isinstance(text, str) else ""
    if not raw:
        return []
    parts = [part.strip() for part in SENTENCE_SPLIT_RE.split(raw) if len(part.strip()) >= 3]
    return dedupe(parts, max_items=max_items, item_max=item_max)


def task_context(task: dict) -> dict:
    """Extract project context from named task inputs and task constraints."""
    values = input_values(task)
    objective = task.get("objective") if isinstance(task.get("objective"), str) else ""
    idea = first_input(values, ["requirements.idea", "project.objective", "workflow_objective"]) or objective
    stack = clean_list(
        first_input(values, ["project.stack", "requirements.stack"]),
        max_items=20,
        item_max=80,
    )
    constraints = clean_list(
        first_input(values, ["project.constraints", "requirements.constraints"]),
        max_items=20,
        item_max=300,
    )
    known = {c.lower() for c in constraints}
    for rule in task.get("constraints") or []:
        if isinstance(rule, str) and rule.strip() and len(constraints) < 20:
            text = rule.strip()[:300]
            if text.lower() not in known:
                known.add(text.lower())
                constraints.append(text)
    return {
        "idea": clip(idea.strip(), MAX_IDEA_CHARS),
        "objective": clip(objective.strip(), MAX_IDEA_CHARS),
        "stack": stack,
        "constraints": constraints,
        "features": clean_list(
            first_input(values, ["requirements.features", "project.features"]),
            max_items=20,
            item_max=160,
        ),
        "target_users": clean_list(
            first_input(values, ["requirements.target_users", "requirements.targetusers", "project.target_users", "project.targetusers"]),
            max_items=20,
            item_max=300,
        ),
        "success_metrics": clean_list(
            first_input(values, ["requirements.success_metrics", "project.success_metrics"]),
            max_items=20,
            item_max=300,
        ),
        "assumptions": clean_list(
            first_input(values, ["requirements.assumptions", "project.assumptions"]),
            max_items=20,
            item_max=300,
        ),
        "open_questions": clean_list(
            first_input(
                values,
                [
                    "requirements.unresolved_questions",
                    "requirements.unresolvedquestions",
                    "requirements.open_questions",
                    "project.open_questions",
                ],
            ),
            max_items=20,
            item_max=300,
        ),
        "functional": clean_list(
            first_input(values, ["requirements.functional", "requirements.functional_requirements"]),
            max_items=50,
            item_max=600,
        ),
        "non_functional": clean_list(
            first_input(values, ["requirements.non_functional", "requirements.nonfunctional"]),
            max_items=30,
            item_max=400,
        ),
        "requirements_summary": clip(
            first_input(values, ["requirements.summary", "requirements.approved_summary", "project.requirements_summary"]),
            2000,
        ).strip(),
        "entities": clean_list(
            first_input(values, ["design.entities", "requirements.entities"]),
            max_items=20,
            item_max=400,
        ),
        "relationships": clean_list(
            first_input(values, ["design.relationships", "requirements.relationships"]),
            max_items=20,
            item_max=300,
        ),
        "queries": clean_list(
            first_input(values, ["design.queries", "requirements.queries"]),
            max_items=20,
            item_max=300,
        ),
        "design_summary": clip(
            first_input(values, ["design.architecture", "design.architecture_summary", "design.summary"]),
            2000,
        ).strip(),
        "design_database": clip(
            first_input(values, ["design.database", "design.database_summary"]),
            2000,
        ).strip(),
    }


def context_lines(ctx: dict) -> list[str]:
    """Human-readable context block shared by the role prompts."""
    lines = [f"Idea: {ctx['idea']}"]
    if ctx["stack"]:
        lines.append("Stack preference: " + ", ".join(ctx["stack"]))
    if ctx["constraints"]:
        lines.append("Constraints: " + "; ".join(ctx["constraints"]))
    if ctx["features"]:
        lines.append("Requested features: " + "; ".join(ctx["features"]))
    if ctx["target_users"]:
        lines.append("Target users: " + "; ".join(ctx["target_users"]))
    if ctx["success_metrics"]:
        lines.append("Success metrics: " + "; ".join(ctx["success_metrics"]))
    if ctx["requirements_summary"]:
        lines.append("Approved requirements summary: " + ctx["requirements_summary"])
    if ctx["functional"]:
        lines.append("Functional requirements: " + clip("; ".join(ctx["functional"][:20]), 4000))
    if ctx["non_functional"]:
        lines.append("Non-functional requirements: " + clip("; ".join(ctx["non_functional"][:20]), 4000))
    if ctx["assumptions"]:
        lines.append("Assumptions: " + clip("; ".join(ctx["assumptions"][:20]), 2000))
    if ctx["open_questions"]:
        lines.append("Open questions: " + clip("; ".join(ctx["open_questions"][:20]), 2000))
    if ctx["entities"]:
        lines.append("Data entities: " + clip("; ".join(ctx["entities"][:20]), 2000))
    if ctx["relationships"]:
        lines.append("Data relationships: " + clip("; ".join(ctx["relationships"][:20]), 2000))
    if ctx["queries"]:
        lines.append("Query needs: " + clip("; ".join(ctx["queries"][:20]), 2000))
    if ctx["design_summary"]:
        lines.append("Approved architecture summary: " + ctx["design_summary"])
    if ctx["design_database"]:
        lines.append("Approved database summary: " + ctx["design_database"])
    return lines


def aegis_task_context(task: dict) -> dict:
    """Extract allowlisted AEGIS context from named task inputs.

    Only investigation metadata and role-specific analysis inputs are read.
    Evidence inputs (``evidence.*``) and unknown inputs are ignored so raw
    evidence content cannot reach an AEGIS role prompt or baseline through
    this path. The caller must still avoid putting real evidence in other text.
    """
    values = input_values(task)
    objective = task.get("objective") if isinstance(task.get("objective"), str) else ""
    investigation_objective = first_input(
        values,
        ["investigation.objective", "workflow_objective"],
    ) or objective
    constraints = clean_list(
        first_input(values, ["investigation.constraints"]),
        max_items=20,
        item_max=300,
    )
    known = {c.lower() for c in constraints}
    for rule in task.get("constraints") or []:
        if isinstance(rule, str) and rule.strip() and len(constraints) < 20:
            text = rule.strip()[:300]
            if text.lower() not in known:
                known.add(text.lower())
                constraints.append(text)
    return {
        "objective": clip(investigation_objective.strip(), MAX_IDEA_CHARS),
        "investigation_name": clip(first_input(values, ["investigation.name"]).strip(), 160),
        "incident_type": clip(first_input(values, ["investigation.incident_type"]).strip(), 80),
        "scope": clip(
            first_input(values, ["investigation.scope", "scope.summary"]).strip(),
            1000,
        ),
        "constraints": constraints,
        "assumptions": clean_list(
            first_input(values, ["investigation.assumptions"]),
            max_items=20,
            item_max=300,
        ),
        "open_questions": clean_list(
            first_input(
                values,
                ["investigation.open_questions", "investigation.unresolved_questions"],
            ),
            max_items=20,
            item_max=300,
        ),
        "indicators": clean_list(
            first_input(
                values,
                ["threat_intel.indicators", "intel.indicators", "investigation.indicators"],
            ),
            max_items=20,
            item_max=300,
        ),
        "findings": clean_list(
            first_input(
                values,
                ["threat_intel.findings", "intel.findings", "investigation.findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "intel_sources": clean_list(
            first_input(values, ["threat_intel.sources", "intel.sources"]),
            max_items=20,
            item_max=300,
        ),
        "intel_source": clip(
            first_input(values, ["threat_intel.source", "intel.source"]).strip(),
            200,
        ),
        "techniques": clean_list(
            first_input(values, ["threat_intel.techniques", "intel.techniques"]),
            max_items=20,
            item_max=160,
        ),
        "enrichment_scope": clip(
            first_input(values, ["threat_intel.scope", "threat_intel.enrichment_scope"]).strip(),
            160,
        ),
        "osint_sources": clean_list(
            first_input(values, ["osint.sources", "investigation.osint_sources"]),
            max_items=20,
            item_max=160,
        ),
        "osint_claims": clean_list(
            first_input(
                values,
                ["osint.claims", "osint.findings", "investigation.claims"],
            ),
            max_items=20,
            item_max=600,
        ),
        "osint_source": clip(
            first_input(values, ["osint.source", "investigation.osint_source"]).strip(),
            200,
        ),
        "collection_scope": clip(
            first_input(values, ["osint.scope", "osint.collection_scope"]).strip(),
            160,
        ),
        "network_telemetry": clean_list(
            first_input(
                values,
                ["network.telemetry", "network.flows", "network.observations", "investigation.network_telemetry"],
            ),
            max_items=20,
            item_max=300,
        ),
        "network_findings": clean_list(
            first_input(
                values,
                ["network.findings", "network.signals", "investigation.network_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "network_sources": clean_list(
            first_input(values, ["network.sources", "investigation.network_sources"]),
            max_items=20,
            item_max=160,
        ),
        "network_source": clip(
            first_input(values, ["network.source", "investigation.network_source"]).strip(),
            200,
        ),
        "network_scope": clip(
            first_input(values, ["network.scope", "network.monitoring_scope"]).strip(),
            160,
        ),
        "log_entries": clean_list(
            first_input(
                values,
                ["logs.entries", "logs.events", "logs.logs", "investigation.log_entries"],
            ),
            max_items=20,
            item_max=300,
        ),
        "log_correlations": clean_list(
            first_input(
                values,
                ["logs.correlations", "logs.findings", "investigation.log_correlations"],
            ),
            max_items=20,
            item_max=300,
        ),
        "log_sources": clean_list(
            first_input(values, ["logs.sources", "investigation.log_sources"]),
            max_items=20,
            item_max=160,
        ),
        "log_source": clip(
            first_input(values, ["logs.source", "investigation.log_source"]).strip(),
            200,
        ),
        "analysis_scope": clip(
            first_input(values, ["logs.scope", "logs.analysis_scope"]).strip(),
            160,
        ),
        "anomaly_observations": clean_list(
            first_input(
                values,
                ["anomaly.observations", "anomaly.patterns", "anomaly.signals", "investigation.anomalies"],
            ),
            max_items=20,
            item_max=300,
        ),
        "anomaly_findings": clean_list(
            first_input(
                values,
                ["anomaly.findings", "anomaly.notes", "investigation.anomaly_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "anomaly_sources": clean_list(
            first_input(values, ["anomaly.sources", "investigation.anomaly_sources"]),
            max_items=20,
            item_max=160,
        ),
        "anomaly_source": clip(
            first_input(values, ["anomaly.source", "investigation.anomaly_source"]).strip(),
            200,
        ),
        "detection_scope": clip(
            first_input(values, ["anomaly.scope", "anomaly.detection_scope"]).strip(),
            160,
        ),
        "vulnerability_assets": clean_list(
            first_input(values, ["vulnerability.assets", "vuln.assets"]),
            max_items=20,
            item_max=160,
        ),
        "vulnerability_weaknesses": clean_list(
            first_input(values, ["vulnerability.weaknesses", "vuln.weaknesses"]),
            max_items=20,
            item_max=300,
        ),
        "vulnerability_findings": clean_list(
            first_input(
                values,
                ["vulnerability.notes", "vulnerability.findings", "vuln.notes"],
            ),
            max_items=20,
            item_max=300,
        ),
        "vulnerability_sources": clean_list(
            first_input(values, ["vulnerability.sources", "vuln.sources"]),
            max_items=20,
            item_max=160,
        ),
        "vulnerability_source": clip(
            first_input(values, ["vulnerability.source", "vuln.source"]).strip(),
            200,
        ),
        "assessment_scope": clip(
            first_input(values, ["vulnerability.scope", "vulnerability.assessment_scope"]).strip(),
            160,
        ),
        "incident_hypotheses": clean_list(
            first_input(values, ["incident.hypotheses", "incident.notes", "investigation.hypotheses"]),
            max_items=20,
            item_max=600,
        ),
        "incident_findings": clean_list(
            first_input(
                values,
                ["incident.findings", "incident.observations", "investigation.incident_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "incident_sources": clean_list(
            first_input(values, ["incident.sources", "investigation.incident_sources"]),
            max_items=20,
            item_max=160,
        ),
        "incident_source": clip(
            first_input(values, ["incident.source", "investigation.incident_source"]).strip(),
            200,
        ),
        "investigation_scope": clip(
            first_input(values, ["incident.scope", "incident.investigation_scope"]).strip(),
            160,
        ),
        "forensics_artifacts": clean_list(
            first_input(
                values,
                ["forensics.artifacts", "forensics.items", "investigation.forensics_artifacts"],
            ),
            max_items=20,
            item_max=300,
        ),
        "forensics_findings": clean_list(
            first_input(
                values,
                ["forensics.notes", "forensics.findings", "investigation.forensics_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "forensics_sources": clean_list(
            first_input(values, ["forensics.sources", "investigation.forensics_sources"]),
            max_items=20,
            item_max=160,
        ),
        "forensics_source": clip(
            first_input(values, ["forensics.source", "investigation.forensics_source"]).strip(),
            200,
        ),
        "forensics_scope": clip(
            first_input(values, ["forensics.scope", "forensics.forensics_scope"]).strip(),
            160,
        ),
        "identity_events": clean_list(
            first_input(
                values,
                ["identity.events", "identity.access_events", "investigation.identity_events"],
            ),
            max_items=20,
            item_max=300,
        ),
        "identity_findings": clean_list(
            first_input(
                values,
                ["identity.findings", "identity.notes", "investigation.identity_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "identity_sources": clean_list(
            first_input(values, ["identity.sources", "investigation.identity_sources"]),
            max_items=20,
            item_max=160,
        ),
        "identity_source": clip(
            first_input(values, ["identity.source", "investigation.identity_source"]).strip(),
            200,
        ),
        "review_scope": clip(
            first_input(values, ["identity.scope", "identity.review_scope"]).strip(),
            160,
        ),
        "malware_samples": clean_list(
            first_input(
                values,
                ["malware.samples", "malware.artifacts", "investigation.malware_samples"],
            ),
            max_items=20,
            item_max=300,
        ),
        "malware_findings": clean_list(
            first_input(
                values,
                ["malware.findings", "malware.notes", "investigation.malware_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "malware_sources": clean_list(
            first_input(values, ["malware.sources", "investigation.malware_sources"]),
            max_items=20,
            item_max=160,
        ),
        "malware_source": clip(
            first_input(values, ["malware.source", "investigation.malware_source"]).strip(),
            200,
        ),
        "malware_scope": clip(
            first_input(values, ["malware.scope", "malware.triage_scope"]).strip(),
            160,
        ),
        "risk_risks": clean_list(
            first_input(values, ["risk.risks", "risk.entries", "investigation.risks"]),
            max_items=20,
            item_max=300,
        ),
        "risk_findings": clean_list(
            first_input(
                values,
                ["risk.findings", "risk.notes", "investigation.risk_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "risk_sources": clean_list(
            first_input(values, ["risk.sources", "investigation.risk_sources"]),
            max_items=20,
            item_max=160,
        ),
        "risk_source": clip(
            first_input(values, ["risk.source", "investigation.risk_source"]).strip(),
            200,
        ),
        "risk_scope": clip(
            first_input(values, ["risk.scope", "risk.assessment_scope"]).strip(),
            160,
        ),
        "compliance_controls": clean_list(
            first_input(
                values,
                ["compliance.controls", "compliance.requirements", "investigation.compliance_controls"],
            ),
            max_items=20,
            item_max=300,
        ),
        "compliance_findings": clean_list(
            first_input(
                values,
                ["compliance.findings", "compliance.notes", "investigation.compliance_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "compliance_sources": clean_list(
            first_input(values, ["compliance.sources", "investigation.compliance_sources"]),
            max_items=20,
            item_max=160,
        ),
        "compliance_source": clip(
            first_input(values, ["compliance.source", "investigation.compliance_source"]).strip(),
            200,
        ),
        "compliance_scope": clip(
            first_input(values, ["compliance.scope", "compliance.mapping_scope"]).strip(),
            160,
        ),
        "director_directives": clean_list(
            first_input(
                values,
                ["director.directives", "director.priorities", "security_director.directives", "investigation.strategy"],
            ),
            max_items=20,
            item_max=300,
        ),
        "director_escalations": clean_list(
            first_input(values, ["director.escalations", "security_director.escalations", "investigation.escalations"]),
            max_items=20,
            item_max=300,
        ),
        "director_findings": clean_list(
            first_input(values, ["director.findings", "director.notes", "investigation.director_findings"]),
            max_items=20,
            item_max=300,
        ),
        "director_sources": clean_list(
            first_input(values, ["director.sources", "investigation.director_sources"]),
            max_items=20,
            item_max=160,
        ),
        "director_source": clip(
            first_input(values, ["director.source", "investigation.director_source"]).strip(),
            200,
        ),
        "director_scope": clip(
            first_input(values, ["director.scope", "security_director.strategy_scope"]).strip(),
            160,
        ),
        "verification_checks": clean_list(
            first_input(
                values,
                ["verification.items", "verification.checks", "evidence_verification.items", "investigation.verification_items"],
            ),
            max_items=20,
            item_max=300,
        ),
        "verification_findings": clean_list(
            first_input(
                values,
                ["verification.findings", "verification.notes", "investigation.verification_findings"],
            ),
            max_items=20,
            item_max=300,
        ),
        "verification_sources": clean_list(
            first_input(values, ["verification.sources", "investigation.verification_sources"]),
            max_items=20,
            item_max=160,
        ),
        "verification_source": clip(
            first_input(values, ["verification.source", "investigation.verification_source"]).strip(),
            200,
        ),
        "verification_scope": clip(
            first_input(values, ["verification.scope", "verification.verification_scope"]).strip(),
            160,
        ),
        "reporting_findings": clean_list(
            first_input(values, ["reporting.findings", "report.findings", "investigation.report_findings"]),
            max_items=20,
            item_max=300,
        ),
        "reporting_remediations": clean_list(
            first_input(values, ["reporting.remediations", "report.remediations", "investigation.remediations"]),
            max_items=20,
            item_max=300,
        ),
        "reporting_sources": clean_list(
            first_input(values, ["reporting.sources", "investigation.report_sources"]),
            max_items=20,
            item_max=160,
        ),
        "reporting_source": clip(
            first_input(values, ["reporting.source", "investigation.report_source"]).strip(),
            200,
        ),
        "reporting_scope": clip(
            first_input(values, ["reporting.scope", "reporting.report_scope"]).strip(),
            160,
        ),
    }


def aegis_context_lines(ctx: dict) -> list[str]:
    """Bounded AEGIS context block shared by the AEGIS role prompts."""
    lines = [f"Investigation objective: {ctx['objective']}"]
    if ctx["investigation_name"]:
        lines.append("Investigation name: " + ctx["investigation_name"])
    if ctx["incident_type"]:
        lines.append("Incident type: " + ctx["incident_type"])
    if ctx["scope"]:
        lines.append("Scope context: " + ctx["scope"])
    if ctx["constraints"]:
        lines.append("Constraints: " + "; ".join(ctx["constraints"]))
    if ctx["assumptions"]:
        lines.append("Assumptions: " + clip("; ".join(ctx["assumptions"][:20]), 2000))
    if ctx["open_questions"]:
        lines.append("Open questions: " + clip("; ".join(ctx["open_questions"][:20]), 2000))
    if ctx["indicators"]:
        lines.append("Indicators: " + clip("; ".join(ctx["indicators"][:20]), 2000))
    if ctx["findings"]:
        lines.append("Findings: " + clip("; ".join(ctx["findings"][:20]), 2000))
    if ctx["intel_sources"]:
        lines.append("Threat-intelligence sources: " + clip("; ".join(ctx["intel_sources"][:20]), 2000))
    if ctx["intel_source"]:
        lines.append("Indicator source reference: " + ctx["intel_source"])
    if ctx["techniques"]:
        lines.append("Technique candidates: " + clip("; ".join(ctx["techniques"][:20]), 1600))
    if ctx["enrichment_scope"]:
        lines.append("Enrichment scope: " + ctx["enrichment_scope"])
    if ctx["osint_sources"]:
        lines.append("Candidate public sources: " + clip("; ".join(ctx["osint_sources"][:20]), 2000))
    if ctx["osint_claims"]:
        lines.append("Claims to assess: " + clip("; ".join(ctx["osint_claims"][:20]), 3000))
    if ctx["osint_source"]:
        lines.append("Claim source reference: " + ctx["osint_source"])
    if ctx["collection_scope"]:
        lines.append("Collection scope: " + ctx["collection_scope"])
    if ctx["network_telemetry"]:
        lines.append("Network telemetry: " + clip("; ".join(ctx["network_telemetry"][:20]), 3000))
    if ctx["network_findings"]:
        lines.append("Network observations: " + clip("; ".join(ctx["network_findings"][:20]), 3000))
    if ctx["network_sources"]:
        lines.append("Authorized network sources: " + clip("; ".join(ctx["network_sources"][:20]), 2000))
    if ctx["network_source"]:
        lines.append("Network source reference: " + ctx["network_source"])
    if ctx["network_scope"]:
        lines.append("Network monitoring scope: " + ctx["network_scope"])
    if ctx["log_entries"]:
        lines.append("Log entries: " + clip("; ".join(ctx["log_entries"][:20]), 3000))
    if ctx["log_correlations"]:
        lines.append("Log correlations: " + clip("; ".join(ctx["log_correlations"][:20]), 3000))
    if ctx["log_sources"]:
        lines.append("Log sources: " + clip("; ".join(ctx["log_sources"][:20]), 2000))
    if ctx["log_source"]:
        lines.append("Log source reference: " + ctx["log_source"])
    if ctx["analysis_scope"]:
        lines.append("Log analysis scope: " + ctx["analysis_scope"])
    if ctx["anomaly_observations"]:
        lines.append("Anomaly observations: " + clip("; ".join(ctx["anomaly_observations"][:20]), 3000))
    if ctx["anomaly_findings"]:
        lines.append("Anomaly notes: " + clip("; ".join(ctx["anomaly_findings"][:20]), 3000))
    if ctx["anomaly_sources"]:
        lines.append("Anomaly data sources: " + clip("; ".join(ctx["anomaly_sources"][:20]), 2000))
    if ctx["anomaly_source"]:
        lines.append("Anomaly source reference: " + ctx["anomaly_source"])
    if ctx["detection_scope"]:
        lines.append("Anomaly detection scope: " + ctx["detection_scope"])
    if ctx["vulnerability_assets"]:
        lines.append("Authorized assets: " + clip("; ".join(ctx["vulnerability_assets"][:20]), 2000))
    if ctx["vulnerability_weaknesses"]:
        lines.append("Known weaknesses: " + clip("; ".join(ctx["vulnerability_weaknesses"][:20]), 3000))
    if ctx["vulnerability_findings"]:
        lines.append("Vulnerability notes: " + clip("; ".join(ctx["vulnerability_findings"][:20]), 3000))
    if ctx["vulnerability_sources"]:
        lines.append("Vulnerability sources: " + clip("; ".join(ctx["vulnerability_sources"][:20]), 2000))
    if ctx["vulnerability_source"]:
        lines.append("Vulnerability source reference: " + ctx["vulnerability_source"])
    if ctx["assessment_scope"]:
        lines.append("Vulnerability assessment scope: " + ctx["assessment_scope"])
    if ctx["incident_hypotheses"]:
        lines.append("Incident hypotheses: " + clip("; ".join(ctx["incident_hypotheses"][:20]), 3000))
    if ctx["incident_findings"]:
        lines.append("Incident findings: " + clip("; ".join(ctx["incident_findings"][:20]), 3000))
    if ctx["incident_sources"]:
        lines.append("Incident sources: " + clip("; ".join(ctx["incident_sources"][:20]), 2000))
    if ctx["incident_source"]:
        lines.append("Incident source reference: " + ctx["incident_source"])
    if ctx["investigation_scope"]:
        lines.append("Incident investigation scope: " + ctx["investigation_scope"])
    if ctx["forensics_artifacts"]:
        lines.append("Forensic artifacts: " + clip("; ".join(ctx["forensics_artifacts"][:20]), 3000))
    if ctx["forensics_findings"]:
        lines.append("Forensic notes: " + clip("; ".join(ctx["forensics_findings"][:20]), 3000))
    if ctx["forensics_sources"]:
        lines.append("Forensic sources: " + clip("; ".join(ctx["forensics_sources"][:20]), 2000))
    if ctx["forensics_source"]:
        lines.append("Forensic source reference: " + ctx["forensics_source"])
    if ctx["forensics_scope"]:
        lines.append("Digital forensics scope: " + ctx["forensics_scope"])
    if ctx["identity_events"]:
        lines.append("Identity access events: " + clip("; ".join(ctx["identity_events"][:20]), 3000))
    if ctx["identity_findings"]:
        lines.append("Identity notes: " + clip("; ".join(ctx["identity_findings"][:20]), 3000))
    if ctx["identity_sources"]:
        lines.append("Identity data sources: " + clip("; ".join(ctx["identity_sources"][:20]), 2000))
    if ctx["identity_source"]:
        lines.append("Identity source reference: " + ctx["identity_source"])
    if ctx["review_scope"]:
        lines.append("Identity review scope: " + ctx["review_scope"])
    if ctx["malware_samples"]:
        lines.append("Malware samples: " + clip("; ".join(ctx["malware_samples"][:20]), 3000))
    if ctx["malware_findings"]:
        lines.append("Malware notes: " + clip("; ".join(ctx["malware_findings"][:20]), 3000))
    if ctx["malware_sources"]:
        lines.append("Malware sources: " + clip("; ".join(ctx["malware_sources"][:20]), 2000))
    if ctx["malware_source"]:
        lines.append("Malware source reference: " + ctx["malware_source"])
    if ctx["malware_scope"]:
        lines.append("Malware triage scope: " + ctx["malware_scope"])
    if ctx["risk_risks"]:
        lines.append("Risks: " + clip("; ".join(ctx["risk_risks"][:20]), 3000))
    if ctx["risk_findings"]:
        lines.append("Risk notes: " + clip("; ".join(ctx["risk_findings"][:20]), 3000))
    if ctx["risk_sources"]:
        lines.append("Risk sources: " + clip("; ".join(ctx["risk_sources"][:20]), 2000))
    if ctx["risk_source"]:
        lines.append("Risk source reference: " + ctx["risk_source"])
    if ctx["risk_scope"]:
        lines.append("Risk assessment scope: " + ctx["risk_scope"])
    if ctx["compliance_controls"]:
        lines.append("Controls and requirements: " + clip("; ".join(ctx["compliance_controls"][:20]), 3000))
    if ctx["compliance_findings"]:
        lines.append("Compliance notes: " + clip("; ".join(ctx["compliance_findings"][:20]), 3000))
    if ctx["compliance_sources"]:
        lines.append("Compliance sources: " + clip("; ".join(ctx["compliance_sources"][:20]), 2000))
    if ctx["compliance_source"]:
        lines.append("Compliance source reference: " + ctx["compliance_source"])
    if ctx["compliance_scope"]:
        lines.append("Compliance mapping scope: " + ctx["compliance_scope"])
    if ctx["director_directives"]:
        lines.append("Strategy directives: " + clip("; ".join(ctx["director_directives"][:20]), 3000))
    if ctx["director_escalations"]:
        lines.append("Escalations: " + clip("; ".join(ctx["director_escalations"][:20]), 3000))
    if ctx["director_findings"]:
        lines.append("Director notes: " + clip("; ".join(ctx["director_findings"][:20]), 3000))
    if ctx["director_sources"]:
        lines.append("Director sources: " + clip("; ".join(ctx["director_sources"][:20]), 2000))
    if ctx["director_source"]:
        lines.append("Director source reference: " + ctx["director_source"])
    if ctx["director_scope"]:
        lines.append("Strategy scope: " + ctx["director_scope"])
    if ctx["verification_checks"]:
        lines.append("Verification items: " + clip("; ".join(ctx["verification_checks"][:20]), 3000))
    if ctx["verification_findings"]:
        lines.append("Verification notes: " + clip("; ".join(ctx["verification_findings"][:20]), 3000))
    if ctx["verification_sources"]:
        lines.append("Verification sources: " + clip("; ".join(ctx["verification_sources"][:20]), 2000))
    if ctx["verification_source"]:
        lines.append("Verification source reference: " + ctx["verification_source"])
    if ctx["verification_scope"]:
        lines.append("Verification scope: " + ctx["verification_scope"])
    if ctx["reporting_findings"]:
        lines.append("Reporting findings: " + clip("; ".join(ctx["reporting_findings"][:20]), 3000))
    if ctx["reporting_remediations"]:
        lines.append("Remediations: " + clip("; ".join(ctx["reporting_remediations"][:20]), 3000))
    if ctx["reporting_sources"]:
        lines.append("Reporting sources: " + clip("; ".join(ctx["reporting_sources"][:20]), 2000))
    if ctx["reporting_source"]:
        lines.append("Reporting source reference: " + ctx["reporting_source"])
    if ctx["reporting_scope"]:
        lines.append("Reporting scope: " + ctx["reporting_scope"])
    return lines
