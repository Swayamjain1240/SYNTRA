import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.contracts import (  # noqa: E402
    validate_agent_result,
    validate_agent_task,
    validate_ai_integration,
    validate_architecture_proposal,
    validate_backend_implementation,
    validate_cloud_deployment,
    validate_code_review,
    validate_data_pipeline,
    validate_database_proposal,
    validate_devops_automation,
    validate_documentation_plan,
    validate_anomaly_detection_report,
    validate_compliance_report,
    validate_digital_forensics_report,
    validate_frontend_implementation,
    validate_identity_security_report,
    validate_incident_investigation_report,
    validate_log_analysis_report,
    validate_malware_analysis_report,
    validate_network_monitoring_report,
    validate_osint_assessment,
    validate_performance_plan,
    validate_product_brief,
    validate_qa_test_plan,
    validate_requirements_baseline,
    validate_risk_assessment_report,
    validate_schema,
    validate_security_director_brief,
    validate_evidence_verification_report,
    validate_security_report,
    validate_security_review,
    validate_threat_intel_brief,
    validate_vulnerability_analysis_report,
)

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"


def valid_task(**overrides):
    task = {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "workflowId": ID3,
        "agentId": ID1,
        "division": "genesis",
        "objective": "Plan the backend work.",
        "inputs": [{"name": "requirements"}],
        "constraints": ["Do not change the public API."],
    }
    task.update(overrides)
    return task


def valid_result(**overrides):
    result = {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "agentId": ID3,
        "status": "SUCCEEDED",
        "summary": "The task finished.",
        "outputs": [],
        "artifacts": [],
        "metadata": {},
    }
    result.update(overrides)
    return result


