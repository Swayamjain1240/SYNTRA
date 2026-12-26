import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.agents import run_default_task, run_role_task  # noqa: E402
from app.agents.roles import normalize_role, role_for_task  # noqa: E402
from app.config import RuntimeConfig  # noqa: E402
from app.contracts import validate_agent_result, validate_product_brief, validate_requirements_baseline  # noqa: E402
from app.llm.gateway import LlmError  # noqa: E402
from app.main import create_app  # noqa: E402

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"
TOKEN = "test-internal-token-0123456789"
CONFIG = RuntimeConfig(
    app_name="SYNTRA",
    app_env="local",
    port=8000,
    execution_timeout_seconds=5,
    execution_memory_limit_mb=512,
    execution_cpu_limit=1.0,
    execution_network_enabled=False,
)


def task(**overrides):
    data = {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "workflowId": ID3,
        "agentId": ID1,
        "division": "genesis",
        "objective": "Plan the backend work for a local-first shop API.",
        "inputs": [
            {"name": "workflow_objective", "description": "Build a shop API for small shops."},
            {"name": "project.stack", "description": "Node.js\nPostgreSQL"},
            {"name": "project.constraints", "description": "No paid APIs\nLocal-first"},
        ],
        "constraints": ["Do not change the public API."],
        "metadata": {"agentRole": "Product Manager"},
    }
    data.update(overrides)
    return data


def valid_usage(status="ok", error=None):
    return {
        "provider": "bansos",
        "model": "plan-model",
        "taskClass": "planning",
        "status": status,
        "promptTokens": 10,
        "completionTokens": 5,
        "totalTokens": 15,
        "tokensEstimated": False,
        "latencyMs": 120,
        "estimatedCostUsd": 0.0,
        "costEstimated": True,
        "attempts": 1,
        "requestId": "req-1",
        "errorCode": error,
        "redacted": False,
    }


def llm_brief(**overrides):
    data = {
        "contractVersion": "1.0",
        "role": "product_manager",
        "mode": "llm",
        "summary": "Product brief for a shop API.",
        "goals": ["Let small shops sell products online."],
        "targetUsers": ["Small shop owners"],
        "features": [{"name": "Product list", "priority": "must", "value": "Shows the catalogue."}],
        "successMetrics": ["A shop can publish a product."],
        "assumptions": ["PostgreSQL is available."],
        "openQuestions": ["Which payment provider is allowed?"],
    }
    data.update(overrides)
    return data


class FakeGateway:
    def __init__(self, result=None, error=None):
        self.result = result
        self.error = error
        self.calls = []

    def generate(self, **kwargs):
        self.calls.append(kwargs)
        if self.error:
            raise self.error
        return self.result


class RoleRoutingTests(unittest.TestCase):
    def test_role_is_read_from_genesis_task_metadata_only(self):
        self.assertEqual(normalize_role("Product Manager"), "product_manager")
        self.assertEqual(normalize_role("business-analyst"), "business_analyst")
        self.assertEqual(normalize_role("business analyst"), "business_analyst")
        self.assertIsNone(normalize_role("Unknown Role"))
        self.assertIsNone(normalize_role(None))
        self.assertEqual(role_for_task(task()), "product_manager")
        self.assertEqual(role_for_task(task(metadata={"agentRole": "Business Analyst"})), "business_analyst")
        self.assertIsNone(role_for_task(task(division="aegis")))
        self.assertIsNone(role_for_task(task(metadata={"agentRole": "Workflow Agent"})))
        self.assertIsNone(role_for_task(task(metadata="bad")))
        self.assertIsNone(role_for_task(task(metadata=None)))


