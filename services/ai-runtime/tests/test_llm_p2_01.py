"""Tests for P2-01 provider evaluation support: fallback, tags, health, AEGIS guard."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.config import ConfigError, RuntimeConfig  # noqa: E402
from app.llm.config import (  # noqa: E402
    LlmConfig,
    read_llm_config,
    require_llm_fallback_key,
)
from app.llm.executor import run_llm_task  # noqa: E402
from app.llm.gateway import FALLBACK_ERROR_CODES, LlmError, LlmGateway  # noqa: E402
from app.llm.provider import OpenAICompatibleProvider, ProviderError, ProviderResponse  # noqa: E402
from app.main import create_app  # noqa: E402

KEY = "test-primary-key-0123456789"
FALLBACK_KEY = "test-fallback-key-0123456789"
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


def enabled_env(**overrides):
    env = {
        "LLM_ENABLED": "true",
        "LLM_PROVIDER": "bansos",
        "LLM_BASE_URL": "https://example.invalid/v1",
        "LLM_MODEL": "default-model",
        "LLM_TASK_CLASS_MODELS": "planning=plan-model",
        "LLM_PROMPT_VERSION": "gateway-v2",
    }
    env.update(overrides)
    return env


def make_config(**overrides):
    base = {
        "enabled": True,
        "provider": "bansos",
        "base_url": "https://example.invalid/v1",
        "model": "default-model",
        "task_class_models": (("planning", "plan-model"),),
        "fallback_provider": "none",
        "fallback_base_url": "",
        "fallback_model": "",
        "prompt_version": "gateway-v2",
        "timeout_ms": 2000,
        "max_retries": 1,
        "max_concurrent_requests": 2,
        "max_prompt_tokens": 200,
        "max_completion_tokens": 50,
        "retry_base_ms": 100,
        "cost_input_per_1k_usd": 1.0,
        "cost_output_per_1k_usd": 2.0,
    }
    base.update(overrides)
    return LlmConfig(**base)


class FakeAdapter:
    def __init__(self, results, health_result=None):
        self.results = list(results)
        self.health_result = health_result
        self.calls = []

    def complete(self, *, model, messages, max_tokens):
        self.calls.append({"model": model, "messages": messages, "max_tokens": max_tokens})
        item = self.results.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    def health(self):
        if isinstance(self.health_result, Exception):
            raise self.health_result
        return self.health_result or {"ok": True, "status": "ok", "modelCount": 2}


def ok_response(text="Answer", tokens=(10, 5), model="served-model"):
    return ProviderResponse(
        text=text,
        model=model,
        prompt_tokens=tokens[0],
        completion_tokens=tokens[1],
    )


def task(division="genesis"):
    return {
        "contractVersion": "1.0",
        "taskId": "11111111-1111-4111-8111-111111111111",
        "workspaceId": "22222222-2222-4222-8222-222222222222",
        "workflowId": "33333333-3333-4333-8333-333333333333",
        "agentId": "11111111-1111-4111-8111-111111111111",
        "division": division,
        "objective": "Plan a small synthetic service.",
        "inputs": [{"name": "task", "description": "Synthetic plan input."}],
        "constraints": ["Use synthetic data only."],
    }


class ConfigTests(unittest.TestCase):
    def test_disabled_default_ignores_new_settings(self):
        cfg = read_llm_config({"LLM_ENABLED": "false", "LLM_FALLBACK_PROVIDER": "bad"})
        self.assertFalse(cfg.enabled)
        self.assertEqual(cfg.fallback_provider, "none")
        self.assertEqual(cfg.prompt_version, "gateway-v1")

    def test_fallback_and_prompt_version_are_typed(self):
        cfg = read_llm_config(
            enabled_env(
                LLM_FALLBACK_PROVIDER="openai_compatible",
                LLM_FALLBACK_BASE_URL="https://fallback.invalid/v1",
                LLM_FALLBACK_MODEL="fallback-model",
            )
        )
        self.assertEqual(cfg.fallback_provider, "openai_compatible")
        self.assertEqual(cfg.fallback_model, "fallback-model")
        self.assertEqual(cfg.prompt_version, "gateway-v2")

    def test_invalid_fallback_settings_fail_closed_without_echoing_values(self):
        cases = [
            ({"LLM_FALLBACK_PROVIDER": "same", "LLM_FALLBACK_BASE_URL": "https://x.invalid", "LLM_FALLBACK_MODEL": "m"}, "LLM_FALLBACK_PROVIDER"),
            ({"LLM_FALLBACK_PROVIDER": "bansos"}, "LLM_FALLBACK_PROVIDER"),
            ({"LLM_FALLBACK_PROVIDER": "openai_compatible", "LLM_FALLBACK_BASE_URL": "ftp://secret-host"}, "LLM_FALLBACK_BASE_URL"),
            ({"LLM_FALLBACK_PROVIDER": "openai_compatible", "LLM_FALLBACK_BASE_URL": "https://x.invalid"}, "LLM_FALLBACK_MODEL"),
            ({"LLM_PROMPT_VERSION": "bad tag!"}, "LLM_PROMPT_VERSION"),
        ]
        for patch, key in cases:
            env = enabled_env(**patch)
            if key == "LLM_FALLBACK_PROVIDER" and patch.get("LLM_FALLBACK_PROVIDER") == "bansos":
                env.pop("LLM_FALLBACK_BASE_URL", None)
            with self.assertRaises(ConfigError, msg=key) as ctx:
                read_llm_config(env)
            self.assertIn(key, str(ctx.exception))
            self.assertNotIn("secret-host", str(ctx.exception))

    def test_fallback_key_fails_closed_with_key_name_only(self):
        self.assertEqual(require_llm_fallback_key({"LLM_FALLBACK_API_KEY": " value "}), "value")
        with self.assertRaises(ConfigError) as ctx:
            require_llm_fallback_key({})
        self.assertIn("LLM_FALLBACK_API_KEY", str(ctx.exception))


class ProviderHealthTests(unittest.TestCase):
    def test_health_checks_models_endpoint_without_body_leak(self):
        seen = {}

        def handler(request):
            seen["url"] = str(request.url)
            seen["auth"] = request.headers.get("authorization")
            return httpx.Response(200, json={"data": [{"id": "m1"}, {"id": "m2"}]})

        provider = OpenAICompatibleProvider(
            "https://example.invalid/v1", KEY, 2.0, transport=httpx.MockTransport(handler)
        )
        result = provider.health()
        self.assertEqual(seen["url"], "https://example.invalid/v1/models")
        self.assertEqual(seen["auth"], f"Bearer {KEY}")
        self.assertEqual(result, {"ok": True, "status": "ok", "modelCount": 2})
        self.assertNotIn(KEY, json.dumps(result))
        provider.close()

    def test_health_errors_are_safe(self):
        cases = [
            (401, "provider_unauthorized", False),
            (429, "provider_rate_limited", True),
            (500, "provider_unavailable", True),
            (404, "provider_error", False),
        ]
        for status, code, retryable in cases:
            provider = OpenAICompatibleProvider(
                "https://example.invalid/v1",
                KEY,
                2.0,
                transport=httpx.MockTransport(
                    lambda request, status=status: httpx.Response(status, text=f"raw {KEY}")
                ),
            )
            with self.assertRaises(ProviderError) as ctx:
                provider.health()
            self.assertEqual(ctx.exception.code, code)
            self.assertEqual(ctx.exception.retryable, retryable)
            self.assertNotIn(KEY, str(ctx.exception))
            provider.close()


class GatewayFallbackTests(unittest.TestCase):
    def test_fallback_success_sets_tags_and_fallback_usage(self):
        primary = FakeAdapter([ProviderError("provider_unavailable", True), ProviderError("provider_unavailable", True)])
        fallback = FakeAdapter([ok_response("Fallback answer", model="fallback-served")])
        cfg = make_config(fallback_provider="openai_compatible", fallback_base_url="https://fallback.invalid/v1", fallback_model="fallback-model")
        gateway = LlmGateway(
            cfg,
            KEY,
            adapter=primary,
            fallback_adapter=fallback,
            sleeper=lambda _: None,
            monotonic=lambda: 5.0,
            new_id=lambda: "req-fallback",
        )
        out = gateway.generate(
            task_class="planning",
            prompt="Synthetic prompt.",
            allowed_providers=["bansos", "openai_compatible"],
        )
        self.assertEqual(out["text"], "Fallback answer")
        usage = out["usage"]
        self.assertEqual(usage["provider"], "openai_compatible")
        self.assertEqual(usage["model"], "fallback-model")
        self.assertEqual(usage["modelVersion"], "fallback-served")
        self.assertEqual(usage["promptVersion"], "gateway-v2")
        self.assertTrue(usage["fallbackUsed"])
        self.assertEqual(usage["fallbackProvider"], "openai_compatible")
        self.assertEqual(usage["attempts"], 3)
        self.assertEqual(len(primary.calls), 2)
        self.assertEqual(len(fallback.calls), 1)

    def test_fallback_requires_policy_allowlist_and_safe_error(self):
        primary = FakeAdapter([ProviderError("provider_unavailable", True), ProviderError("provider_unavailable", True)])
        fallback = FakeAdapter([ok_response()])
        cfg = make_config(fallback_provider="openai_compatible", fallback_base_url="https://fallback.invalid/v1", fallback_model="fallback-model")
        gateway = LlmGateway(cfg, KEY, adapter=primary, fallback_adapter=fallback, sleeper=lambda _: None)
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(
                task_class="planning",
                prompt="Synthetic prompt.",
                allowed_providers=["bansos"],
            )
        self.assertEqual(ctx.exception.code, "provider_unavailable")
        self.assertFalse(ctx.exception.usage["fallbackUsed"])
        self.assertEqual(fallback.calls, [])

    def test_non_retryable_errors_do_not_fall_back(self):
        primary = FakeAdapter([ProviderError("provider_bad_request", False)])
        fallback = FakeAdapter([ok_response()])
        cfg = make_config(fallback_provider="openai_compatible", fallback_base_url="https://fallback.invalid/v1", fallback_model="fallback-model")
        gateway = LlmGateway(cfg, KEY, adapter=primary, fallback_adapter=fallback)
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(
                task_class="planning",
                prompt="Synthetic prompt.",
                allowed_providers=["bansos", "openai_compatible"],
            )
        self.assertEqual(ctx.exception.code, "provider_bad_request")
        self.assertEqual(fallback.calls, [])
        self.assertEqual(FALLBACK_ERROR_CODES, ("provider_rate_limited", "provider_timeout", "provider_unavailable"))

    def test_fallback_failure_reports_safe_final_provider_and_tags(self):
        primary = FakeAdapter([ProviderError("provider_timeout", True), ProviderError("provider_timeout", True)])
        fallback = FakeAdapter([ProviderError("provider_rate_limited", True), ProviderError("provider_rate_limited", True)])
        cfg = make_config(fallback_provider="openai_compatible", fallback_base_url="https://fallback.invalid/v1", fallback_model="fallback-model")
        gateway = LlmGateway(cfg, KEY, adapter=primary, fallback_adapter=fallback, sleeper=lambda _: None)
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(
                task_class="planning",
                prompt="Synthetic prompt.",
                allowed_providers=["bansos", "openai_compatible"],
            )
        usage = ctx.exception.usage
        self.assertEqual(ctx.exception.code, "provider_rate_limited")
        self.assertEqual(usage["provider"], "openai_compatible")
        self.assertTrue(usage["fallbackUsed"])
        self.assertEqual(usage["attempts"], 4)
        self.assertNotIn(KEY, json.dumps(usage))
        self.assertNotIn(FALLBACK_KEY, json.dumps(usage))

    def test_aegis_cannot_use_experimental_bansos_provider(self):
        adapter = FakeAdapter([ok_response()])
        gateway = LlmGateway(make_config(), KEY, adapter=adapter)
        with self.assertRaises(LlmError) as ctx:
            gateway.generate(
                task_class="planning",
                prompt="Synthetic prompt.",
                allowed_providers=["bansos"],
                division="aegis",
            )
        self.assertEqual(ctx.exception.code, "aegis_provider_blocked")
        self.assertEqual(ctx.exception.usage["status"], "denied")
        self.assertEqual(adapter.calls, [])

        executor_result = run_llm_task(
            task(division="aegis"),
            gateway,
            {"taskClass": "planning", "allowedProviders": ["bansos"]},
        )
        self.assertEqual(executor_result["status"], "FAILED")
        self.assertEqual(executor_result["error"]["code"], "aegis_provider_blocked")
        self.assertEqual(adapter.calls, [])

    def test_health_returns_safe_status_without_secret(self):
        adapter = FakeAdapter([], health_result={"ok": True, "status": "ok", "modelCount": 3})
        cfg = make_config(fallback_provider="openai_compatible", fallback_base_url="https://fallback.invalid/v1", fallback_model="fallback-model")
        gateway = LlmGateway(cfg, KEY, adapter=adapter, fallback_adapter=FakeAdapter([]))
        health = gateway.health()
        self.assertEqual(health["status"], "ok")
        self.assertTrue(health["fallbackConfigured"])
        self.assertEqual(health["fallbackProvider"], "openai_compatible")
        self.assertEqual(health["promptVersion"], "gateway-v2")
        self.assertNotIn(KEY, json.dumps(health))

        adapter.health_result = ProviderError("provider_timeout", True)
        failed = gateway.health()
        self.assertEqual(failed["status"], "unavailable")
        self.assertEqual(failed["errorCode"], "provider_timeout")
        self.assertNotIn(KEY, json.dumps(failed))

    def test_internal_health_endpoint_needs_token_and_disabled_gateway_is_safe(self):
        client = TestClient(create_app(CONFIG, TOKEN))
        self.assertEqual(client.get("/internal/llm/health").status_code, 401)
        res = client.get("/internal/llm/health", headers={"x-internal-token": TOKEN})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {"enabled": False, "provider": "none", "status": "disabled"})

        class GatewayStub:
            def health(self):
                return {
                    "enabled": True,
                    "provider": "bansos",
                    "status": "ok",
                    "fallbackConfigured": False,
                    "fallbackProvider": None,
                    "promptVersion": "gateway-v1",
                }

        enabled = TestClient(create_app(CONFIG, TOKEN, gateway=GatewayStub()))
        res = enabled.get("/internal/llm/health", headers={"x-internal-token": TOKEN})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")
        self.assertNotIn(TOKEN, res.text)
        self.assertNotIn(KEY, res.text)


if __name__ == "__main__":
    unittest.main()
