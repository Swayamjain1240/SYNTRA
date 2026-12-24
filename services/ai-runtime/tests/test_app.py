import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402

from app.config import RuntimeConfig  # noqa: E402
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
        "objective": "Plan the backend work.",
        "inputs": [],
        "constraints": [],
    }
    data.update(overrides)
    return data


class AppTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(create_app(CONFIG, TOKEN))

    def test_health_needs_no_token_and_has_no_secret(self):
        res = self.client.get("/health")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"status": "ok", "app": "SYNTRA", "env": "local"})
        self.assertEqual(res.headers.get("x-content-type-options"), "nosniff")
        self.assertNotIn(TOKEN, res.text)

    def test_internal_endpoint_requires_token(self):
        for headers in ({}, {"x-internal-token": "wrong"}, {"x-internal-token": TOKEN + "x"}):
            res = self.client.post("/internal/agent-runs/execute", json=task(), headers=headers)
            self.assertEqual(res.status_code, 401)
            self.assertEqual(res.json(), {"error": "unauthorized"})
            self.assertNotIn(TOKEN, res.text)

    def test_valid_task_returns_valid_result(self):
        res = self.client.post(
            "/internal/agent-runs/execute",
            json=task(),
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["status"], "SUCCEEDED")
        self.assertEqual(body["taskId"], ID1)
        self.assertFalse(body["metadata"]["modelCalled"])
        self.assertNotIn(TOKEN, res.text)

    def test_invalid_task_and_json_get_stable_codes(self):
        headers = {"x-internal-token": TOKEN}
        bad = self.client.post("/internal/agent-runs/execute", json=task(objective=""), headers=headers)
        self.assertEqual(bad.status_code, 400)
        self.assertEqual(bad.json(), {"error": "invalid_agent_task"})

        raw = self.client.post(
            "/internal/agent-runs/execute",
            content='{"taskId":',
            headers={**headers, "content-type": "application/json"},
        )
        self.assertEqual(raw.status_code, 400)
        self.assertEqual(raw.json(), {"error": "invalid_json"})

        large = self.client.post(
            "/internal/agent-runs/execute",
            content="{" + "x" * (70 * 1024) + "}",
            headers={**headers, "content-type": "application/json"},
        )
        self.assertEqual(large.status_code, 413)
        self.assertEqual(large.json(), {"error": "payload_too_large"})

    def test_invalid_executor_result_returns_422_without_payload(self):
        app = create_app(CONFIG, TOKEN, executor=lambda _t: {"nope": "secret-value"})
        client = TestClient(app)
        res = client.post(
            "/internal/agent-runs/execute",
            json=task(),
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 422)
        self.assertEqual(res.json(), {"error": "invalid_agent_result"})
        self.assertNotIn("secret-value", res.text)

    def test_empty_internal_token_is_refused(self):
        with self.assertRaises(ValueError):
            create_app(CONFIG, "")

    def test_gateway_envelope_passes_model_policy_and_returns_usage(self):
        calls = []
        usage = {
            "provider": "bansos",
            "model": "plan-model",
            "taskClass": "planning",
            "status": "ok",
            "promptTokens": 10,
            "completionTokens": 5,
            "totalTokens": 15,
            "tokensEstimated": False,
            "latencyMs": 120,
            "estimatedCostUsd": 0.0,
            "costEstimated": True,
            "attempts": 1,
            "requestId": "req-1",
            "errorCode": None,
            "redacted": False,
        }

        class FakeGateway:
            def generate(self, **kwargs):
                calls.append(kwargs)
                return {"text": "Gateway answer", "usage": usage}

        client = TestClient(create_app(CONFIG, TOKEN, gateway=FakeGateway()))
        policy = {"taskClass": "planning", "allowedProviders": ["bansos"], "maxTokens": 120}
        res = client.post(
            "/internal/agent-runs/execute",
            json={"task": task(), "modelPolicy": policy},
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["status"], "SUCCEEDED")
        self.assertTrue(body["metadata"]["modelCalled"])
        self.assertEqual(body["metadata"]["llm"]["provider"], "bansos")
        self.assertEqual(calls[0]["task_class"], "planning")
        self.assertEqual(calls[0]["allowed_providers"], ["bansos"])
        self.assertEqual(calls[0]["max_tokens"], 120)
        self.assertNotIn(TOKEN, res.text)

    def test_gateway_denial_returns_valid_failed_result(self):
        class DenyGateway:
            def generate(self, **kwargs):
                raise LlmError(
                    "provider_not_allowed",
                    usage={
                        "provider": "bansos",
                        "model": "none",
                        "taskClass": "default",
                        "status": "denied",
                        "promptTokens": 0,
                        "completionTokens": 0,
                        "totalTokens": 0,
                        "tokensEstimated": False,
                        "latencyMs": 0,
                        "estimatedCostUsd": 0.0,
                        "costEstimated": True,
                        "attempts": 0,
                        "requestId": "req-1",
                        "errorCode": "provider_not_allowed",
                        "redacted": False,
                    },
                )

        client = TestClient(create_app(CONFIG, TOKEN, gateway=DenyGateway()))
        res = client.post(
            "/internal/agent-runs/execute",
            json=task(),
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertEqual(body["status"], "FAILED")
        self.assertEqual(body["error"]["code"], "provider_not_allowed")
        self.assertEqual(body["metadata"]["llm"]["status"], "denied")

    def test_gateway_envelope_rejects_unknown_keys(self):
        client = TestClient(create_app(CONFIG, TOKEN, gateway=object()))
        res = client.post(
            "/internal/agent-runs/execute",
            json={"task": task(), "modelPolicy": {}, "extra": True},
            headers={"x-internal-token": TOKEN},
        )
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json(), {"error": "invalid_agent_task"})


if __name__ == "__main__":
    unittest.main()
