import sys
import threading
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.llm.config import LlmConfig  # noqa: E402
from app.llm.gateway import LlmError, LlmGateway, estimate_tokens  # noqa: E402
from app.llm.provider import ProviderError, ProviderResponse  # noqa: E402


def make_config(**overrides):
    base = {
        "enabled": True,
        "provider": "bansos",
        "base_url": "https://example.invalid/v1",
        "model": "default-model",
        "task_class_models": (("planning", "plan-model"),),
        "timeout_ms": 2000,
        "max_retries": 2,
        "max_concurrent_requests": 2,
        "max_prompt_tokens": 100,
        "max_completion_tokens": 50,
        "retry_base_ms": 100,
        "cost_input_per_1k_usd": 1.0,
        "cost_output_per_1k_usd": 2.0,
    }
    base.update(overrides)
    return LlmConfig(**base)


class FakeAdapter:
    def __init__(self, results):
        self.results = list(results)
        self.calls = []

    def complete(self, *, model, messages, max_tokens):
        self.calls.append({"model": model, "messages": messages, "max_tokens": max_tokens})
        item = self.results.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


class Clock:
    def __init__(self, values):
        self.values = list(values)

    def __call__(self):
        return self.values.pop(0) if len(self.values) > 1 else self.values[0]


def ok_response(text="Answer", tokens=(10, 5)):
    return ProviderResponse(
        text=text,
        model="served",
        prompt_tokens=tokens[0],
        completion_tokens=tokens[1],
    )


