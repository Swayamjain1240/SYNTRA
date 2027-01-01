"""Role task executor for GENESIS and AEGIS role agents (GEN-02, AEG-03, AEG-04, AEG-05, AEG-06, AEG-07, AEG-08, AEG-09).

With the LLM Gateway disabled (default), role tasks return a deterministic
extractive baseline that is clearly marked ``mode: deterministic``. With the
gateway enabled, the role prompt is sent through the gateway and the model
answer must be valid JSON that matches the role output contract; any other
answer becomes a safe FAILED result with code ``invalid_role_output``.
"""

from __future__ import annotations

import json

from ..contracts import (
    validate_ai_integration,
    validate_architecture_proposal,
    validate_backend_implementation,
    validate_cloud_deployment,
    validate_code_review,
    validate_coordination_brief,
    validate_data_pipeline,
    validate_database_proposal,
    validate_devops_automation,
    validate_documentation_plan,
    validate_frontend_implementation,
    validate_performance_plan,
    validate_product_brief,
    validate_project_plan,
    validate_qa_test_plan,
    validate_release_plan,
    validate_osint_assessment,
    validate_network_monitoring_report,
    validate_log_analysis_report,
    validate_anomaly_detection_report,
    validate_vulnerability_analysis_report,
    validate_incident_investigation_report,
    validate_digital_forensics_report,
    validate_identity_security_report,
    validate_malware_analysis_report,
    validate_risk_assessment_report,
    validate_compliance_report,
    validate_security_director_brief,
    validate_evidence_verification_report,
    validate_security_report,
    validate_requirements_baseline,
    validate_security_review,
    validate_threat_intel_brief,
)
from ..llm.executor import ERROR_MESSAGES, build_prompt as build_generic_prompt
from ..llm.gateway import LlmError
from ..runtime import BaseExecutor
from . import (
    ai_engineer,
    anomaly_detection_agent,
    backend_engineer,
    business_analyst,
    ceo_coordinator,
    cloud_engineer,
    code_reviewer,
    compliance_agent,
    data_engineer,
    evidence_verification_agent,
    database_architect,
    devops_engineer,
    digital_forensics_agent,
    documentation_engineer,
    frontend_engineer,
    identity_security_agent,
    incident_investigator,
    log_analysis_agent,
    malware_analysis_agent,
    network_monitoring_agent,
    osint_agent,
    performance_engineer,
    product_manager,
    project_manager,
    qa_engineer,
    release_manager,
    risk_assessment_agent,
    security_director,
    security_engineer,
    security_reporting_agent,
    system_architect,
    threat_intelligence_agent,
    vulnerability_analysis_agent,
)
from .roles import ROLE_DEFINITIONS, role_for_task

ROLE_VALIDATORS = {
    "product-brief": validate_product_brief,
    "requirements-baseline": validate_requirements_baseline,
    "architecture-proposal": validate_architecture_proposal,
    "database-proposal": validate_database_proposal,
    "frontend-implementation": validate_frontend_implementation,
    "backend-implementation": validate_backend_implementation,
    "ai-integration": validate_ai_integration,
    "data-pipeline": validate_data_pipeline,
    "devops-automation": validate_devops_automation,
    "cloud-deployment": validate_cloud_deployment,
    "security-review": validate_security_review,
    "qa-test-plan": validate_qa_test_plan,
    "performance-plan": validate_performance_plan,
    "code-review": validate_code_review,
    "documentation-plan": validate_documentation_plan,
    "coordination-brief": validate_coordination_brief,
    "project-plan": validate_project_plan,
    "release-plan": validate_release_plan,
    "threat-intel-brief": validate_threat_intel_brief,
    "osint-assessment": validate_osint_assessment,
    "network-monitoring-report": validate_network_monitoring_report,
    "log-analysis-report": validate_log_analysis_report,
    "anomaly-detection-report": validate_anomaly_detection_report,
    "vulnerability-analysis-report": validate_vulnerability_analysis_report,
    "incident-investigation-report": validate_incident_investigation_report,
    "digital-forensics-report": validate_digital_forensics_report,
    "identity-security-report": validate_identity_security_report,
    "malware-analysis-report": validate_malware_analysis_report,
    "risk-assessment-report": validate_risk_assessment_report,
    "compliance-report": validate_compliance_report,
    "security-director-brief": validate_security_director_brief,
    "evidence-verification-report": validate_evidence_verification_report,
    "security-report": validate_security_report,
}


