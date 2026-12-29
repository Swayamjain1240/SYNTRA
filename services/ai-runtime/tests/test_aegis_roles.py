import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.agents import run_default_task, run_role_task  # noqa: E402
from app.agents.roles import normalize_role, role_for_task  # noqa: E402
from app.contracts import (  # noqa: E402
    validate_agent_result,
    validate_log_analysis_report,
    validate_network_monitoring_report,
    validate_osint_assessment,
    validate_threat_intel_brief,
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

    def generate(self, task_class, prompt, allowed_providers=None, max_tokens=None):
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
        self.assertEqual(role_for_task(task("Threat Intelligence Agent")), "threat_intelligence_agent")
        self.assertEqual(role_for_task(task("OSINT Agent")), "osint_agent")
        self.assertEqual(role_for_task(task("Network Monitoring Agent")), "network_monitoring_agent")
        self.assertEqual(role_for_task(task("Log Analysis Agent")), "log_analysis_agent")
        self.assertIsNone(role_for_task(task("Release Manager")))
        self.assertIsNone(role_for_task(task("Threat Intelligence Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Network Monitoring Agent", division="genesis")))
        self.assertIsNone(role_for_task(task("Log Analysis Agent", division="genesis")))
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

    def test_aegis_tasks_without_aegis_roles_keep_the_base_executor(self):
        data = task("Release Manager")
        result = run_default_task(data)
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertNotIn("roleSchema", result["metadata"])
        self.assertFalse(result["metadata"]["modelCalled"])
        self.assertFalse(result["metadata"]["toolCalled"])


if __name__ == "__main__":
    unittest.main()