class ContractParityTests(unittest.TestCase):
    def test_task_accepts_valid_payload(self):
        self.assertTrue(validate_agent_task(valid_task())["valid"])

    def test_task_rejects_invalid_fields(self):
        cases = [
            ({"contractVersion": "2.0"}, "const"),
            ({"taskId": "not-a-uuid"}, "format"),
            ({"division": "core"}, "enum"),
            ({"objective": ""}, "minLength"),
            ({"objective": "x" * 4001}, "maxLength"),
            ({"inputs": [{"description": "missing name"}]}, "required"),
            ({"extra": True}, "additionalProperties"),
            ({"constraints": "not-array"}, "type"),
            ({"inputs": [{"name": f"in-{i}"} for i in range(51)]}, "maxItems"),
        ]
        for patch, rule in cases:
            res = validate_agent_task(valid_task(**patch))
            self.assertFalse(res["valid"], patch)
            self.assertTrue(any(e["rule"] == rule for e in res["errors"]), (patch, rule, res))

    def test_result_requires_error_for_failed_and_timed_out(self):
        self.assertTrue(validate_agent_result(valid_result())["valid"])
        self.assertTrue(validate_agent_result(valid_result(status="CANCELLED"))["valid"])
        for status in ("FAILED", "TIMED_OUT"):
            res = validate_agent_result(valid_result(status=status))
            self.assertFalse(res["valid"])
            self.assertEqual(res["errors"][0]["path"], "$.error")
            self.assertEqual(res["errors"][0]["rule"], "required")
            ok = validate_agent_result(
                valid_result(status=status, error={"code": "timeout", "message": "No answer"})
            )
            self.assertTrue(ok["valid"])

    def test_result_rejects_unknown_fields_and_bad_hash(self):
        self.assertFalse(validate_agent_result(valid_result(secret="x"))["valid"])
        bad_hash = validate_agent_result(valid_result(artifacts=[{"ref": "s3://a/b", "sha256": "abc"}]))
        self.assertFalse(bad_hash["valid"])
        self.assertTrue(any(e["rule"] == "pattern" for e in bad_hash["errors"]))

    def test_errors_do_not_echo_values(self):
        res = validate_agent_task(valid_task(objective="sensitive-" + "x" * 4000))
        self.assertFalse(res["valid"])
        self.assertNotIn("sensitive-", str(res))

    def test_role_output_schemas_are_available_to_python(self):
        brief = {
            "contractVersion": "1.0",
            "role": "product_manager",
            "mode": "deterministic",
            "summary": "Product brief.",
            "goals": ["Sell products."],
            "targetUsers": [],
            "features": [{"name": "Product list", "priority": "must", "value": "Shows products."}],
            "successMetrics": [],
            "assumptions": [],
            "openQuestions": ["Which stack?"],
        }
        self.assertTrue(validate_product_brief(brief)["valid"])
        self.assertFalse(validate_product_brief({**brief, "role": "business_analyst"})["valid"])
        self.assertFalse(validate_product_brief({**brief, "features": [{"name": "A", "priority": "wish", "value": "V"}]})["valid"])

        baseline = {
            "contractVersion": "1.0",
            "role": "business_analyst",
            "mode": "llm",
            "summary": "Baseline.",
            "functionalRequirements": [
                {
                    "id": "FR-01",
                    "title": "List products",
                    "description": "Users can list products.",
                    "priority": "must",
                    "acceptanceCriteria": ["Products are listed."],
                }
            ],
            "nonFunctionalRequirements": [{"id": "NFR-01", "category": "security", "statement": "No secrets in logs."}],
            "constraints": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_requirements_baseline(baseline)["valid"])
        self.assertFalse(validate_requirements_baseline({**baseline, "role": "product_manager"})["valid"])
        self.assertFalse(
            validate_requirements_baseline(
                {**baseline, "functionalRequirements": [{**baseline["functionalRequirements"][0], "id": "REQ-1"}]}
            )["valid"]
        )

    def test_architecture_and_database_proposal_schemas_are_available_to_python(self):
        architecture = {
            "contractVersion": "1.0",
            "role": "system_architect",
            "mode": "deterministic",
            "summary": "Architecture proposal.",
            "components": [
                {"name": "Application", "responsibility": "Deliver requirements.", "technology": "Node.js"}
            ],
            "decisions": [
                {"title": "Stack", "choice": "Node.js", "rationale": "Project stack preference."}
            ],
            "dependencies": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_architecture_proposal(architecture)["valid"])
        self.assertFalse(validate_architecture_proposal({**architecture, "role": "database_architect"})["valid"])
        self.assertFalse(validate_architecture_proposal({**architecture, "components": []})["valid"])

        database = {
            "contractVersion": "1.0",
            "role": "database_architect",
            "mode": "llm",
            "summary": "Database proposal.",
            "entities": [
                {
                    "name": "Product",
                    "description": "Candidate entity.",
                    "fields": [{"name": "id", "type": "uuid", "nullable": False}],
                }
            ],
            "relationships": [],
            "integrityRules": [],
            "queryPatterns": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_database_proposal(database)["valid"])
        self.assertFalse(validate_database_proposal({**database, "role": "system_architect"})["valid"])
        self.assertFalse(
            validate_database_proposal(
                {**database, "relationships": [{"from": "A", "to": "B", "cardinality": "x", "description": "D"}]}
            )["valid"]
        )

    def test_frontend_implementation_schema_is_available_to_python(self):
        frontend = {
            "contractVersion": "1.0",
            "role": "frontend_engineer",
            "mode": "llm",
            "summary": "Frontend implementation plan.",
            "framework": "React",
            "routes": [{"path": "/", "name": "Home", "purpose": "Show products."}],
            "components": [{"name": "App", "responsibility": "Application shell.", "file": "src/App.jsx"}],
            "files": [{"path": "src/App.jsx", "purpose": "Component source."}],
            "apiCalls": [{"method": "GET", "path": "/products", "purpose": "List products."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_frontend_implementation(frontend)["valid"])
        self.assertFalse(validate_frontend_implementation({**frontend, "role": "system_architect"})["valid"])
        self.assertFalse(validate_frontend_implementation({**frontend, "routes": []})["valid"])
        traversal = validate_frontend_implementation(
            {**frontend, "files": [{"path": "src/../secret.txt", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_backend_implementation_schema_is_available_to_python(self):
        backend = {
            "contractVersion": "1.0",
            "role": "backend_engineer",
            "mode": "llm",
            "summary": "Backend implementation plan.",
            "runtime": "Node.js",
            "endpoints": [{"method": "GET", "path": "/products", "purpose": "List products."}],
            "modules": [{"name": "Product", "responsibility": "Logic.", "path": "src/modules/product.js"}],
            "files": [{"path": "src/server.js", "purpose": "Server entry."}],
            "integrations": ["PostgreSQL"],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_backend_implementation(backend)["valid"])
        self.assertFalse(validate_backend_implementation({**backend, "role": "frontend_engineer"})["valid"])
        self.assertFalse(validate_backend_implementation({**backend, "modules": []})["valid"])
        traversal = validate_backend_implementation(
            {**backend, "modules": [{"name": "Product", "responsibility": "Logic.", "path": "src/../p.js"}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_ai_integration_schema_is_available_to_python(self):
        ai = {
            "contractVersion": "1.0",
            "role": "ai_engineer",
            "mode": "llm",
            "summary": "AI integration plan.",
            "modelAccess": "SYNTRA LLM Gateway",
            "features": [{"name": "Product description", "purpose": "Write a summary."}],
            "workflows": [{"name": "Catalogue Q&A", "purpose": "Answer questions."}],
            "guardrails": ["All model calls go through the LLM Gateway."],
            "files": [{"path": "src/ai/gateway-client.js", "purpose": "Gateway client."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_ai_integration(ai)["valid"])
        self.assertFalse(validate_ai_integration({**ai, "role": "data_engineer"})["valid"])
        self.assertFalse(validate_ai_integration({**ai, "features": [{"name": "Feature"}]})["valid"])
        traversal = validate_ai_integration(
            {**ai, "files": [{"path": "src/../secret.txt", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_data_pipeline_schema_is_available_to_python(self):
        pipeline = {
            "contractVersion": "1.0",
            "role": "data_engineer",
            "mode": "llm",
            "summary": "Data pipeline plan.",
            "schedule": "Every hour",
            "sources": [{"name": "Orders", "type": "PostgreSQL", "purpose": "Read orders."}],
            "transformations": [{"name": "Clean orders", "purpose": "Remove duplicates."}],
            "destinations": [{"name": "Warehouse", "type": "PostgreSQL", "purpose": "Store data."}],
            "files": [{"path": "src/data/pipeline.js", "purpose": "Pipeline entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_data_pipeline(pipeline)["valid"])
        self.assertFalse(validate_data_pipeline({**pipeline, "role": "ai_engineer"})["valid"])
        self.assertFalse(validate_data_pipeline({**pipeline, "schedule": ""})["valid"])
        traversal = validate_data_pipeline(
            {**pipeline, "files": [{"path": "src/../secret.txt", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_devops_automation_schema_is_available_to_python(self):
        devops = {
            "contractVersion": "1.0",
            "role": "devops_engineer",
            "mode": "llm",
            "summary": "DevOps automation plan.",
            "ciSystem": "GitHub Actions",
            "pipelines": [{"name": "CI", "trigger": "push", "purpose": "Build and test."}],
            "environments": [{"name": "test", "purpose": "Run checks."}],
            "checks": ["Unit tests pass."],
            "files": [{"path": "ci/pipeline.js", "purpose": "Pipeline entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_devops_automation(devops)["valid"])
        self.assertFalse(validate_devops_automation({**devops, "role": "cloud_engineer"})["valid"])
        self.assertFalse(validate_devops_automation({**devops, "pipelines": [{"name": "CI"}]})["valid"])
        traversal = validate_devops_automation(
            {**devops, "files": [{"path": "ci/../secret.yml", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_cloud_deployment_schema_is_available_to_python(self):
        cloud = {
            "contractVersion": "1.0",
            "role": "cloud_engineer",
            "mode": "llm",
            "summary": "Cloud deployment plan.",
            "provider": "Not decided",
            "components": [{"name": "API", "type": "Service", "purpose": "Serve requests."}],
            "environments": [{"name": "test", "purpose": "Test deployments."}],
            "deploymentSteps": [{"name": "Deploy", "purpose": "Apply the deployment."}],
            "files": [{"path": "infra/deployment.js", "purpose": "Deployment entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_cloud_deployment(cloud)["valid"])
        self.assertFalse(validate_cloud_deployment({**cloud, "role": "devops_engineer"})["valid"])
        self.assertFalse(validate_cloud_deployment({**cloud, "provider": ""})["valid"])
        traversal = validate_cloud_deployment(
            {**cloud, "files": [{"path": "infra/../secret.tf", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_security_review_schema_is_available_to_python(self):
        review = {
            "contractVersion": "1.0",
            "role": "security_engineer",
            "mode": "llm",
            "summary": "Security review plan.",
            "reviewScope": "Application security review",
            "findings": [{"title": "Missing token check", "severity": "high", "recommendation": "Require a token."}],
            "controls": ["Authenticate users and authorize every protected resource."],
            "files": [{"path": "src/security/policy.js", "purpose": "Security controls."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_security_review(review)["valid"])
        self.assertTrue(validate_security_review({**review, "findings": []})["valid"])
        self.assertFalse(validate_security_review({**review, "role": "devops_engineer"})["valid"])
        self.assertFalse(
            validate_security_review(
                {**review, "findings": [{"title": "Risk", "severity": "critical", "recommendation": "Fix."}]}
            )["valid"]
        )
        traversal = validate_security_review(
            {**review, "files": [{"path": "src/../secret.js", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_qa_test_plan_schema_is_available_to_python(self):
        plan = {
            "contractVersion": "1.0",
            "role": "qa_engineer",
            "mode": "llm",
            "summary": "QA test plan.",
            "testScope": "Functional and integration testing",
            "testCases": [{"name": "Product list", "type": "integration", "purpose": "List products."}],
            "checks": ["Unit tests pass."],
            "files": [{"path": "tests/qa-plan.md", "purpose": "Test plan."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_qa_test_plan(plan)["valid"])
        self.assertFalse(validate_qa_test_plan({**plan, "role": "performance_engineer"})["valid"])
        self.assertFalse(validate_qa_test_plan({**plan, "testCases": [{"name": "Case", "purpose": "P"}]})["valid"])
        traversal = validate_qa_test_plan(
            {**plan, "files": [{"path": "tests/../secret.js", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_performance_plan_schema_is_available_to_python(self):
        plan = {
            "contractVersion": "1.0",
            "role": "performance_engineer",
            "mode": "llm",
            "summary": "Performance plan.",
            "workload": "Load, latency and resource baseline",
            "targets": [{"name": "Product list", "metric": "p95 latency", "target": "Under 300 ms"}],
            "scenarios": [{"name": "Catalogue browse", "purpose": "Many users list products."}],
            "files": [{"path": "perf/load-test.js", "purpose": "Load test entry."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_performance_plan(plan)["valid"])
        self.assertFalse(validate_performance_plan({**plan, "role": "qa_engineer"})["valid"])
        self.assertFalse(validate_performance_plan({**plan, "workload": ""})["valid"])
        self.assertFalse(
            validate_performance_plan(
                {**plan, "targets": [{"name": "T", "metric": "m", "target": "x" * 121}]}
            )["valid"]
        )
        traversal = validate_performance_plan(
            {**plan, "files": [{"path": "perf/../secret.js", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_code_review_schema_is_available_to_python(self):
        review = {
            "contractVersion": "1.0",
            "role": "code_reviewer",
            "mode": "llm",
            "summary": "Code review plan.",
            "reviewScope": "Maintainability and correctness review",
            "checklist": ["Functions are small and have a single purpose."],
            "findings": [{"title": "Duplicate validation", "severity": "medium", "recommendation": "Use one helper."}],
            "files": [{"path": "docs/code-review-checklist.md", "purpose": "Review checklist."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_code_review(review)["valid"])
        self.assertTrue(validate_code_review({**review, "findings": []})["valid"])
        self.assertFalse(validate_code_review({**review, "role": "documentation_engineer"})["valid"])
        self.assertFalse(
            validate_code_review(
                {**review, "findings": [{"title": "Risk", "severity": "critical", "recommendation": "Fix."}]}
            )["valid"]
        )
        traversal = validate_code_review(
            {**review, "files": [{"path": "docs/../secret.md", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_documentation_plan_schema_is_available_to_python(self):
        plan = {
            "contractVersion": "1.0",
            "role": "documentation_engineer",
            "mode": "llm",
            "summary": "Documentation plan.",
            "docScope": "Technical and user documentation",
            "documents": [{"name": "Setup guide", "audience": "developer", "purpose": "Start the app locally."}],
            "files": [{"path": "docs/README.md", "purpose": "Documentation index."}],
            "tests": [],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_documentation_plan(plan)["valid"])
        self.assertFalse(validate_documentation_plan({**plan, "role": "code_reviewer"})["valid"])
        self.assertFalse(validate_documentation_plan({**plan, "documents": [{"name": "Guide", "purpose": "P"}]})["valid"])
        traversal = validate_documentation_plan(
            {**plan, "files": [{"path": "docs/../secret.md", "purpose": "Bad path."}]}
        )
        self.assertFalse(traversal["valid"])
        self.assertEqual(traversal["errors"][0]["rule"], "safe_path")

    def test_aegis_role_contracts_are_available_to_python(self):
        threat = {
            "contractVersion": "1.0",
            "role": "threat_intelligence_agent",
            "mode": "deterministic",
            "summary": "Threat intelligence brief.",
            "enrichmentScope": "Suspicious login investigation",
            "indicators": [
                {
                    "value": "203.0.113.5",
                    "type": "ip",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "enrichments": [],
            "sources": [],
            "limitations": ["No external provider was queried."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_threat_intel_brief(threat)["valid"])
        self.assertFalse(validate_threat_intel_brief({**threat, "role": "osint_agent"})["valid"])
        self.assertFalse(validate_threat_intel_brief({**threat, "extra": True})["valid"])
        self.assertFalse(
            validate_threat_intel_brief(
                {**threat, "indicators": [{"value": "x", "type": "bogus", "confidence": "low", "source": "s"}]}
            )["valid"]
        )

        osint = {
            "contractVersion": "1.0",
            "role": "osint_agent",
            "mode": "deterministic",
            "summary": "OSINT assessment.",
            "collectionScope": "Permitted public sources",
            "sources": [
                {
                    "name": "Company registry",
                    "type": "registry",
                    "reliability": "unknown",
                    "purpose": "Check public registration data.",
                }
            ],
            "findings": [
                {
                    "claim": "Domain may be related.",
                    "basis": "hypothesis",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                    "recommendation": "Corroborate with a permitted public source.",
                }
            ],
            "limitations": ["No public-source collection was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_osint_assessment(osint)["valid"])
        self.assertFalse(validate_osint_assessment({**osint, "role": "threat_intelligence_agent"})["valid"])
        self.assertFalse(validate_osint_assessment({**osint, "findings": [{**osint["findings"][0], "basis": "rumor"}]})["valid"])

    def test_aegis_monitoring_and_log_contracts_are_available_to_python(self):
        network = {
            "contractVersion": "1.0",
            "role": "network_monitoring_agent",
            "mode": "deterministic",
            "summary": "Network monitoring report.",
            "monitoringScope": "Authorized gateway telemetry",
            "telemetry": [
                {
                    "value": "203.0.113.10:443 -> 198.51.100.20:443",
                    "protocol": "tcp",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Repeated connections to one address.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Validate against authorized telemetry.",
                }
            ],
            "sources": ["Authorized flow summary"],
            "limitations": ["No live capture was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_network_monitoring_report(network)["valid"])
        self.assertFalse(validate_network_monitoring_report({**network, "role": "log_analysis_agent"})["valid"])
        self.assertFalse(validate_network_monitoring_report({**network, "extra": True})["valid"])
        self.assertFalse(
            validate_network_monitoring_report(
                {**network, "telemetry": [{"value": "x", "protocol": "bogus", "confidence": "low", "source": "s"}]}
            )["valid"]
        )

        logs = {
            "contractVersion": "1.0",
            "role": "log_analysis_agent",
            "mode": "deterministic",
            "summary": "Log analysis report.",
            "analysisScope": "Auth and application logs",
            "events": [
                {
                    "value": "Login failed for user demo",
                    "source": "Task input (not verified)",
                    "level": "error",
                    "confidence": "unconfirmed",
                }
            ],
            "findings": [
                {
                    "observation": "Repeated login failures from one client.",
                    "classification": "inferred",
                    "confidence": "unconfirmed",
                    "recommendation": "Correlate with authorized log sources.",
                }
            ],
            "sources": ["Auth log summary"],
            "limitations": ["No log files were opened or parsed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_log_analysis_report(logs)["valid"])
        self.assertFalse(validate_log_analysis_report({**logs, "role": "network_monitoring_agent"})["valid"])
        self.assertFalse(
            validate_log_analysis_report(
                {**logs, "events": [{"value": "x", "source": "s", "level": "fatal", "confidence": "low"}]}
            )["valid"]
        )

    def test_aegis_anomaly_and_vulnerability_contracts_are_available_to_python(self):
        anomaly = {
            "contractVersion": "1.0",
            "role": "anomaly_detection_agent",
            "mode": "deterministic",
            "summary": "Anomaly detection report.",
            "detectionScope": "Authentication event patterns",
            "anomalies": [
                {
                    "observation": "Repeated login attempts from one client.",
                    "pattern": "repeated_event",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Possible password spray.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Validate with authorized data.",
                }
            ],
            "sources": ["Auth event summary"],
            "limitations": ["No statistical baseline was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_anomaly_detection_report(anomaly)["valid"])
        self.assertFalse(validate_anomaly_detection_report({**anomaly, "role": "vulnerability_analysis_agent"})["valid"])
        self.assertFalse(validate_anomaly_detection_report({**anomaly, "extra": True})["valid"])
        self.assertFalse(
            validate_anomaly_detection_report(
                {**anomaly, "anomalies": [{"observation": "x", "pattern": "bogus", "confidence": "low", "source": "s"}]}
            )["valid"]
        )

        vulnerability = {
            "contractVersion": "1.0",
            "role": "vulnerability_analysis_agent",
            "mode": "deterministic",
            "summary": "Vulnerability analysis report.",
            "assessmentScope": "Authorized gateway assets",
            "assets": ["gateway-01.example.test"],
            "weaknesses": [
                {
                    "weakness": "Outdated TLS library",
                    "severity": "high",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Legacy TLS version may be enabled.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Verify against authorized asset data.",
                }
            ],
            "sources": ["Patch inventory summary"],
            "limitations": ["No vulnerability scan was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_vulnerability_analysis_report(vulnerability)["valid"])
        self.assertFalse(
            validate_vulnerability_analysis_report({**vulnerability, "role": "anomaly_detection_agent"})["valid"]
        )
        self.assertFalse(
            validate_vulnerability_analysis_report(
                {**vulnerability, "weaknesses": [{"weakness": "x", "severity": "fatal", "confidence": "low", "source": "s"}]}
            )["valid"]
        )

    def test_aegis_incident_and_forensics_contracts_are_available_to_python(self):
        incident = {
            "contractVersion": "1.0",
            "role": "incident_investigator",
            "mode": "deterministic",
            "summary": "Incident investigation report.",
            "investigationScope": "Authentication incident",
            "hypotheses": [
                {
                    "hypothesis": "Possible password spray.",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Repeated login failures.",
                    "classification": "observed",
                    "confidence": "unconfirmed",
                    "recommendation": "Validate with authorized case data.",
                }
            ],
            "sources": ["Auth event summary"],
            "limitations": ["No evidence was parsed or correlated."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_incident_investigation_report(incident)["valid"])
        self.assertFalse(
            validate_incident_investigation_report({**incident, "role": "digital_forensics_agent"})["valid"]
        )
        self.assertFalse(validate_incident_investigation_report({**incident, "extra": True})["valid"])
        self.assertFalse(
            validate_incident_investigation_report(
                {
                    **incident,
                    "hypotheses": [{"hypothesis": "x", "confidence": "certain", "source": "s"}],
                }
            )["valid"]
        )

        forensics = {
            "contractVersion": "1.0",
            "role": "digital_forensics_agent",
            "mode": "deterministic",
            "summary": "Digital forensics report.",
            "forensicsScope": "Authentication host review",
            "artifacts": [
                {
                    "artifact": "auth.log",
                    "type": "log",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Log copy needs controlled review.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Verify against preserved originals.",
                }
            ],
            "sources": ["Evidence metadata summary"],
            "limitations": ["No evidence content was parsed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_digital_forensics_report(forensics)["valid"])
        self.assertFalse(validate_digital_forensics_report({**forensics, "role": "incident_investigator"})["valid"])
        self.assertFalse(
            validate_digital_forensics_report(
                {
                    **forensics,
                    "artifacts": [{"artifact": "x", "type": "bogus", "confidence": "low", "source": "s"}],
                }
            )["valid"]
        )

    def test_aegis_identity_and_malware_contracts_are_available_to_python(self):
        identity = {
            "contractVersion": "1.0",
            "role": "identity_security_agent",
            "mode": "deterministic",
            "summary": "Identity security report.",
            "reviewScope": "Authentication events review",
            "accessEvents": [
                {
                    "event": "Login failure for alice",
                    "outcome": "failure",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Repeated failures may indicate password spray.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Verify against identity data.",
                }
            ],
            "sources": ["Authentication event summary"],
            "limitations": ["No identity provider was queried."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_identity_security_report(identity)["valid"])
        self.assertFalse(validate_identity_security_report({**identity, "role": "malware_analysis_agent"})["valid"])
        self.assertFalse(validate_identity_security_report({**identity, "extra": True})["valid"])
        self.assertFalse(
            validate_identity_security_report(
                {
                    **identity,
                    "accessEvents": [
                        {"event": "x", "outcome": "maybe", "confidence": "low", "source": "s"}
                    ],
                }
            )["valid"]
        )

        malware = {
            "contractVersion": "1.0",
            "role": "malware_analysis_agent",
            "mode": "deterministic",
            "summary": "Malware analysis report.",
            "triageScope": "Authentication host triage",
            "samples": [
                {
                    "sample": "suspicious-upload.bin",
                    "kind": "file",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Sample needs isolated triage.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Verify in an isolated analysis environment.",
                }
            ],
            "sources": ["Evidence metadata summary"],
            "limitations": ["No sample was executed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_malware_analysis_report(malware)["valid"])
        self.assertFalse(validate_malware_analysis_report({**malware, "role": "identity_security_agent"})["valid"])
        self.assertFalse(
            validate_malware_analysis_report(
                {
                    **malware,
                    "samples": [{"sample": "x", "kind": "bogus", "confidence": "low", "source": "s"}],
                }
            )["valid"]
        )

    def test_aegis_risk_and_compliance_contracts_are_available_to_python(self):
        risk = {
            "contractVersion": "1.0",
            "role": "risk_assessment_agent",
            "mode": "deterministic",
            "summary": "Risk assessment report.",
            "assessmentScope": "Suspicious login risk review",
            "risks": [
                {
                    "risk": "Repeated login failures may continue.",
                    "likelihood": "unknown",
                    "impact": "unknown",
                    "priority": "high",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Risk notes need human assessment.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Review this risk with authorized case data.",
                }
            ],
            "sources": ["Local risk notes"],
            "limitations": ["No risk scoring was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_risk_assessment_report(risk)["valid"])
        self.assertFalse(validate_risk_assessment_report({**risk, "role": "compliance_agent"})["valid"])
        self.assertFalse(validate_risk_assessment_report({**risk, "extra": True})["valid"])
        self.assertFalse(
            validate_risk_assessment_report(
                {
                    **risk,
                    "risks": [
                        {
                            "risk": "x",
                            "likelihood": "sure",
                            "impact": "unknown",
                            "priority": "high",
                            "confidence": "low",
                            "source": "s",
                        }
                    ],
                }
            )["valid"]
        )

        compliance = {
            "contractVersion": "1.0",
            "role": "compliance_agent",
            "mode": "deterministic",
            "summary": "Compliance report.",
            "mappingScope": "Selected control requirement mapping",
            "controls": [
                {
                    "control": "Access review requirement.",
                    "status": "unknown",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Control notes need human mapping review.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Verify this control mapping against selected requirements.",
                }
            ],
            "sources": ["Local control notes"],
            "limitations": ["No evidence was mapped or parsed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_compliance_report(compliance)["valid"])
        self.assertFalse(validate_compliance_report({**compliance, "role": "risk_assessment_agent"})["valid"])
        self.assertFalse(validate_compliance_report({**compliance, "extra": True})["valid"])
        self.assertFalse(
            validate_compliance_report(
                {
                    **compliance,
                    "controls": [
                        {"control": "x", "status": "passing", "confidence": "low", "source": "s"}
                    ],
                }
            )["valid"]
        )

    def test_aegis_director_verification_and_reporting_contracts_are_available_to_python(self):
        director = {
            "contractVersion": "1.0",
            "role": "security_director",
            "mode": "deterministic",
            "summary": "Security Director brief.",
            "strategyScope": "Suspicious login strategy review",
            "directives": [
                {
                    "directive": "Focus on identity events first.",
                    "priority": "high",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "escalations": [
                {
                    "escalation": "Escalate if deactivation is needed.",
                    "severity": "critical",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Strategy notes need human coordination.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Review this strategy note.",
                }
            ],
            "sources": ["Local strategy notes"],
            "limitations": ["No escalation was routed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_security_director_brief(director)["valid"])
        self.assertFalse(validate_security_director_brief({**director, "role": "evidence_verification_agent"})["valid"])
        self.assertFalse(validate_security_director_brief({**director, "extra": True})["valid"])
        self.assertFalse(
            validate_security_director_brief(
                {
                    **director,
                    "directives": [
                        {"directive": "x", "priority": "urgent", "confidence": "low", "source": "s"}
                    ],
                }
            )["valid"]
        )

        verification = {
            "contractVersion": "1.0",
            "role": "evidence_verification_agent",
            "mode": "deterministic",
            "summary": "Evidence verification report.",
            "verificationScope": "Evidence provenance review",
            "checks": [
                {
                    "item": "auth.log provenance note.",
                    "aspect": "provenance",
                    "status": "unknown",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "findings": [
                {
                    "observation": "Verification notes need human review.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Verify against preserved originals.",
                }
            ],
            "sources": ["Local verification notes"],
            "limitations": ["No provenance check was performed."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_evidence_verification_report(verification)["valid"])
        self.assertFalse(validate_evidence_verification_report({**verification, "role": "security_director"})["valid"])
        self.assertFalse(validate_evidence_verification_report({**verification, "extra": True})["valid"])
        self.assertFalse(
            validate_evidence_verification_report(
                {
                    **verification,
                    "checks": [
                        {"item": "x", "aspect": "bogus", "status": "unknown", "confidence": "low", "source": "s"}
                    ],
                }
            )["valid"]
        )

        reporting = {
            "contractVersion": "1.0",
            "role": "security_reporting_agent",
            "mode": "deterministic",
            "summary": "Security report.",
            "reportScope": "Findings and remediation reporting",
            "findings": [
                {
                    "observation": "Repeated login failures need reporting.",
                    "classification": "hypothesis",
                    "confidence": "unconfirmed",
                    "recommendation": "Review this finding.",
                }
            ],
            "remediations": [
                {
                    "remediation": "Review account lockout policy.",
                    "priority": "high",
                    "confidence": "unconfirmed",
                    "source": "Task input (not verified)",
                }
            ],
            "sources": ["Local reporting notes"],
            "limitations": ["No report was published."],
            "assumptions": [],
            "unresolvedQuestions": [],
        }
        self.assertTrue(validate_security_report(reporting)["valid"])
        self.assertFalse(validate_security_report({**reporting, "role": "evidence_verification_agent"})["valid"])
        self.assertFalse(validate_security_report({**reporting, "extra": True})["valid"])
        self.assertFalse(
            validate_security_report(
                {
                    **reporting,
                    "remediations": [
                        {"remediation": "x", "priority": "urgent", "confidence": "low", "source": "s"}
                    ],
                }
            )["valid"]
        )

    def test_unknown_schema_is_reported(self):
        res = validate_schema("missing", {})
        self.assertEqual(res["errors"][0]["rule"], "unknown_schema")


if __name__ == "__main__":
    unittest.main()