def _fallback_usage(task_class: str, error_code: str) -> dict:
    return {
        "provider": "none",
        "model": "none",
        "modelVersion": "none",
        "promptVersion": "unknown",
        "taskClass": task_class or "default",
        "status": "failed",
        "promptTokens": 0,
        "completionTokens": 0,
        "totalTokens": 0,
        "tokensEstimated": False,
        "latencyMs": 0,
        "estimatedCostUsd": 0.0,
        "costEstimated": True,
        "attempts": 0,
        "requestId": None,
        "errorCode": error_code,
        "redacted": False,
        "fallbackUsed": False,
        "fallbackProvider": None,
    }


def _failed_result(task: dict, role_key: str, code: str, message: str, *, executor: str, llm=None, model_called: bool = False) -> dict:
    metadata = {
        "runtime": "ai-runtime",
        "executor": executor,
        "role": role_key,
        "modelCalled": model_called,
        "toolCalled": False,
    }
    if llm is not None:
        metadata["llm"] = llm
    return {
        "contractVersion": task["contractVersion"],
        "taskId": task["taskId"],
        "workspaceId": task["workspaceId"],
        "agentId": task["agentId"],
        "status": "FAILED",
        "summary": "The role task did not complete.",
        "outputs": [],
        "artifacts": [],
        "metadata": metadata,
        "error": {"code": code, "message": message},
    }


