import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import ConfigError  # noqa: E402
from app.llm.config import LlmConfig, read_llm_config, require_llm_key  # noqa: E402


def enabled_env():
    return {
        "LLM_ENABLED": "true",
        "LLM_PROVIDER": "bansos",
        "LLM_BASE_URL": "https://bansos.gratis/v1",
        "LLM_MODEL": "test-model",
        "LLM_TASK_CLASS_MODELS": "planning=plan-model,analysis=analysis-model",
        "LLM_TIMEOUT_MS": "30000",
        "LLM_MAX_RETRIES": "1",
        "LLM_MAX_CONCURRENT_REQUESTS": "3",
        "LLM_MAX_PROMPT_TOKENS": "4000",
        "LLM_MAX_COMPLETION_TOKENS": "1000",
        "LLM_RETRY_BASE_MS": "100",
        "LLM_COST_INPUT_PER_1K_USD": "0.5",
        "LLM_COST_OUTPUT_PER_1K_USD": "1.5",
    }


class LlmConfigTests(unittest.TestCase):
    def test_disabled_by_default_and_ignores_other_values(self):
        cfg = read_llm_config({})
        self.assertFalse(cfg.enabled)
        self.assertEqual(cfg.provider, "none")
        cfg2 = read_llm_config({"LLM_ENABLED": "false", "LLM_BASE_URL": "not-a-url"})
        self.assertFalse(cfg2.enabled)

    def test_reads_enabled_typed_config_and_task_models(self):
        cfg = read_llm_config(enabled_env())
        self.assertTrue(cfg.enabled)
        self.assertEqual(cfg.provider, "bansos")
        self.assertEqual(cfg.base_url, "https://bansos.gratis/v1")
        self.assertEqual(cfg.timeout_ms, 30000)
        self.assertEqual(cfg.max_retries, 1)
        self.assertEqual(cfg.max_concurrent_requests, 3)
        self.assertEqual(cfg.max_prompt_tokens, 4000)
        self.assertEqual(cfg.max_completion_tokens, 1000)
        self.assertEqual(cfg.cost_input_per_1k_usd, 0.5)
        self.assertEqual(cfg.cost_output_per_1k_usd, 1.5)
        self.assertEqual(cfg.model_for("planning"), "plan-model")
        self.assertEqual(cfg.model_for("default"), "test-model")
        with self.assertRaises(Exception):
            cfg.max_retries = 9  # type: ignore[misc]

    def test_rejects_invalid_enabled_settings_without_echoing_values(self):
        cases = [
            ("LLM_PROVIDER", "unknown-provider"),
            ("LLM_BASE_URL", "ftp://secret-host"),
            ("LLM_MODEL", ""),
            ("LLM_TASK_CLASS_MODELS", "badpair"),
            ("LLM_TIMEOUT_MS", "10"),
            ("LLM_MAX_RETRIES", "9"),
            ("LLM_MAX_CONCURRENT_REQUESTS", "0"),
            ("LLM_MAX_PROMPT_TOKENS", "1"),
            ("LLM_MAX_COMPLETION_TOKENS", "0"),
            ("LLM_COST_INPUT_PER_1K_USD", "-1"),
            ("LLM_ENABLED", "maybe"),
        ]
        for key, value in cases:
            env = enabled_env()
            env[key] = value
            if key == "LLM_MODEL" and value == "":
                env["LLM_TASK_CLASS_MODELS"] = ""
            with self.assertRaises(ConfigError, msg=key) as ctx:
                read_llm_config(env)
            self.assertIn(key, str(ctx.exception))
            self.assertNotIn("secret-host", str(ctx.exception))

    def test_disabled_requires_no_model(self):
        env = enabled_env()
        env["LLM_ENABLED"] = "false"
        env["LLM_MODEL"] = ""
        env["LLM_TASK_CLASS_MODELS"] = ""
        self.assertFalse(read_llm_config(env).enabled)

    def test_require_llm_key_fails_closed_with_key_name(self):
        self.assertEqual(require_llm_key({"LLM_API_KEY": " value "}), "value")
        with self.assertRaises(ConfigError) as ctx:
            require_llm_key({})
        self.assertIn("LLM_API_KEY", str(ctx.exception))

    def test_default_config_values(self):
        cfg = LlmConfig()
        self.assertEqual(cfg.max_retries, 2)
        self.assertEqual(cfg.max_concurrent_requests, 2)
        self.assertEqual(cfg.model_for("planning"), "")

    def test_package_exports_match_server_imports(self):
        from app.llm import LlmGateway, read_llm_config as package_read, require_llm_key as package_key
        import app.server  # noqa: F401
        self.assertIs(LlmGateway, __import__("app.llm.gateway", fromlist=["LlmGateway"]).LlmGateway)
        self.assertIs(package_read, read_llm_config)
        self.assertIs(package_key, require_llm_key)


if __name__ == "__main__":
    unittest.main()
