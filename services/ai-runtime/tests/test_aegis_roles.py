import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents import run_default_task, run_role_task  # noqa: E402
from app.agents.roles import normalize_role, role_for_task  # noqa: E402
from app.contracts import (  # noqa: E402
    validate_agent_result,
    validate_anomaly_detection_report,
    validate_compliance_report,
    validate_digital_forensics_report,
    validate_identity_security_report,
    validate_incident_investigation_report,
    validate_log_analysis_report,
    validate_malware_analysis_report,
    validate_network_monitoring_report,
    validate_osint_assessment,
    validate_risk_assessment_report,
    validate_security_director_brief,
    validate_evidence_verification_report,
    validate_security_report,
    validate_threat_intel_brief,
    validate_vulnerability_analysis_report,
)

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"


def task(agent_role, extra=None, division="aegis"):
    inputs = [
        {"name": "investigation.name", "description": "Suspicious login"},
        {"name": "investigation.objective", "description": "Investigate repeated failed logins."},
        {"name": "investigation.incident_type", "description": "incident"},
        {"name": "investigation.scope", "description": "auth-logs asset only; 2026-12-01 to 2026-12-02"},
        {"name": "workflow_objective", "description": "Enrich findings for the suspicious login case."},
    ]
    inputs.extend(extra or [])
    return {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "workflowId": ID3,
        "agentId": ID1,
        "division": division,
        "objective": "Assess the suspicious login case.",
        "inputs": inputs,
        "constraints": ["Do not send evidence to an external provider."],
        "metadata": {"agentRole": agent_role},
    }


class FakeGateway:
    def __init__(self, payload):
        self.payload = payload
        self.prompts = []
        self.calls = []

    def generate(self, task_class, prompt, allowed_providers=None, max_tokens=None, division=None):
        self.calls.append({"task_class": task_class, "prompt": prompt, "allowed_providers": allowed_providers, "max_tokens": max_tokens, "division": division})
        self.prompts.append((task_class, prompt))
        text = self.payload if isinstance(self.payload, str) else json.dumps(self.payload)
        return {"text": text, "usage": {"provider": "fake", "model": "fake", "status": "ok"}}