class DeterministicRoleTests(unittest.TestCase):
    def test_product_brief_baseline_is_valid_and_deterministic(self):
        result = run_role_task(task(), "product_manager")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        self.assertEqual(result["status"], "SUCCEEDED")
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["role"], "product_manager")
        self.assertEqual(meta["roleSchema"], "product-brief")
        self.assertEqual(meta["mode"], "deterministic")
        self.assertFalse(meta["modelCalled"])
        self.assertFalse(meta["toolCalled"])
        self.assertNotIn("llm", meta)
        self.assertEqual(result["outputs"][0]["name"], "product_brief")
        self.assertEqual(result["outputs"][0]["kind"], "json")
        brief = meta["structuredOutput"]["data"]
        self.assertTrue(validate_product_brief(brief)["valid"], brief)
        self.assertEqual(brief["mode"], "deterministic")
        self.assertEqual(brief["goals"], ["Build a shop API for small shops."])
        self.assertEqual(brief["features"][0]["priority"], "must")
        self.assertEqual(brief["targetUsers"], [])
        self.assertEqual(brief["assumptions"][0], "Stack preference: Node.js, PostgreSQL")
        self.assertIn("Who are the target users?", brief["openQuestions"])
        self.assertIn("Which measurable outcomes define success?", brief["openQuestions"])
        self.assertNotIn("Which technology stack is preferred?", brief["openQuestions"])
        self.assertNotIn("Which technology stack is preferred?", brief["assumptions"])
        self.assertLessEqual(len(result["summary"]), 4000)
        self.assertLessEqual(len(result["outputs"][0]["summary"]), 2000)
        # Same input gives the same baseline.
        self.assertEqual(run_role_task(task(), "product_manager")["metadata"]["structuredOutput"], meta["structuredOutput"])

    def test_product_brief_uses_explicit_inputs_and_priority_prefixes(self):
        data = task(
            metadata={"agentRole": "product_manager"},
            inputs=[
                {"name": "requirements.idea", "description": "Sell products online. Send invoices by email."},
                {"name": "project.stack", "description": "Node.js"},
                {"name": "requirements.features", "description": "- should: Invoice email\n- could: Discount codes\n- must: Product list"},
                {"name": "requirements.target_users", "description": "Small shop owners\nMarket sellers"},
                {"name": "requirements.success_metrics", "description": "[\"Ten shops publish a product\", \"No unpaid invoices\"]"},
                {"name": "requirements.open_questions", "description": "Which payment provider?"},
            ],
        )
        result = run_role_task(data, "product_manager")
        brief = result["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_product_brief(brief)["valid"], brief)
        self.assertEqual(len(brief["goals"]), 2)
        self.assertEqual([f["name"] for f in brief["features"]], ["Invoice email", "Discount codes", "Product list"])
        self.assertEqual([f["priority"] for f in brief["features"]], ["should", "could", "must"])
        self.assertEqual(brief["targetUsers"], ["Small shop owners", "Market sellers"])
        self.assertEqual(brief["successMetrics"], ["Ten shops publish a product", "No unpaid invoices"])
        self.assertEqual(brief["openQuestions"], ["Which payment provider?"])
        self.assertNotIn("Who are the target users?", brief["openQuestions"])

    def test_requirements_baseline_is_valid_and_maps_ids_and_categories(self):
        data = task(
            metadata={"agentRole": "Business Analyst"},
            inputs=[
                {"name": "requirements.idea", "description": "Build a local-first shop API."},
                {"name": "project.stack", "description": "Node.js"},
                {"name": "requirements.functional", "description": "must: List products\nshould: Create orders\nUsers can cancel orders"},
                {"name": "requirements.non_functional", "description": "security: No secret in logs\nperformance: Search answers in 2 seconds\nKeep the code modular"},
            ],
        )
        result = run_role_task(data, "business_analyst")
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "role-baseline")
        self.assertEqual(meta["roleSchema"], "requirements-baseline")
        self.assertEqual(result["outputs"][0]["name"], "requirements_baseline")
        baseline = meta["structuredOutput"]["data"]
        self.assertTrue(validate_requirements_baseline(baseline)["valid"], baseline)
        self.assertEqual([f["id"] for f in baseline["functionalRequirements"]], ["FR-01", "FR-02", "FR-03"])
        self.assertEqual([f["priority"] for f in baseline["functionalRequirements"]], ["must", "should", "could"])
        self.assertEqual(baseline["functionalRequirements"][0]["title"], "List products")
        self.assertEqual(len(baseline["functionalRequirements"][0]["acceptanceCriteria"]), 2)
        self.assertEqual(
            [(n["id"], n["category"]) for n in baseline["nonFunctionalRequirements"]],
            [("NFR-01", "security"), ("NFR-02", "performance"), ("NFR-03", "maintainability")],
        )
        self.assertEqual(baseline["constraints"], ["Do not change the public API."])
        self.assertEqual(baseline["assumptions"][0], "Stack preference: Node.js")
        self.assertEqual(baseline["unresolvedQuestions"], [])

    def test_baseline_uses_idea_sentences_and_marks_unknowns(self):
        data = task(
            metadata={"agentRole": "Business Analyst"},
            inputs=[{"name": "requirements.idea", "description": "Track tasks. Show daily reports."}],
            constraints=[],
        )
        baseline = run_role_task(data, "business_analyst")["metadata"]["structuredOutput"]["data"]
        self.assertTrue(validate_requirements_baseline(baseline)["valid"], baseline)
        self.assertEqual([f["title"] for f in baseline["functionalRequirements"]], ["Track tasks.", "Show daily reports."])
        self.assertEqual([f["priority"] for f in baseline["functionalRequirements"]], ["must", "should"])
        self.assertEqual(baseline["nonFunctionalRequirements"], [])
        self.assertIn("Which technology stack is preferred?", baseline["unresolvedQuestions"])
        self.assertIn("Which constraints apply to the project?", baseline["unresolvedQuestions"])