def _human_summary(role_key: str, data: dict) -> str:
    if role_key == "product_manager":
        return (
            f"Product brief: {len(data['goals'])} goals, {len(data['features'])} features, "
            f"{len(data['openQuestions'])} open questions."
        )
    if role_key == "system_architect":
        return (
            f"Architecture proposal: {len(data['components'])} components, "
            f"{len(data['decisions'])} decisions, {len(data['unresolvedQuestions'])} open questions."
        )
    if role_key == "database_architect":
        return (
            f"Database proposal: {len(data['entities'])} entities, "
            f"{len(data['relationships'])} relationships, {len(data['queryPatterns'])} query patterns."
        )
    if role_key == "frontend_engineer":
        return (
            f"Frontend implementation: {len(data['routes'])} routes, "
            f"{len(data['components'])} components, {len(data['files'])} files."
        )
    if role_key == "backend_engineer":
        return (
            f"Backend implementation: {len(data['endpoints'])} endpoints, "
            f"{len(data['modules'])} modules, {len(data['files'])} files."
        )
    if role_key == "ai_engineer":
        return (
            f"AI integration: {len(data['features'])} features, "
            f"{len(data['workflows'])} workflows, {len(data['guardrails'])} guardrails."
        )
    if role_key == "data_engineer":
        return (
            f"Data pipeline: {len(data['sources'])} sources, "
            f"{len(data['transformations'])} transformations, {len(data['destinations'])} destinations."
        )
    if role_key == "devops_engineer":
        return (
            f"DevOps automation: {len(data['pipelines'])} pipelines, "
            f"{len(data['environments'])} environments, {len(data['checks'])} checks."
        )
    if role_key == "cloud_engineer":
        return (
            f"Cloud deployment: {len(data['components'])} components, "
            f"{len(data['environments'])} environments, {len(data['deploymentSteps'])} deployment steps."
        )
    if role_key == "security_engineer":
        return (
            f"Security review: {len(data['findings'])} findings, "
            f"{len(data['controls'])} controls, {len(data['tests'])} tests."
        )
    if role_key == "qa_engineer":
        return (
            f"QA test plan: {len(data['testCases'])} test cases, "
            f"{len(data['checks'])} checks, {len(data['tests'])} tests."
        )
    if role_key == "performance_engineer":
        return (
            f"Performance plan: {len(data['targets'])} targets, "
            f"{len(data['scenarios'])} scenarios, {len(data['tests'])} tests."
        )
    if role_key == "code_reviewer":
        return (
            f"Code review: {len(data['findings'])} findings, "
            f"{len(data['checklist'])} checklist items, {len(data['tests'])} tests."
        )
    if role_key == "documentation_engineer":
        return (
            f"Documentation plan: {len(data['documents'])} documents, "
            f"{len(data['files'])} files, {len(data['tests'])} checks."
        )
    if role_key == "ceo_coordinator":
        return (
            f"Coordination brief: {len(data['priorities'])} priorities, "
            f"{len(data['escalations'])} escalations, {len(data['decisions'])} decisions."
        )
    if role_key == "project_manager":
        return (
            f"Project plan: {len(data['milestones'])} milestones, "
            f"{len(data['dependencies'])} dependencies, {len(data['risks'])} risks."
        )
    if role_key == "release_manager":
        return (
            f"Release plan for version {data['version']}: {len(data['readinessChecks'])} readiness checks, "
            f"{len(data['steps'])} steps, {len(data['blockers'])} blockers."
        )
    if role_key == "threat_intelligence_agent":
        return (
            f"Threat intelligence brief: {len(data['indicators'])} indicators, "
            f"{len(data['enrichments'])} enrichments, {len(data['limitations'])} limitations."
        )
    if role_key == "osint_agent":
        return (
            f"OSINT assessment: {len(data['sources'])} sources, {len(data['findings'])} findings, "
            f"{len(data['limitations'])} limitations."
        )
    if role_key == "network_monitoring_agent":
        return (
            f"Network monitoring report: {len(data['telemetry'])} telemetry items, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "log_analysis_agent":
        return (
            f"Log analysis report: {len(data['events'])} events, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "anomaly_detection_agent":
        return (
            f"Anomaly detection report: {len(data['anomalies'])} anomalies, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "vulnerability_analysis_agent":
        return (
            f"Vulnerability analysis report: {len(data['assets'])} assets, "
            f"{len(data['weaknesses'])} weaknesses, {len(data['findings'])} findings."
        )
    if role_key == "incident_investigator":
        return (
            f"Incident investigation report: {len(data['hypotheses'])} hypotheses, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "digital_forensics_agent":
        return (
            f"Digital forensics report: {len(data['artifacts'])} artifacts, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "identity_security_agent":
        return (
            f"Identity security report: {len(data['accessEvents'])} access events, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "malware_analysis_agent":
        return (
            f"Malware analysis report: {len(data['samples'])} samples, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "risk_assessment_agent":
        return (
            f"Risk assessment report: {len(data['risks'])} risks, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "compliance_agent":
        return (
            f"Compliance report: {len(data['controls'])} controls, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "security_director":
        return (
            f"Security Director brief: {len(data['directives'])} directives, "
            f"{len(data['escalations'])} escalations, {len(data['findings'])} findings."
        )
    if role_key == "evidence_verification_agent":
        return (
            f"Evidence verification report: {len(data['checks'])} checks, "
            f"{len(data['findings'])} findings, {len(data['limitations'])} limitations."
        )
    if role_key == "security_reporting_agent":
        return (
            f"Security report: {len(data['findings'])} findings, "
            f"{len(data['remediations'])} remediations, {len(data['limitations'])} limitations."
        )
    return data["summary"]


def _success_result(task: dict, role_key: str, data: dict, *, executor: str, llm=None, model_called: bool = False) -> dict:
    definition = ROLE_DEFINITIONS[role_key]
    human = _human_summary(role_key, data)
    metadata = {
        "runtime": "ai-runtime",
        "executor": executor,
        "role": role_key,
        "roleSchema": definition["schema"],
        "mode": data["mode"],
        "modelCalled": model_called,
        "toolCalled": False,
        "structuredOutput": {"schema": definition["schema"], "data": data},
    }
    if llm is not None:
        metadata["llm"] = llm
    return {
        "contractVersion": task["contractVersion"],
        "taskId": task["taskId"],
        "workspaceId": task["workspaceId"],
        "agentId": task["agentId"],
        "status": "SUCCEEDED",
        "summary": human[:4000],
        "outputs": [{"name": definition["output_name"], "kind": "json", "summary": human[:2000]}],
        "artifacts": [],
        "metadata": metadata,
    }


def build_baseline(task: dict, role_key: str) -> dict:
    if role_key == "product_manager":
        return product_manager.build_product_brief(task)
    if role_key == "business_analyst":
        return business_analyst.build_requirements_baseline(task)
    if role_key == "system_architect":
        return system_architect.build_architecture_proposal(task)
    if role_key == "database_architect":
        return database_architect.build_database_proposal(task)
    if role_key == "frontend_engineer":
        return frontend_engineer.build_frontend_implementation(task)
    if role_key == "backend_engineer":
        return backend_engineer.build_backend_implementation(task)
    if role_key == "ai_engineer":
        return ai_engineer.build_ai_integration(task)
    if role_key == "data_engineer":
        return data_engineer.build_data_pipeline(task)
    if role_key == "devops_engineer":
        return devops_engineer.build_devops_automation(task)
    if role_key == "cloud_engineer":
        return cloud_engineer.build_cloud_deployment(task)
    if role_key == "security_engineer":
        return security_engineer.build_security_review(task)
    if role_key == "qa_engineer":
        return qa_engineer.build_qa_test_plan(task)
    if role_key == "performance_engineer":
        return performance_engineer.build_performance_plan(task)
    if role_key == "code_reviewer":
        return code_reviewer.build_code_review(task)
    if role_key == "ceo_coordinator":
        return ceo_coordinator.build_coordination_brief(task)
    if role_key == "project_manager":
        return project_manager.build_project_plan(task)
    if role_key == "release_manager":
        return release_manager.build_release_plan(task)
    if role_key == "threat_intelligence_agent":
        return threat_intelligence_agent.build_threat_intel_brief(task)
    if role_key == "osint_agent":
        return osint_agent.build_osint_assessment(task)
    if role_key == "network_monitoring_agent":
        return network_monitoring_agent.build_network_monitoring_report(task)
    if role_key == "log_analysis_agent":
        return log_analysis_agent.build_log_analysis_report(task)
    if role_key == "anomaly_detection_agent":
        return anomaly_detection_agent.build_anomaly_detection_report(task)
    if role_key == "vulnerability_analysis_agent":
        return vulnerability_analysis_agent.build_vulnerability_analysis_report(task)
    if role_key == "incident_investigator":
        return incident_investigator.build_incident_investigation_report(task)
    if role_key == "digital_forensics_agent":
        return digital_forensics_agent.build_digital_forensics_report(task)
    if role_key == "identity_security_agent":
        return identity_security_agent.build_identity_security_report(task)
    if role_key == "malware_analysis_agent":
        return malware_analysis_agent.build_malware_analysis_report(task)
    if role_key == "risk_assessment_agent":
        return risk_assessment_agent.build_risk_assessment_report(task)
    if role_key == "compliance_agent":
        return compliance_agent.build_compliance_report(task)
    if role_key == "security_director":
        return security_director.build_security_director_brief(task)
    if role_key == "evidence_verification_agent":
        return evidence_verification_agent.build_evidence_verification_report(task)
    if role_key == "security_reporting_agent":
        return security_reporting_agent.build_security_reporting_report(task)
    return documentation_engineer.build_documentation_plan(task)


def build_role_prompt(task: dict, role_key: str) -> str:
    if role_key == "product_manager":
        return product_manager.build_prompt(task)
    if role_key == "business_analyst":
        return business_analyst.build_prompt(task)
    if role_key == "system_architect":
        return system_architect.build_prompt(task)
    if role_key == "database_architect":
        return database_architect.build_prompt(task)
    if role_key == "frontend_engineer":
        return frontend_engineer.build_prompt(task)
    if role_key == "backend_engineer":
        return backend_engineer.build_prompt(task)
    if role_key == "ai_engineer":
        return ai_engineer.build_prompt(task)
    if role_key == "data_engineer":
        return data_engineer.build_prompt(task)
    if role_key == "devops_engineer":
        return devops_engineer.build_prompt(task)
    if role_key == "cloud_engineer":
        return cloud_engineer.build_prompt(task)
    if role_key == "security_engineer":
        return security_engineer.build_prompt(task)
    if role_key == "qa_engineer":
        return qa_engineer.build_prompt(task)
    if role_key == "performance_engineer":
        return performance_engineer.build_prompt(task)
    if role_key == "code_reviewer":
        return code_reviewer.build_prompt(task)
    if role_key == "ceo_coordinator":
        return ceo_coordinator.build_prompt(task)
    if role_key == "project_manager":
        return project_manager.build_prompt(task)
    if role_key == "release_manager":
        return release_manager.build_prompt(task)
    if role_key == "threat_intelligence_agent":
        return threat_intelligence_agent.build_prompt(task)
    if role_key == "osint_agent":
        return osint_agent.build_prompt(task)
    if role_key == "network_monitoring_agent":
        return network_monitoring_agent.build_prompt(task)
    if role_key == "log_analysis_agent":
        return log_analysis_agent.build_prompt(task)
    if role_key == "anomaly_detection_agent":
        return anomaly_detection_agent.build_prompt(task)
    if role_key == "vulnerability_analysis_agent":
        return vulnerability_analysis_agent.build_prompt(task)
    if role_key == "incident_investigator":
        return incident_investigator.build_prompt(task)
    if role_key == "digital_forensics_agent":
        return digital_forensics_agent.build_prompt(task)
    if role_key == "identity_security_agent":
        return identity_security_agent.build_prompt(task)
    if role_key == "malware_analysis_agent":
        return malware_analysis_agent.build_prompt(task)
    if role_key == "risk_assessment_agent":
        return risk_assessment_agent.build_prompt(task)
    if role_key == "compliance_agent":
        return compliance_agent.build_prompt(task)
    if role_key == "security_director":
        return security_director.build_prompt(task)
    if role_key == "evidence_verification_agent":
        return evidence_verification_agent.build_prompt(task)
    if role_key == "security_reporting_agent":
        return security_reporting_agent.build_prompt(task)
    return documentation_engineer.build_prompt(task)


def parse_json_object(text: object) -> dict | None:
    """Parse a JSON object from model text; markdown fences are tolerated."""
    if not isinstance(text, str):
        return None
    raw = text.strip()
    if raw.startswith("```"):
        lines = raw.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        raw = "\n".join(lines).strip()
    if not raw.startswith("{"):
        start = raw.find("{")
        end = raw.rfind("}")
        if start == -1 or end <= start:
            return None
        raw = raw[start : end + 1]
    try:
        parsed = json.loads(raw)
    except ValueError:
        return None
    return parsed if isinstance(parsed, dict) else None


def run_role_task(task: dict, role_key: str, gateway=None, policy: dict | None = None) -> dict:
    """Run one role task: deterministic baseline without a gateway, schema-checked LLM output with one."""
    definition = ROLE_DEFINITIONS[role_key]
    if gateway is None:
        data = build_baseline(task, role_key)
        check = ROLE_VALIDATORS[definition["schema"]](data)
        if not check["valid"]:
            return _failed_result(
                task,
                role_key,
                "invalid_role_output",
                "The role baseline did not match the role contract.",
                executor="role-baseline",
            )
        return _success_result(task, role_key, data, executor="role-baseline")

    raw_policy = policy if isinstance(policy, dict) else {}
    task_class = raw_policy.get("taskClass") if isinstance(raw_policy.get("taskClass"), str) and raw_policy.get("taskClass") else definition["task_class"]
    allowed = raw_policy.get("allowedProviders") if isinstance(raw_policy.get("allowedProviders"), list) else []
    max_tokens = raw_policy.get("maxTokens") if isinstance(raw_policy.get("maxTokens"), int) else None
    try:
        out = gateway.generate(
            task_class=task_class[:80],
            prompt=build_role_prompt(task, role_key),
            allowed_providers=allowed,
            max_tokens=max_tokens,
            division=task.get("division"),
        )
    except LlmError as exc:
        code = exc.code if exc.code in ERROR_MESSAGES else "provider_error"
        usage = exc.usage if isinstance(exc.usage, dict) else _fallback_usage(task_class, code)
        return _failed_result(
            task,
            role_key,
            code,
            ERROR_MESSAGES[code],
            executor="llm-gateway",
            llm=usage,
            model_called=True,
        )

    usage = out.get("usage") if isinstance(out, dict) else None
    parsed = parse_json_object(out.get("text") if isinstance(out, dict) else None)
    if parsed is None:
        return _failed_result(
            task,
            role_key,
            "invalid_role_output",
            "The model response was not a JSON object for this role.",
            executor="llm-gateway",
            llm=usage,
            model_called=True,
        )
    # Protocol fields are set by the runtime; all content fields must pass the contract.
    data = dict(parsed)
    data["contractVersion"] = "1.0"
    data["role"] = role_key
    data["mode"] = "llm"
    check = ROLE_VALIDATORS[definition["schema"]](data)
    if not check["valid"]:
        return _failed_result(
            task,
            role_key,
            "invalid_role_output",
            "The model response did not match the role output contract.",
            executor="llm-gateway",
            llm=usage,
            model_called=True,
        )
    return _success_result(task, role_key, data, executor="llm-gateway", llm=usage, model_called=True)


def run_default_task(task: dict, gateway=None, policy: dict | None = None) -> dict:
    """Choose the executor: division role baseline/LLM, generic LLM gateway, or base executor."""
    role_key = role_for_task(task)
    if role_key is not None:
        return run_role_task(task, role_key, gateway=gateway, policy=policy)
    if gateway is not None:
        from ..llm.executor import run_llm_task

        return run_llm_task(task, gateway, policy)
    return BaseExecutor()(task)
