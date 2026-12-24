import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.contracts import validate_agent_result  # noqa: E402
from app.llm.executor import run_llm_task  # noqa: E402
from app.llm.gateway import LlmError  # noqa: E402

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"


def task(**overrides):
    data = {
        "contractVersion": "1.0",
        "taskId": ID1,
        "workspaceId": ID2,
        "workflowId": ID3,
        "agentId": ID1,
        "division": "genesis",
        "objective": "Plan the backend work.",
        "inputs": [{"name": "requirements", "description": "Approved requirements"}],
        "constraints": ["Do not change the public API."],
    }
    data.update(overrides)
    return data


def usage(status="ok", error=None):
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


class ExecutorTests(unittest.TestCase):
    def test_success_builds_valid_result_with_llm_metadata(self):
        gateway = FakeGateway(result={"text": "Here is the plan.", "usage": usage()})
        policy = {"taskClass": "planning", "allowedProviders": ["bansos"], "maxTokens": 120}
        result = run_llm_task(task(), gateway, policy)
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertEqual(result["summary"], "Here is the plan.")
        self.assertEqual(result["outputs"][0]["name"], "response")
        self.assertEqual(result["outputs"][0]["summary"], "Here is the plan.")
        self.assertEqual(result["artifacts"], [])
        self.assertTrue(result["metadata"]["modelCalled"])
        self.assertFalse(result["metadata"]["toolCalled"])
        self.assertEqual(result["metadata"]["llm"]["provider"], "bansos")
        self.assertNotIn("error", result)

        call = gateway.calls[0]
        self.assertEqual(call["task_class"], "planning")
        self.assertEqual(call["allowed_providers"], ["bansos"])
        self.assertEqual(call["max_tokens"], 120)
        self.assertIn("Objective: Plan the backend work.", call["prompt"])
        self.assertIn("requirements", call["prompt"])
        self.assertIn("constraint", call["prompt"].lower())

    def test_long_output_is_truncated_to_contract_limits(self):
        gateway = FakeGateway(result={"text": "x" * 5000, "usage": usage()})
        result = run_llm_task(task(), gateway, {"allowedProviders": ["bansos"]})
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(len(result["summary"]), 4000)
        self.assertEqual(len(result["outputs"][0]["summary"]), 2000)
        self.assertEqual(gateway.calls[0]["task_class"], "default")

    def test_gateway_error_becomes_valid_failed_result(self):
        err = LlmError("provider_not_allowed", usage=usage(status="denied", error="provider_not_allowed"))
        gateway = FakeGateway(error=err)
        result = run_llm_task(task(), gateway, None)
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(result["status"], "FAILED")
        self.assertEqual(result["error"]["code"], "provider_not_allowed")
        self.assertIn("policy", result["error"]["message"])
        self.assertEqual(result["metadata"]["llm"]["status"], "denied")
        self.assertEqual(gateway.calls[0]["allowed_providers"], [])
        self.assertIsNone(gateway.calls[0]["max_tokens"])

    def test_error_without_usage_gets_safe_fallback_and_unknown_code(self):
        gateway = FakeGateway(error=LlmError("something_new"))
        result = run_llm_task(task(), gateway, {"taskClass": "analysis", "allowedProviders": ["bansos"]})
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(result["status"], "FAILED")
        self.assertEqual(result["error"]["code"], "provider_error")
        llm = result["metadata"]["llm"]
        self.assertEqual(llm["provider"], "none")
        self.assertEqual(llm["taskClass"], "analysis")
        self.assertEqual(llm["errorCode"], "provider_error")
        self.assertEqual(llm["totalTokens"], 0)

    def test_no_secret_text_in_failed_result(self):
        gateway = FakeGateway(error=LlmError("provider_unauthorized", usage=usage(status="failed", error="provider_unauthorized")))
        result = run_llm_task(task(), gateway, {"allowedProviders": ["bansos"]})
        text = str(result)
        self.assertNotIn("test-provider-key", text)
        self.assertNotIn("Bearer", text)


if __name__ == "__main__":
    unittest.main()