class LlmRoleTests(unittest.TestCase):
    def test_llm_brief_success_sets_mode_and_usage(self):
        gateway = FakeGateway(result={"text": json.dumps(llm_brief()), "usage": valid_usage()})
        policy = {"taskClass": "planning", "allowedProviders": ["bansos"], "maxTokens": 800}
        result = run_role_task(task(), "product_manager", gateway=gateway, policy=policy)
        self.assertTrue(validate_agent_result(result)["valid"], result)
        meta = result["metadata"]
        self.assertEqual(meta["executor"], "llm-gateway")
        self.assertEqual(meta["mode"], "llm")
        self.assertTrue(meta["modelCalled"])
        self.assertEqual(meta["llm"]["provider"], "bansos")
        self.assertEqual(meta["structuredOutput"]["data"]["role"], "product_manager")
        self.assertTrue(validate_product_brief(meta["structuredOutput"]["data"])["valid"])
        call = gateway.calls[0]
        self.assertEqual(call["task_class"], "planning")
        self.assertEqual(call["allowed_providers"], ["bansos"])
        self.assertEqual(call["max_tokens"], 800)
        self.assertIn("Product Manager", call["prompt"])
        self.assertIn("Build a shop API for small shops.", call["prompt"])

    def test_llm_business_analyst_accepts_fenced_json(self):
        baseline = {
            "contractVersion": "1.0",
            "role": "business_analyst",
            "mode": "llm",
            "summary": "One functional requirement.",
            "functionalRequirements": [
                {
                    "id": "FR-01",
                    "title": "List products",
                    "description": "Users can list products.",
                    "priority": "must",
                    "acceptanceCriteria": ["Products are listed."],
                }
            ],
            "nonFunctionalRequirements": [],
            "constraints": [],
            "assumptions": [],
            "unresolvedQuestions": ["Which stack?"],
        }
        gateway = FakeGateway(result={"text": "```json\n" + json.dumps(baseline) + "\n```", "usage": valid_usage()})
        result = run_role_task(task(metadata={"agentRole": "Business Analyst"}), "business_analyst", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertEqual(result["metadata"]["role"], "business_analyst")
        self.assertEqual(result["metadata"]["mode"], "llm")
        self.assertTrue(validate_requirements_baseline(result["metadata"]["structuredOutput"]["data"])["valid"])

    def test_llm_protocol_fields_are_set_by_runtime(self):
        payload = llm_brief(role="business_analyst", mode="deterministic", contractVersion="9.9")
        gateway = FakeGateway(result={"text": json.dumps(payload), "usage": valid_usage()})
        result = run_role_task(task(), "product_manager", gateway=gateway)
        self.assertEqual(result["status"], "SUCCEEDED")
        data = result["metadata"]["structuredOutput"]["data"]
        self.assertEqual((data["contractVersion"], data["role"], data["mode"]), ("1.0", "product_manager", "llm"))

    def test_invalid_json_or_schema_returns_failed_invalid_role_output(self):
        cases = [
            "This is not JSON.",
            json.dumps(["a", "list"]),
            json.dumps(llm_brief(features=[{"name": "A", "priority": "wish", "value": "V"}])),
            json.dumps(llm_brief(extra="unknown field")),
        ]
        for text in cases:
            gateway = FakeGateway(result={"text": text, "usage": valid_usage()})
            result = run_role_task(task(), "product_manager", gateway=gateway)
            self.assertTrue(validate_agent_result(result)["valid"], result)
            self.assertEqual(result["status"], "FAILED")
            self.assertEqual(result["error"]["code"], "invalid_role_output")
            self.assertEqual(result["outputs"], [])
            dumped = json.dumps(result)
            self.assertNotIn("wish", dumped)
            self.assertNotIn("unknown field", dumped)
            self.assertNotIn("This is not JSON", dumped)
            self.assertEqual(result["metadata"]["llm"]["errorCode"], None)

    def test_gateway_error_returns_safe_failed_result(self):
        error = LlmError("provider_timeout", retryable=True, attempts=2, usage=valid_usage("failed", "provider_timeout"))
        result = run_role_task(task(), "product_manager", gateway=FakeGateway(error=error))
        self.assertTrue(validate_agent_result(result)["valid"], result)
        self.assertEqual(result["status"], "FAILED")
        self.assertEqual(result["error"]["code"], "provider_timeout")
        self.assertEqual(result["metadata"]["llm"]["status"], "failed")

        plain = run_role_task(task(), "product_manager", gateway=FakeGateway(error=LlmError("provider_timeout")))
        self.assertEqual(plain["error"]["code"], "provider_timeout")
        self.assertEqual(plain["metadata"]["llm"]["taskClass"], "planning")

    def test_default_executor_keeps_core_behavior_for_non_role_tasks(self):
        plain = task(metadata={"taskKey": "design"})
        base = run_default_task(plain)
        self.assertTrue(validate_agent_result(base)["valid"])
        self.assertFalse(base["metadata"]["modelCalled"])
        self.assertNotIn("role", base["metadata"])

        gateway = FakeGateway(result={"text": "Answer", "usage": valid_usage()})
        llm = run_default_task(plain, gateway=gateway)
        self.assertEqual(llm["outputs"][0]["name"], "response")
        self.assertTrue(llm["metadata"]["llm"] is not None)

        role = run_default_task(task(), gateway=FakeGateway(result={"text": json.dumps(llm_brief()), "usage": valid_usage()}))
        self.assertEqual(role["metadata"]["role"], "product_manager")
        self.assertEqual(role["metadata"]["executor"], "llm-gateway")


class RoleApiTests(unittest.TestCase):
    def test_app_runs_deterministic_roles_from_task_metadata(self):
        client = TestClient(create_app(CONFIG, TOKEN))
        headers = {"x-internal-token": TOKEN}
        pm = client.post("/internal/agent-runs/execute", json=task(), headers=headers)
        self.assertEqual(pm.status_code, 200)
        body = pm.json()
        self.assertEqual(body["status"], "SUCCEEDED")
        self.assertEqual(body["metadata"]["role"], "product_manager")
        self.assertFalse(body["metadata"]["modelCalled"])
        self.assertTrue(validate_product_brief(body["metadata"]["structuredOutput"]["data"])["valid"])
        self.assertNotIn(TOKEN, pm.text)

        ba = client.post(
            "/internal/agent-runs/execute",
            json=task(metadata={"agentRole": "Business Analyst"}),
            headers=headers,
        )
        self.assertEqual(ba.status_code, 200)
        self.assertEqual(ba.json()["metadata"]["role"], "business_analyst")
        self.assertTrue(validate_requirements_baseline(ba.json()["metadata"]["structuredOutput"]["data"])["valid"])

    def test_app_without_gateway_uses_deterministic_baseline_even_with_llm_enabled_policy(self):
        client = TestClient(create_app(CONFIG, TOKEN))
        envelope = {"task": task(), "modelPolicy": {"taskClass": "planning", "allowedProviders": ["bansos"]}}
        res = client.post(
            "/internal/agent-runs/execute",
            json=envelope,
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["metadata"]["mode"], "deterministic")


if __name__ == "__main__":
    unittest.main()
