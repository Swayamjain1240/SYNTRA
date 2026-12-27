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
    validate_data_pipeline,
    validate_database_proposal,
    validate_frontend_implementation,
    validate_product_brief,
    validate_requirements_baseline,
    validate_schema,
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

    def test_unknown_schema_is_reported(self):
        res = validate_schema("missing", {})
        self.assertEqual(res["errors"][0]["rule"], "unknown_schema")


if __name__ == "__main__":
    unittest.main()