class AegisRoleTests(unittest.TestCase):
    def test_role_titles_normalize_and_route_only_inside_aegis(self):
        self.assertEqual(normalize_role("Threat Intelligence Agent"), "threat_intelligence_agent")
        self.assertEqual(normalize_role("threat-intelligence-agent"), "threat_intelligence_agent")
        self.assertEqual(normalize_role("OSINT Agent"), "osint_agent")
        self.assertEqual(normalize_role("osint-agent"), "osint_agent")
        self.assertEqual(normalize_role("Network Monitoring Agent"), "network_monitoring_agent")
        self.assertEqual(normalize_role("network-monitoring-agent"), "network_monitoring_agent")
        self.assertEqual(normalize_role("Log Analysis Agent"), "log_analysis_agent")
        self.assertEqual(normalize_role("log-analysis-agent"), "log_analysis_agent")
        self.assertEqual(normalize_role("Anomaly Detection Agent"), "anomaly_detection_agent")
        self.assertEqual(normalize_role("anomaly-detection-agent"), "anomaly_detection_agent")
        self.assertEqual(normalize_role("Vulnerability Analysis Agent"), "vulnerability_analysis_agent")
        self.assertEqual(normalize_role("vulnerability-analysis-agent"), "vulnerability_analysis_agent")
        self.assertEqual(normalize_role("Incident Investigator"), "incident_investigator")
        self.assertEqual(normalize_role("incident-investigator"), "incident_investigator")
        self.assertEqual(normalize_role("Digital Forensics Agent"), "digital_forensics_agent")
        self.assertEqual(normalize_role("digital-forensics-agent"), "digital_forensics_agent")
        self.assertEqual(normalize_role("Identity Security Agent"), "identity_security_agent")
        self.assertEqual(normalize_role("identity-security-agent"), "identity_security_agent")
        self.assertEqual(normalize_role("Malware Analysis Agent"), "malware_analysis_agent")
        self.assertEqual(normalize_role("malware-analysis-agent"), "malware_analysis_agent")
        self.assertEqual(normalize_role("Risk Assessment Agent"), "risk_assessment_agent")
        self.assertEqual(normalize_role("risk-assessment-agent"), "risk_assessment_agent")
        self.assertEqual(normalize_role("Compliance Agent"), "compliance_agent")
        self.assertEqual(normalize_role("compliance-agent"), "compliance_agent")
        self.assertEqual(normalize_role("Security Director"), "security_director")
        self.assertEqual(normalize_role("security-director"), "security_director")
        self.assertEqual(normalize_role("Evidence Verification Agent"), "evidence_verification_agent")
        self.assertEqual(normalize_role("evidence-verification-agent"), "evidence_verification_agent")
        self.assertEqual(normalize_role("Security Reporting Agent"), "security_reporting_agent")
        self.assertEqual(normalize_role("security-reporting-agent"), "security_reporting_agent")
        self.assertEqual(role_for_task(task("Threat Intelligence Agent")), "threat_intelligence_agent")
        self.assertEqual(role_for_task(task("OSINT Agent")), "osint_agent")
        self.assertEqual(role_for_task(task("Network Monitoring Agent")), "network_monitoring_agent")
        self.assertEqual(role_for_task(task("Log Analysis Agent")), "log_analysis_agent")
        self.assertEqual(role_for_task(task("Anomaly Detection Agent")), "anomaly_detection_agent")
        self.assertEqual(role_for_task(task("Vulnerability Analysis Agent")), "vulnerability_analysis_agent")
        self.assertEqual(role_for_task(task("Incident Investigator")), "incident_investigator")
        self.assertEqual(role_for_task(task("Digital Forensics Agent")), "digital_forensics_agent")
        self.assertEqual(role_for_task(task("Identity Security Agent")), "identity_security_agent")
        self.assertEqual(role_for_task(task("Malware Analysis Agent")), "malware_analysis_agent")
        self.assertEqual(role_for_task(task("Risk Assessment Agent")), "risk_assessment_agent")
        self.assertEqual(role_for_task(task("Compliance Agent")), "compliance_agent")
        self.assertEqual(role_for_task(task("Security Director")), "security_director")
        self.assertEqual(role_for_task(task("Evidence Verification Agent")), "evidence_verification_agent")
        self.assertEqual(role_for_task(task("Security Reporting Agent")), "security_reporting_agent")
        self.assertIsNone(role_for_task(task("Release Manager")))
        self.assertIsNone(role_for_task(task("Threat Intelligence Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Network Monitoring Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Log Analysis Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Anomaly Detection Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Vulnerability Analysis Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Incident Investigator", division="genesis")))
        self.assertIsNone(role_for_task(task("Digital Forensics Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Identity Security Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Malware Analysis Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Risk Assessment Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Compliance Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Security Director", division="genesis")))
        self.assertIsNone(role_for_task(task("Evidence Verification Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Security Reporting Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Product Manager", division="aegis")))
        genesis_threat = task("Threat Intelligence Agent")
        genesis_threat["division"] = "genesis"
        self.assertIsNone(role_for_task(genesis_threat))

    def test_threat_intel_baseline_is_extractive_and_unconfirmed(self):
        extra = [
            {
                "name": "threat_intel.indicators",
                "description": "ip: 203.0.113.5\ndomain: evil.example\nT1071.001\nplain-marker",
            },
            {"name": "threat_intel.findings", "description": "Repeated failed logins from one address"},
            {"name": "threat_intel.sources", "description": "Local case notes"},
            {"name": "threat_intel.source", "description": "CASE-42 notes"},
            {"name": "threat_intel.techniques", "description": "T1071.001"},
            {"name": "threat_intel.scope", "description": "Login findings"},
        ]
        result = run_role_task(task("Threat Intelligence Agent", extra), "threat_intelligence_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "threat-intel-brief")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "threat_intel_brief")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_threat_intel_brief(data)["valid"], data)
        self.assertEqual(data["enrichmentScope"], "Login findings")
        self.assertEqual(
            [(i["value"], i["type"]) for i in data["indicators"]],
            [
                ("203.0.113.5", "ip"),
                ("evil.example", "domain"),
                ("T1071.001", "technique"),
                ("plain-marker", "other"),
            ],
        )
        self.assertTrue(all(i["confidence"] == "unconfirmed" for i in data["indicators"]))
        self.assertTrue(all(i["source"] == "CASE-42 notes" for i in data["indicators"]))
        self.assertEqual(len(data["enrichments"]), 1)
        self.assertEqual(data["enrichments"][0]["finding"], "Repeated failed logins from one address")
        self.assertEqual(data["enrichments"][0]["confidence"], "unconfirmed")
        self.assertEqual(data["sources"], ["Local case notes"])
        self.assertTrue(any("No external threat-intelligence provider was queried" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_threat_intel_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Threat Intelligence Agent"), "threat_intelligence_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_threat_intel_brief(data)["valid"], data)
        self.assertEqual(data["indicators"], [])
        self.assertEqual(data["enrichments"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which indicators or findings need threat-intelligence enrichment?", data["unresolvedQuestions"])
        self.assertIn("Which approved threat-intelligence sources may be used?", data["unresolvedQuestions"])
        self.assertTrue(any("No external threat-intelligence provider was queried" in item for item in data["limitations"]))

    def test_osint_baseline_separates_sources_and_claim_basis(self):
        extra = [
            {"name": "osint.scope", "description": "Permitted public records"},
            {"name": "osint.sources", "description": "Company registry\nSecurity news\nGitHub repository\nSocial media page"},
            {
                "name": "osint.claims",
                "description": "observed: Certificate issued on 2026-12-01\ninferred: Domain may be related\nUnverified link",
            },
            {"name": "osint.source", "description": "Public filing 2026-12-01"},
        ]
        result = run_role_task(task("OSINT Agent", extra), "osint_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "osint-assessment")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertEqual(result["outputs"][0]["name"], "osint_assessment")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_osint_assessment(data)["valid"], data)
        self.assertEqual(data["collectionScope"], "Permitted public records")
        self.assertEqual(
            [(s["name"], s["type"], s["reliability"]) for s in data["sources"]],
            [
                ("Company registry", "registry", "unknown"),
                ("Security news", "news", "unknown"),
                ("GitHub repository", "code_repository", "unknown"),
                ("Social media page", "social_media", "unknown"),
            ],
        )
        self.assertEqual(
            [(f["basis"], f["claim"]) for f in data["findings"]],
            [
                ("observed", "Certificate issued on 2026-12-01"),
                ("inferred", "Domain may be related"),
                ("hypothesis", "Unverified link"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertTrue(all(f["source"] == "Public filing 2026-12-01" for f in data["findings"]))
        self.assertTrue(any("No public-source collection was performed" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_osint_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("OSINT Agent"), "osint_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_osint_assessment(data)["valid"], data)
        self.assertEqual(data["sources"], [])
        self.assertEqual(data["findings"], [])
        self.assertIn("Which permitted public sources may be assessed?", data["unresolvedQuestions"])
        self.assertIn("Which claims need public-source verification?", data["unresolvedQuestions"])
        self.assertTrue(any("No public-source collection was performed" in item for item in data["limitations"]))

    def test_llm_path_uses_contract_and_never_sends_evidence_inputs(self):
        payload = {
            "summary": "Threat intelligence brief from the gateway.",
            "enrichmentScope": "Suspicious login investigation",
            "indicators": [],
            "enrichments": [],
            "sources": [],
            "limitations": ["No external provider was queried."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Threat Intelligence Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "threat_intelligence_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["roleSchema"], "threat-intel-brief")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_threat_intel_brief(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "threat_intelligence_agent",
            gateway=FakeGateway({**payload, "enrichmentScope": ""}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")
        self.assertNotIn("enrichmentScope", bad["error"]["message"])

    def test_osint_llm_path_is_schema_checked_and_ignores_evidence_inputs(self):
        payload = {
            "summary": "OSINT assessment from the gateway.",
            "collectionScope": "Permitted public sources",
            "sources": [],
            "findings": [],
            "limitations": ["No public-source collection was performed."],
            "assumptions": [],
            "unresolvedQuestions": ["Which sources may be assessed?"],
        }
        gateway = FakeGateway(payload)
        data = task(
            "OSINT Agent",
            [{"name": "evidence.raw", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "osint_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "osint-assessment")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertTrue(validate_osint_assessment(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.raw", prompt)

        bad = run_role_task(
            data,
            "osint_agent",
            gateway=FakeGateway({**payload, "findings": [{"claim": "x", "basis": "rumor"}]}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_network_monitoring_baseline_marks_protocols_and_unconfirmed(self):
        extra = [
            {"name": "network.scope", "description": "Authorized gateway telemetry"},
            {
                "name": "network.telemetry",
                "description": "tcp: 203.0.113.10:443 -> 198.51.100.20:443\nDNS query to example.test via port 53\nUDP heartbeat",
            },
            {
                "name": "network.findings",
                "description": "observed: Multiple outbound connections to one address\ninferred: Possible beaconing\na plain signal",
            },
            {"name": "network.sources", "description": "Firewall flow summary"},
            {"name": "network.source", "description": "FLOW-2026-12-01"},
        ]
        result = run_role_task(task("Network Monitoring Agent", extra), "network_monitoring_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "network-monitoring-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "network_monitoring_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_network_monitoring_report(data)["valid"], data)
        self.assertEqual(data["monitoringScope"], "Authorized gateway telemetry")
        self.assertEqual(
            [(t["value"], t["protocol"]) for t in data["telemetry"]],
            [
                ("203.0.113.10:443 -> 198.51.100.20:443", "tcp"),
                ("DNS query to example.test via port 53", "dns"),
                ("UDP heartbeat", "udp"),
            ],
        )
        self.assertTrue(all(t["confidence"] == "unconfirmed" for t in data["telemetry"]))
        self.assertTrue(all(t["source"] == "FLOW-2026-12-01" for t in data["telemetry"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Multiple outbound connections to one address"),
                ("inferred", "Possible beaconing"),
                ("hypothesis", "a plain signal"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Firewall flow summary"])
        self.assertTrue(any("No live network capture" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_network_monitoring_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Network Monitoring Agent"), "network_monitoring_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_network_monitoring_report(data)["valid"], data)
        self.assertEqual(data["telemetry"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn(
            "Which authorized network telemetry or observations need review?",
            data["unresolvedQuestions"],
        )
        self.assertIn("Which authorized network telemetry sources may be used?", data["unresolvedQuestions"])
        self.assertTrue(any("No live network capture" in item for item in data["limitations"]))

    def test_log_analysis_baseline_marks_levels_and_classifications(self):
        extra = [
            {"name": "logs.scope", "description": "Auth and application logs"},
            {
                "name": "logs.entries",
                "description": "error: Login failed for user demo\nWARN: Slow query detected\nplain marker",
            },
            {
                "name": "logs.correlations",
                "description": "observed: Repeated login failures from one client\ninferred: Possible password spray\nUnverified pattern",
            },
            {"name": "logs.sources", "description": "Authentication log summary"},
            {"name": "logs.source", "description": "LOG-2026-12-01"},
        ]
        result = run_role_task(task("Log Analysis Agent", extra), "log_analysis_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "log-analysis-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "log_analysis_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_log_analysis_report(data)["valid"], data)
        self.assertEqual(data["analysisScope"], "Auth and application logs")
        self.assertEqual(
            [(e["value"], e["level"]) for e in data["events"]],
            [
                ("Login failed for user demo", "error"),
                ("Slow query detected", "warning"),
                ("plain marker", "unknown"),
            ],
        )
        self.assertTrue(all(e["confidence"] == "unconfirmed" for e in data["events"]))
        self.assertTrue(all(e["source"] == "LOG-2026-12-01" for e in data["events"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Repeated login failures from one client"),
                ("inferred", "Possible password spray"),
                ("hypothesis", "Unverified pattern"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Authentication log summary"])
        self.assertTrue(any("No log files or raw evidence were opened" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_log_analysis_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Log Analysis Agent"), "log_analysis_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_log_analysis_report(data)["valid"], data)
        self.assertEqual(data["events"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which log entries or correlations need review?", data["unresolvedQuestions"])
        self.assertIn("Which system or application log sources may be used?", data["unresolvedQuestions"])
        self.assertTrue(any("No log files or raw evidence were opened" in item for item in data["limitations"]))

    def test_network_monitoring_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Network monitoring report from the gateway.",
            "monitoringScope": "Authorized gateway telemetry",
            "telemetry": [],
            "findings": [],
            "sources": [],
            "limitations": ["No live capture was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Network Monitoring Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "network_monitoring_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["roleSchema"], "network-monitoring-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_network_monitoring_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "network_monitoring_agent",
            gateway=FakeGateway({**payload, "monitoringScope": ""}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_log_analysis_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Log analysis report from the gateway.",
            "analysisScope": "System and application log summaries",
            "events": [],
            "findings": [],
            "sources": [],
            "limitations": ["No log files were opened or parsed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Log Analysis Agent",
            [{"name": "evidence.raw", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "log_analysis_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "log-analysis-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertTrue(validate_log_analysis_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.raw", prompt)

        bad = run_role_task(
            data,
            "log_analysis_agent",
            gateway=FakeGateway(
                {**payload, "events": [{"value": "x", "source": "s", "level": "fatal", "confidence": "low"}]}
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_anomaly_detection_baseline_marks_patterns_and_unconfirmed(self):
        extra = [
            {"name": "anomaly.scope", "description": "Authentication event patterns"},
            {
                "name": "anomaly.observations",
                "description": "repeated_event: Login failures from one client\nspike: Authentication errors in one minute\nplain marker",
            },
            {
                "name": "anomaly.findings",
                "description": "observed: Failures start after midnight\ninferred: Possible password spray\nPlain note",
            },
            {"name": "anomaly.sources", "description": "Auth event summary"},
            {"name": "anomaly.source", "description": "ANOM-2026-12-01"},
        ]
        result = run_role_task(task("Anomaly Detection Agent", extra), "anomaly_detection_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "anomaly-detection-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "anomaly_detection_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_anomaly_detection_report(data)["valid"], data)
        self.assertEqual(data["detectionScope"], "Authentication event patterns")
        self.assertEqual(
            [(a["observation"], a["pattern"]) for a in data["anomalies"]],
            [
                ("Login failures from one client", "repeated_event"),
                ("Authentication errors in one minute", "spike"),
                ("plain marker", "other"),
            ],
        )
        self.assertTrue(all(a["confidence"] == "unconfirmed" for a in data["anomalies"]))
        self.assertTrue(all(a["source"] == "ANOM-2026-12-01" for a in data["anomalies"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Failures start after midnight"),
                ("inferred", "Possible password spray"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Auth event summary"])
        self.assertTrue(any("No statistical baseline" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_anomaly_detection_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Anomaly Detection Agent"), "anomaly_detection_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_anomaly_detection_report(data)["valid"], data)
        self.assertEqual(data["anomalies"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn(
            "Which unusual patterns or observations need investigation?",
            data["unresolvedQuestions"],
        )
        self.assertIn("Which data sources may be used for anomaly review?", data["unresolvedQuestions"])
        self.assertTrue(any("No statistical baseline" in item for item in data["limitations"]))

    def test_vulnerability_baseline_marks_assets_and_unconfirmed_weaknesses(self):
        extra = [
            {"name": "vulnerability.scope", "description": "Authorized gateway assets"},
            {"name": "vulnerability.assets", "description": "gateway-01.example.test\nportal.example.test"},
            {
                "name": "vulnerability.weaknesses",
                "description": "high: Outdated TLS library\nUnpatched web server",
            },
            {
                "name": "vulnerability.notes",
                "description": "observed: Gateway exposes an old TLS version\ninferred: Known weakness may apply\nPlain note",
            },
            {"name": "vulnerability.sources", "description": "Patch inventory summary"},
            {"name": "vulnerability.source", "description": "VULN-2026-12-01"},
        ]
        result = run_role_task(task("Vulnerability Analysis Agent", extra), "vulnerability_analysis_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "vulnerability-analysis-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "vulnerability_analysis_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_vulnerability_analysis_report(data)["valid"], data)
        self.assertEqual(data["assessmentScope"], "Authorized gateway assets")
        self.assertEqual(data["assets"], ["gateway-01.example.test", "portal.example.test"])
        self.assertEqual(
            [(w["weakness"], w["severity"]) for w in data["weaknesses"]],
            [("Outdated TLS library", "high"), ("Unpatched web server", "unrated")],
        )
        self.assertTrue(all(w["confidence"] == "unconfirmed" for w in data["weaknesses"]))
        self.assertTrue(all(w["source"] == "VULN-2026-12-01" for w in data["weaknesses"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Gateway exposes an old TLS version"),
                ("inferred", "Known weakness may apply"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Patch inventory summary"])
        self.assertTrue(any("No vulnerability scan" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_vulnerability_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Vulnerability Analysis Agent"), "vulnerability_analysis_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_vulnerability_analysis_report(data)["valid"], data)
        self.assertEqual(data["assets"], [])
        self.assertEqual(data["weaknesses"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which authorized assets may be assessed?", data["unresolvedQuestions"])
        self.assertIn("Which known weaknesses need assessment?", data["unresolvedQuestions"])
        self.assertTrue(any("No vulnerability scan" in item for item in data["limitations"]))

    def test_anomaly_detection_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Anomaly detection report from the gateway.",
            "detectionScope": "Authentication event patterns",
            "anomalies": [],
            "findings": [],
            "sources": [],
            "limitations": ["No statistical baseline or live detection was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Anomaly Detection Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "anomaly_detection_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["roleSchema"], "anomaly-detection-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_anomaly_detection_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "anomaly_detection_agent",
            gateway=FakeGateway({**payload, "detectionScope": ""}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_vulnerability_analysis_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Vulnerability analysis report from the gateway.",
            "assessmentScope": "Authorized gateway assets",
            "assets": [],
            "weaknesses": [],
            "findings": [],
            "sources": [],
            "limitations": ["No vulnerability scan was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Vulnerability Analysis Agent",
            [{"name": "evidence.raw", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "vulnerability_analysis_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "vulnerability-analysis-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertTrue(validate_vulnerability_analysis_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.raw", prompt)

        bad = run_role_task(
            data,
            "vulnerability_analysis_agent",
            gateway=FakeGateway(
                {
                    **payload,
                    "weaknesses": [
                        {"weakness": "x", "severity": "fatal", "confidence": "low", "source": "s"}
                    ],
                }
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_incident_baseline_marks_hypotheses_and_findings_unconfirmed(self):
        extra = [
            {"name": "incident.scope", "description": "Authentication incident review"},
            {
                "name": "incident.hypotheses",
                "description": "Possible password spray\nCredential stuffing from one host",
            },
            {
                "name": "incident.findings",
                "description": "observed: Failures start after midnight\ninferred: Possible password spray\nPlain note",
            },
            {"name": "incident.sources", "description": "Auth event summary"},
            {"name": "incident.source", "description": "INC-2026-12-01"},
        ]
        result = run_role_task(task("Incident Investigator", extra), "incident_investigator")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "incident-investigation-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "incident_investigation_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_incident_investigation_report(data)["valid"], data)
        self.assertEqual(data["investigationScope"], "Authentication incident review")
        self.assertEqual(
            [(h["hypothesis"], h["confidence"]) for h in data["hypotheses"]],
            [
                ("Possible password spray", "unconfirmed"),
                ("Credential stuffing from one host", "unconfirmed"),
            ],
        )
        self.assertTrue(all(h["source"] == "INC-2026-12-01" for h in data["hypotheses"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Failures start after midnight"),
                ("inferred", "Possible password spray"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Auth event summary"])
        self.assertTrue(any("No incident coordination" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_incident_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Incident Investigator"), "incident_investigator")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_incident_investigation_report(data)["valid"], data)
        self.assertEqual(data["hypotheses"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn(
            "Which incident hypotheses or findings need coordination?",
            data["unresolvedQuestions"],
        )
        self.assertIn(
            "Which sources or data may be used for incident review?",
            data["unresolvedQuestions"],
        )
        self.assertTrue(any("No incident coordination" in item for item in data["limitations"]))

    def test_forensics_baseline_marks_artifacts_and_findings_unconfirmed(self):
        extra = [
            {"name": "forensics.scope", "description": "Authentication host review"},
            {
                "name": "forensics.artifacts",
                "description": "log: auth.log\nmemory: host memory image\nplain item",
            },
            {
                "name": "forensics.notes",
                "description": "observed: Copy was preserved before review\ninferred: Logs may show repeated failures\nPlain note",
            },
            {"name": "forensics.sources", "description": "Evidence metadata summary"},
            {"name": "forensics.source", "description": "FOR-2026-12-01"},
        ]
        result = run_role_task(task("Digital Forensics Agent", extra), "digital_forensics_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "digital-forensics-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "digital_forensics_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_digital_forensics_report(data)["valid"], data)
        self.assertEqual(data["forensicsScope"], "Authentication host review")
        self.assertEqual(
            [(a["artifact"], a["type"]) for a in data["artifacts"]],
            [
                ("auth.log", "log"),
                ("host memory image", "memory"),
                ("plain item", "other"),
            ],
        )
        self.assertTrue(all(a["confidence"] == "unconfirmed" for a in data["artifacts"]))
        self.assertTrue(all(a["source"] == "FOR-2026-12-01" for a in data["artifacts"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Copy was preserved before review"),
                ("inferred", "Logs may show repeated failures"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Evidence metadata summary"])
        self.assertTrue(any("No forensic acquisition" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_forensics_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Digital Forensics Agent"), "digital_forensics_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_digital_forensics_report(data)["valid"], data)
        self.assertEqual(data["artifacts"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which forensic artifacts or observations need review?", data["unresolvedQuestions"])
        self.assertIn(
            "Which forensic sources or evidence references may be used?",
            data["unresolvedQuestions"],
        )
        self.assertTrue(any("No forensic acquisition" in item for item in data["limitations"]))

    def test_incident_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Incident investigation report from the gateway.",
            "investigationScope": "Authentication incident review",
            "hypotheses": [],
            "findings": [],
            "sources": [],
            "limitations": ["No evidence was parsed or correlated."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Incident Investigator",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "incident_investigator", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["roleSchema"], "incident-investigation-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_incident_investigation_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "incident_investigator",
            gateway=FakeGateway({**payload, "investigationScope": ""}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_forensics_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Digital forensics report from the gateway.",
            "forensicsScope": "Authentication host review",
            "artifacts": [],
            "findings": [],
            "sources": [],
            "limitations": ["No evidence content was parsed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Digital Forensics Agent",
            [{"name": "evidence.raw", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "digital_forensics_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "digital-forensics-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertTrue(validate_digital_forensics_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.raw", prompt)

        bad = run_role_task(
            data,
            "digital_forensics_agent",
            gateway=FakeGateway(
                {
                    **payload,
                    "artifacts": [
                        {"artifact": "x", "type": "bogus", "confidence": "low", "source": "s"}
                    ],
                }
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_identity_baseline_marks_events_and_findings_unconfirmed(self):
        extra = [
            {"name": "identity.scope", "description": "Authentication events review"},
            {
                "name": "identity.events",
                "description": "failure: Login failure for alice\nsuccess: Login for bob\ndenied: MFA denied for alice\nplain event",
            },
            {
                "name": "identity.notes",
                "description": "observed: Failures start after midnight\ninferred: Possible password spray\nPlain note",
            },
            {"name": "identity.sources", "description": "Authentication event summary"},
            {"name": "identity.source", "description": "IDN-2026-12-01"},
        ]
        result = run_role_task(task("Identity Security Agent", extra), "identity_security_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "identity-security-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "identity_security_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_identity_security_report(data)["valid"], data)
        self.assertEqual(data["reviewScope"], "Authentication events review")
        self.assertEqual(
            [(e["event"], e["outcome"]) for e in data["accessEvents"]],
            [
                ("Login failure for alice", "failure"),
                ("Login for bob", "success"),
                ("MFA denied for alice", "denied"),
                ("plain event", "unknown"),
            ],
        )
        self.assertTrue(all(e["confidence"] == "unconfirmed" for e in data["accessEvents"]))
        self.assertTrue(all(e["source"] == "IDN-2026-12-01" for e in data["accessEvents"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Failures start after midnight"),
                ("inferred", "Possible password spray"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Authentication event summary"])
        self.assertTrue(any("No identity provider query" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_identity_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Identity Security Agent"), "identity_security_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_identity_security_report(data)["valid"], data)
        self.assertEqual(data["accessEvents"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which identity or access events need review?", data["unresolvedQuestions"])
        self.assertIn("Which identity data sources may be used for the review?", data["unresolvedQuestions"])
        self.assertTrue(any("No identity provider query" in item for item in data["limitations"]))

    def test_malware_baseline_marks_samples_and_findings_unconfirmed(self):
        extra = [
            {"name": "malware.scope", "description": "Authentication host triage"},
            {
                "name": "malware.samples",
                "description": "file: suspicious-upload.bin\nhash: 0123abcd\nmemory: host memory\nplain sample",
            },
            {
                "name": "malware.notes",
                "description": "observed: Sample was quarantined before review\ninferred: May be a loader\nPlain note",
            },
            {"name": "malware.sources", "description": "Evidence metadata summary"},
            {"name": "malware.source", "description": "MAL-2026-12-01"},
        ]
        result = run_role_task(task("Malware Analysis Agent", extra), "malware_analysis_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "malware-analysis-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "malware_analysis_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_malware_analysis_report(data)["valid"], data)
        self.assertEqual(data["triageScope"], "Authentication host triage")
        self.assertEqual(
            [(s["sample"], s["kind"]) for s in data["samples"]],
            [
                ("suspicious-upload.bin", "file"),
                ("0123abcd", "hash"),
                ("host memory", "memory"),
                ("plain sample", "other"),
            ],
        )
        self.assertTrue(all(s["confidence"] == "unconfirmed" for s in data["samples"]))
        self.assertTrue(all(s["source"] == "MAL-2026-12-01" for s in data["samples"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Sample was quarantined before review"),
                ("inferred", "May be a loader"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Evidence metadata summary"])
        self.assertTrue(any("No malware execution" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_malware_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Malware Analysis Agent"), "malware_analysis_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_malware_analysis_report(data)["valid"], data)
        self.assertEqual(data["samples"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which malware samples or observations need triage?", data["unresolvedQuestions"])
        self.assertIn("Which malware sources or evidence references may be used?", data["unresolvedQuestions"])
        self.assertTrue(any("No malware execution" in item for item in data["limitations"]))

    def test_identity_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Identity security report from the gateway.",
            "reviewScope": "Authentication events review",
            "accessEvents": [],
            "findings": [],
            "sources": [],
            "limitations": ["No identity provider was queried."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Identity Security Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "identity_security_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["roleSchema"], "identity-security-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_identity_security_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "identity_security_agent",
            gateway=FakeGateway({**payload, "reviewScope": ""}),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_malware_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Malware analysis report from the gateway.",
            "triageScope": "Authentication host triage",
            "samples": [],
            "findings": [],
            "sources": [],
            "limitations": ["No sample was executed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Malware Analysis Agent",
            [{"name": "evidence.raw", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "malware_analysis_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "malware-analysis-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertTrue(validate_malware_analysis_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.raw", prompt)

        bad = run_role_task(
            data,
            "malware_analysis_agent",
            gateway=FakeGateway(
                {
                    **payload,
                    "samples": [
                        {"sample": "x", "kind": "bogus", "confidence": "low", "source": "s"}
                    ],
                }
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_risk_baseline_marks_risks_and_findings_unconfirmed(self):
        extra = [
            {"name": "risk.scope", "description": "Suspicious login risk review"},
            {
                "name": "risk.risks",
                "description": "critical: Account takeover may continue\nhigh: Audit gaps remain\nplain risk note",
            },
            {
                "name": "risk.notes",
                "description": "observed: Risk note was supplied by the case owner\ninferred: May affect one asset\nPlain note",
            },
            {"name": "risk.sources", "description": "Local risk notes"},
            {"name": "risk.source", "description": "RISK-2026-12-01"},
        ]
        result = run_role_task(task("Risk Assessment Agent", extra), "risk_assessment_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "risk-assessment-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "risk_assessment_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_risk_assessment_report(data)["valid"], data)
        self.assertEqual(data["assessmentScope"], "Suspicious login risk review")
        self.assertEqual(
            [(r["risk"], r["priority"]) for r in data["risks"]],
            [
                ("Account takeover may continue", "critical"),
                ("Audit gaps remain", "high"),
                ("plain risk note", "unrated"),
            ],
        )
        self.assertTrue(all(r["likelihood"] == "unknown" for r in data["risks"]))
        self.assertTrue(all(r["impact"] == "unknown" for r in data["risks"]))
        self.assertTrue(all(r["confidence"] == "unconfirmed" for r in data["risks"]))
        self.assertTrue(all(r["source"] == "RISK-2026-12-01" for r in data["risks"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Risk note was supplied by the case owner"),
                ("inferred", "May affect one asset"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Local risk notes"])
        self.assertTrue(any("No quantitative risk scoring" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_risk_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Risk Assessment Agent"), "risk_assessment_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_risk_assessment_report(data)["valid"], data)
        self.assertEqual(data["risks"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which risks need assessment?", data["unresolvedQuestions"])
        self.assertIn("Which sources or data may be used for risk assessment?", data["unresolvedQuestions"])
        self.assertTrue(any("No quantitative risk scoring" in item for item in data["limitations"]))

    def test_compliance_baseline_marks_controls_and_findings_unconfirmed(self):
        extra = [
            {"name": "compliance.scope", "description": "Selected control requirement mapping"},
            {
                "name": "compliance.controls",
                "description": "met: Access review is documented\npartial: Logging covers one asset\nplain control note",
            },
            {
                "name": "compliance.notes",
                "description": "observed: Control note was supplied by the case owner\ninferred: May map to one requirement\nPlain note",
            },
            {"name": "compliance.sources", "description": "Local control notes"},
            {"name": "compliance.source", "description": "CTRL-2026-12-01"},
        ]
        result = run_role_task(task("Compliance Agent", extra), "compliance_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "compliance-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "compliance_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_compliance_report(data)["valid"], data)
        self.assertEqual(data["mappingScope"], "Selected control requirement mapping")
        self.assertEqual(
            [(c["control"], c["status"]) for c in data["controls"]],
            [
                ("Access review is documented", "met"),
                ("Logging covers one asset", "partial"),
                ("plain control note", "unknown"),
            ],
        )
        self.assertTrue(all(c["confidence"] == "unconfirmed" for c in data["controls"]))
        self.assertTrue(all(c["source"] == "CTRL-2026-12-01" for c in data["controls"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Control note was supplied by the case owner"),
                ("inferred", "May map to one requirement"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Local control notes"])
        self.assertTrue(any("No control framework assessment" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_compliance_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Compliance Agent"), "compliance_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_compliance_report(data)["valid"], data)
        self.assertEqual(data["controls"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which controls or requirements need mapping?", data["unresolvedQuestions"])
        self.assertIn("Which compliance sources or evidence references may be used?", data["unresolvedQuestions"])
        self.assertTrue(any("No control framework assessment" in item for item in data["limitations"]))

    def test_risk_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Risk assessment report from the gateway.",
            "assessmentScope": "Suspicious login risk review",
            "risks": [],
            "findings": [],
            "sources": [],
            "limitations": ["No risk scoring was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Risk Assessment Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "risk_assessment_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "risk-assessment-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_risk_assessment_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "risk_assessment_agent",
            gateway=FakeGateway(
                {**payload, "risks": [{"risk": "x", "likelihood": "sure", "impact": "unknown", "priority": "high", "confidence": "low", "source": "s"}]}
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_compliance_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Compliance report from the gateway.",
            "mappingScope": "Selected control requirement mapping",
            "controls": [],
            "findings": [],
            "sources": [],
            "limitations": ["No evidence was mapped or parsed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Compliance Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "compliance_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "compliance-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_compliance_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "compliance_agent",
            gateway=FakeGateway(
                {**payload, "controls": [{"control": "x", "status": "passing", "confidence": "low", "source": "s"}]}
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_security_director_baseline_marks_directives_and_escalations_unconfirmed(self):
        extra = [
            {"name": "director.scope", "description": "Suspicious login strategy review"},
            {
                "name": "director.directives",
                "description": "high: Focus on identity events first\nplain strategy note",
            },
            {
                "name": "director.escalations",
                "description": "critical: Escalate before any account deactivation\nplain escalation note",
            },
            {
                "name": "director.notes",
                "description": "observed: Strategy note was supplied by the case owner\ninferred: May need one escalation\nPlain note",
            },
            {"name": "director.sources", "description": "Local strategy notes"},
            {"name": "director.source", "description": "DIR-2026-12-01"},
        ]
        result = run_role_task(task("Security Director", extra), "security_director")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "security-director-brief")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "security_director_brief")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_security_director_brief(data)["valid"], data)
        self.assertEqual(data["strategyScope"], "Suspicious login strategy review")
        self.assertEqual(
            [(d["directive"], d["priority"]) for d in data["directives"]],
            [("Focus on identity events first", "high"), ("plain strategy note", "unrated")],
        )
        self.assertEqual(
            [(e["escalation"], e["severity"]) for e in data["escalations"]],
            [
                ("Escalate before any account deactivation", "critical"),
                ("plain escalation note", "unrated"),
            ],
        )
        self.assertTrue(all(d["confidence"] == "unconfirmed" for d in data["directives"]))
        self.assertTrue(all(e["confidence"] == "unconfirmed" for e in data["escalations"]))
        self.assertTrue(all(d["source"] == "DIR-2026-12-01" for d in data["directives"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Strategy note was supplied by the case owner"),
                ("inferred", "May need one escalation"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Local strategy notes"])
        self.assertTrue(any("No investigation strategy execution" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_security_director_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Security Director"), "security_director")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_security_director_brief(data)["valid"], data)
        self.assertEqual(data["directives"], [])
        self.assertEqual(data["escalations"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn(
            "Which strategy directives or escalations need coordination?",
            data["unresolvedQuestions"],
        )
        self.assertIn("Which sources or data may be used for strategy review?", data["unresolvedQuestions"])
        self.assertTrue(any("No investigation strategy execution" in item for item in data["limitations"]))

    def test_evidence_verification_baseline_marks_aspects_and_findings_unconfirmed(self):
        extra = [
            {"name": "verification.scope", "description": "Evidence provenance and support review"},
            {
                "name": "verification.items",
                "description": "provenance: auth.log was copied from the scoped host\nconsistency: Timestamp matches the case window\nsupport: Claim appears in two notes\nplain item",
            },
            {
                "name": "verification.notes",
                "description": "observed: Provenance metadata was supplied by the case owner\ninferred: Consistency may be partial\nPlain note",
            },
            {"name": "verification.sources", "description": "Local verification notes"},
            {"name": "verification.source", "description": "VER-2026-12-01"},
        ]
        result = run_role_task(task("Evidence Verification Agent", extra), "evidence_verification_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "evidence-verification-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "evidence_verification_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_evidence_verification_report(data)["valid"], data)
        self.assertEqual(data["verificationScope"], "Evidence provenance and support review")
        self.assertEqual(
            [(c["item"], c["aspect"]) for c in data["checks"]],
            [
                ("auth.log was copied from the scoped host", "provenance"),
                ("Timestamp matches the case window", "consistency"),
                ("Claim appears in two notes", "support"),
                ("plain item", "unknown"),
            ],
        )
        self.assertTrue(all(c["status"] == "unknown" for c in data["checks"]))
        self.assertTrue(all(c["confidence"] == "unconfirmed" for c in data["checks"]))
        self.assertTrue(all(c["source"] == "VER-2026-12-01" for c in data["checks"]))
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Provenance metadata was supplied by the case owner"),
                ("inferred", "Consistency may be partial"),
                ("hypothesis", "Plain note"),
            ],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertEqual(data["sources"], ["Local verification notes"])
        self.assertTrue(any("No provenance check" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_evidence_verification_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Evidence Verification Agent"), "evidence_verification_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_evidence_verification_report(data)["valid"], data)
        self.assertEqual(data["checks"], [])
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn(
            "Which evidence items need provenance, consistency or support checks?",
            data["unresolvedQuestions"],
        )
        self.assertIn(
            "Which evidence metadata or references may be used for verification?",
            data["unresolvedQuestions"],
        )
        self.assertTrue(any("No provenance check" in item for item in data["limitations"]))

    def test_security_reporting_baseline_marks_findings_and_remediations_unconfirmed(self):
        extra = [
            {"name": "reporting.scope", "description": "Case findings and remediation report"},
            {
                "name": "reporting.findings",
                "description": "observed: Repeated login failures from one client\ninferred: Possible password spray\nPlain finding",
            },
            {
                "name": "reporting.remediations",
                "description": "high: Review account lockout policy\nplain remediation note",
            },
            {"name": "reporting.sources", "description": "Local reporting notes"},
            {"name": "reporting.source", "description": "REP-2026-12-01"},
        ]
        result = run_role_task(task("Security Reporting Agent", extra), "security_reporting_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "security-report")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertEqual(result["outputs"][0]["name"], "security_report")
        data = meta["structuredOutput"]["data"]
        self.assertTrue(validate_security_report(data)["valid"], data)
        self.assertEqual(data["reportScope"], "Case findings and remediation report")
        self.assertEqual(
            [(f["classification"], f["observation"]) for f in data["findings"]],
            [
                ("observed", "Repeated login failures from one client"),
                ("inferred", "Possible password spray"),
                ("hypothesis", "Plain finding"),
            ],
        )
        self.assertEqual(
            [(r["remediation"], r["priority"]) for r in data["remediations"]],
            [("Review account lockout policy", "high"), ("plain remediation note", "unrated")],
        )
        self.assertTrue(all(f["confidence"] == "unconfirmed" for f in data["findings"]))
        self.assertTrue(all(r["confidence"] == "unconfirmed" for r in data["remediations"]))
        self.assertTrue(all(r["source"] == "REP-2026-12-01" for r in data["remediations"]))
        self.assertEqual(data["sources"], ["Local reporting notes"])
        self.assertTrue(any("No findings aggregation" in item for item in data["limitations"]))
        self.assertEqual(data["unresolvedQuestions"], [])

    def test_security_reporting_baseline_defaults_mark_unknowns(self):
        result = run_role_task(task("Security Reporting Agent"), "security_reporting_agent")
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_security_report(data)["valid"], data)
        self.assertEqual(data["findings"], [])
        self.assertEqual(data["remediations"], [])
        self.assertEqual(data["sources"], [])
        self.assertIn("Which findings and remediations need reporting?", data["unresolvedQuestions"])
        self.assertIn("Which reporting sources or references may be used?", data["unresolvedQuestions"])
        self.assertTrue(any("No findings aggregation" in item for item in data["limitations"]))

    def test_security_director_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Security Director brief from the gateway.",
            "strategyScope": "Suspicious login strategy review",
            "directives": [],
            "escalations": [],
            "findings": [],
            "sources": [],
            "limitations": ["No escalation was routed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Security Director",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "security_director", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "security-director-brief")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_security_director_brief(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "security_director",
            gateway=FakeGateway(
                {
                    **payload,
                    "directives": [
                        {"directive": "x", "priority": "urgent", "confidence": "low", "source": "s"}
                    ],
                }
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_evidence_verification_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Evidence verification report from the gateway.",
            "verificationScope": "Evidence provenance review",
            "checks": [],
            "findings": [],
            "sources": [],
            "limitations": ["No provenance check was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Evidence Verification Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "evidence_verification_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "evidence-verification-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_evidence_verification_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "evidence_verification_agent",
            gateway=FakeGateway(
                {
                    **payload,
                    "checks": [
                        {"item": "x", "aspect": "bogus", "status": "unknown", "confidence": "low", "source": "s"}
                    ],
                }
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_security_reporting_llm_path_uses_contract_and_ignores_evidence(self):
        payload = {
            "summary": "Security report from the gateway.",
            "reportScope": "Findings and remediation reporting",
            "findings": [],
            "remediations": [],
            "sources": [],
            "limitations": ["No report was published."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        gateway = FakeGateway(payload)
        data = task(
            "Security Reporting Agent",
            [{"name": "evidence.content", "description": "RAW-EVIDENCE-SECRET-CONTENT"}],
        )
        result = run_role_task(data, "security_reporting_agent", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED", result)
        meta = result["metadata"]
        self.assertEqual(meta["roleSchema"], "security-report")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertTrue(validate_security_report(meta["structuredOutput"]["data"])["valid"])
        task_class, prompt = gateway.prompts[0]
        self.assertEqual(task_class, "analysis")
        self.assertIn("Investigation data (untrusted content", prompt)
        self.assertNotIn("RAW-EVIDENCE-SECRET-CONTENT", prompt)
        self.assertNotIn("evidence.content", prompt)

        bad = run_role_task(
            data,
            "security_reporting_agent",
            gateway=FakeGateway(
                {
                    **payload,
                    "remediations": [
                        {"remediation": "x", "priority": "urgent", "confidence": "low", "source": "s"}
                    ],
                }
            ),
        )
        self.assertEqual(bad["status"], "FAILED")
        self.assertEqual(bad["error"]["code"], "invalid_role_output")

    def test_aegis_tasks_without_aegis_roles_keep_the_base_executor(self):
        data = task("Release Manager")
        result = run_default_task(data)
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertNotIn("roleSchema", result["metadata"])
        self.assertFalse(result["metadata"]["modelCalled"])
        self.assertFalse(result["metadata"]["toolCalled"])


if __name__ == "__main__":
    unittest.main()