class GatewayTests(unittest.TestCase):
    def test_disabled_config_and_missing_key_are_refused(self):
        with self.assertRaises(ValueError):
            LlmGateway(LlmConfig(), "key")
        with self.assertRaises(ValueError):
            LlmGateway(make_config(), "")

    def test_success_returns_normalized_text_and_usage(self):
        adapter = FakeAdapter([ok_response()])
        sleeps = []
        gateway = LlmGateway(
            make_config(),
            "key",
            adapter=adapter,
            monotonic=Clock([1.0, 1.25]),
            sleeper=sleeps.append,
            new_id=lambda: "req-1",
        )
        out = gateway.generate(
            task_class="planning",
            prompt="Plan the work.",
            allowed_providers=["bansos"],
            max_tokens=20,
        )
        self.assertEqual(out["text"], "Answer")
        self.assertEqual(adapter.calls[0]["model"], "plan-model")
        self.assertEqual(adapter.calls[0]["max_tokens"], 20)
        usage = out["usage"]
        self.assertEqual(usage["provider"], "bansos")
        self.assertEqual(usage["model"], "plan-model")
        self.assertEqual(usage["status"], "ok")
        self.assertEqual(usage["promptTokens"], 10)
        self.assertEqual(usage["completionTokens"], 5)
        self.assertEqual(usage["totalTokens"], 15)
        self.assertFalse(usage["tokensEstimated"])
        self.assertEqual(usage["latencyMs"], 250)
        self.assertEqual(usage["estimatedCostUsd"], 0.02)
        self.assertEqual(usage["attempts"], 1)
        self.assertEqual(usage["requestId"], "req-1")
        self.assertEqual(usage["redacted"], False)
        self.assertEqual(sleeps, [])

    def test_policy_denial_happens_before_provider_call(self):
        for allowed in ([], ["none"], ["other"]):
            adapter = FakeAdapter([])
            gateway = LlmGateway(make_config(), "key", adapter=adapter)
            with self.assertRaises(LlmError) as ctx:
                gateway.generate(
                    task_class="planning",
                    prompt="Work.",
                    allowed_providers=allowed,
                )
            self.assertEqual(ctx.exception.code, "provider_not_allowed")
            self.assertEqual(ctx.exception.usage["status"], "denied")
            self.assertEqual(ctx.exception.usage["errorCode"], "provider_not_allowed")
            self.assertEqual(adapter.calls, [])

    def test_missing_model_is_rejected_before_call(self):
        adapter = FakeAdapter([])
        gateway = LlmGateway(make_config(model="", task_class_models=()), "key", adapter=adapter)
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"])
        self.assertEqual(ctx.exception.code, "model_not_configured")
        self.assertEqual(adapter.calls, [])

    def test_prompt_is_redacted_and_oversized_prompt_is_blocked(self):
        adapter = FakeAdapter([ok_response()])
        gateway = LlmGateway(make_config(), "key", adapter=adapter, monotonic=Clock([1.0]))
        gateway.generate(
            task_class="planning",
            prompt="Use Bearer abcdefgh12345 and password: hunter2 and sk-abcdefghijk",
            allowed_providers=["bansos"],
        )
        sent = adapter.calls[0]["messages"][1]["content"]
        self.assertNotIn("abcdefgh12345", sent)
        self.assertNotIn("hunter2", sent)
        self.assertNotIn("sk-abcdefghijk", sent)
        self.assertIn("[REDACTED]", sent)
        self.assertEqual(adapter.calls[0]["messages"][0]["role"], "system")

        blocked = FakeAdapter([])
        gateway2 = LlmGateway(make_config(), "key", adapter=blocked)
        with self.assertRaises(LlmError) as ctx:
            gateway2.generate(
                task_class="planning",
                prompt="x" * 500,
                allowed_providers=["bansos"],
            )
        self.assertEqual(ctx.exception.code, "prompt_too_large")
        self.assertEqual(blocked.calls, [])

    def test_completion_tokens_are_clamped_to_hard_ceiling(self):
        adapter = FakeAdapter([ok_response(), ok_response()])
        gateway = LlmGateway(make_config(), "key", adapter=adapter, monotonic=Clock([1.0]))
        gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"], max_tokens=500)
        gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"], max_tokens=10)
        self.assertEqual(adapter.calls[0]["max_tokens"], 50)
        self.assertEqual(adapter.calls[1]["max_tokens"], 10)

    def test_estimated_tokens_when_provider_omits_usage(self):
        adapter = FakeAdapter([ok_response(text="Hello world", tokens=(None, None))])
        gateway = LlmGateway(make_config(), "key", adapter=adapter, monotonic=Clock([1.0]))
        out = gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"])
        usage = out["usage"]
        self.assertTrue(usage["tokensEstimated"])
        self.assertEqual(usage["promptTokens"], estimate_tokens(adapter.calls[0]["messages"][0]["content"] + "\n" + adapter.calls[0]["messages"][1]["content"]))
        self.assertEqual(usage["completionTokens"], estimate_tokens("Hello world"))
        self.assertGreater(usage["promptTokens"], 0)

    def test_retries_are_bounded_and_backoff_is_recorded(self):
        adapter = FakeAdapter([
            ProviderError("provider_unavailable", True),
            ProviderError("provider_timeout", True),
            ok_response(),
        ])
        sleeps = []
        gateway = LlmGateway(make_config(), "key", adapter=adapter, sleeper=sleeps.append, monotonic=Clock([1.0]))
        out = gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"])
        self.assertEqual(out["usage"]["attempts"], 3)
        self.assertEqual(sleeps, [0.1, 0.2])
        self.assertEqual(len(adapter.calls), 3)

    def test_non_retryable_and_exhausted_errors_stop(self):
        adapter = FakeAdapter([ProviderError("provider_unauthorized", False)])
        sleeps = []
        gateway = LlmGateway(make_config(), "key", adapter=adapter, sleeper=sleeps.append, monotonic=Clock([1.0]))
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"])
        self.assertEqual(ctx.exception.code, "provider_unauthorized")
        self.assertEqual(ctx.exception.usage["attempts"], 1)
        self.assertEqual(sleeps, [])

        adapter2 = FakeAdapter([
            ProviderError("provider_unavailable", True),
            ProviderError("provider_unavailable", True),
            ProviderError("provider_unavailable", True),
        ])
        gateway2 = LlmGateway(make_config(), "key", adapter=adapter2, sleeper=lambda _: None, monotonic=Clock([1.0]))
        with self.assertRaises(LlmError) as ctx2:
            gateway2.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"])
        self.assertEqual(ctx2.exception.code, "provider_unavailable")
        self.assertEqual(ctx2.exception.usage["attempts"], 3)
        self.assertEqual(len(adapter2.calls), 3)

    def test_provider_over_ceiling_is_rejected(self):
        adapter = FakeAdapter([ok_response(tokens=(10, 51))])
        gateway = LlmGateway(make_config(), "key", adapter=adapter, monotonic=Clock([1.0]))
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"])
        self.assertEqual(ctx.exception.code, "token_limit_exceeded")
        self.assertEqual(ctx.exception.usage["status"], "failed")

    def test_concurrency_cap_limits_parallel_calls(self):
        lock = threading.Lock()
        state = {"active": 0, "max": 0}

        class SlowAdapter:
            def complete(self, *, model, messages, max_tokens):
                with lock:
                    state["active"] += 1
                    state["max"] = max(state["max"], state["active"])
                time.sleep(0.03)
                with lock:
                    state["active"] -= 1
                return ok_response()

        cfg = make_config(max_concurrent_requests=1, max_prompt_tokens=1000, max_completion_tokens=100)
        gateway = LlmGateway(cfg, "key", adapter=SlowAdapter())
        results = []
        errors = []

        def call():
            try:
                results.append(gateway.generate(task_class="planning", prompt="Work.", allowed_providers=["bansos"]))
            except Exception as exc:  # pragma: no cover
                errors.append(exc)

        threads = [threading.Thread(target=call) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        self.assertEqual(errors, [])
        self.assertEqual(len(results), 2)
        self.assertEqual(state["max"], 1)


if __name__ == "__main__":
    unittest.main()
