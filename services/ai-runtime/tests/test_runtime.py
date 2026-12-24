import sys
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import RuntimeConfig  # noqa: E402
from app.contracts import validate_agent_result  # noqa: E402
from app.runtime import InvalidAgentResult, InvalidAgentTask, execute_task  # noqa: E402

ID1 = "11111111-1111-4111-8111-111111111111"
ID2 = "22222222-2222-4222-8222-222222222222"
ID3 = "33333333-3333-4333-8333-333333333333"

CONFIG = RuntimeConfig(
    app_name="SYNTRA",
    app_env="test",
    port=8000,
    execution_timeout_seconds=1,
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


class RuntimeTests(unittest.TestCase):
    def test_base_executor_returns_valid_result_without_model_or_tool(self):
        result = execute_task(task(), CONFIG)
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(result["status"], "SUCCEEDED")
        self.assertEqual(result["taskId"], ID1)
        self.assertEqual(result["agentId"], ID1)
        self.assertEqual(result["workspaceId"], ID2)
        self.assertFalse(result["metadata"]["modelCalled"])
        self.assertFalse(result["metadata"]["toolCalled"])
        self.assertEqual(result["artifacts"], [])

    def test_invalid_task_is_rejected_before_execution(self):
        called = []
        with self.assertRaises(InvalidAgentTask):
            execute_task(task(objective=""), CONFIG, executor=lambda t: called.append(t))
        self.assertEqual(called, [])
        errors = None
        try:
            execute_task(task(extra=1), CONFIG)
        except InvalidAgentTask as exc:
            errors = exc.errors
        self.assertTrue(any(e["rule"] == "additionalProperties" for e in errors))

    def test_invalid_executor_result_is_rejected(self):
        with self.assertRaises(InvalidAgentResult):
            execute_task(task(), CONFIG, executor=lambda t: {"status": "SUCCEEDED"})
        with self.assertRaises(InvalidAgentResult):
            execute_task(
                task(),
                CONFIG,
                executor=lambda t: {
                    "contractVersion": "1.0",
                    "taskId": ID1,
                    "workspaceId": ID2,
                    "agentId": ID1,
                    "status": "FAILED",
                    "summary": "failed without error",
                    "outputs": [],
                    "artifacts": [],
                    "metadata": {},
                },
            )

    def test_executor_exception_becomes_safe_failed_result(self):
        def boom(_task):
            raise RuntimeError("postgresql://user:secret@host/db")

        result = execute_task(task(), CONFIG, executor=boom)
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(result["status"], "FAILED")
        self.assertEqual(result["error"]["code"], "executor_error")
        self.assertNotIn("secret", str(result))

    def test_timeout_becomes_valid_timed_out_result(self):
        def slow(_task):
            time.sleep(1.5)
            return {}

        result = execute_task(task(), CONFIG, executor=slow, timeout_seconds=0.1)
        self.assertTrue(validate_agent_result(result)["valid"])
        self.assertEqual(result["status"], "TIMED_OUT")
        self.assertEqual(result["error"]["code"], "execution_timeout")


if __name__ == "__main__":
    unittest.main()
