import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import ConfigError, get_secret, read_config  # noqa: E402


def base_env():
    return {
        "APP_NAME": "SYNTRA",
        "APP_ENV": "local",
        "AI_RUNTIME_PORT": "8000",
        "EXECUTION_TIMEOUT_SECONDS": "120",
        "EXECUTION_MEMORY_LIMIT_MB": "512",
        "EXECUTION_CPU_LIMIT": "1.0",
        "EXECUTION_NETWORK_ENABLED": "false",
    }


class ConfigTests(unittest.TestCase):
    def test_reads_typed_frozen_config(self):
        cfg = read_config(base_env())
        self.assertEqual(cfg.app_name, "SYNTRA")
        self.assertEqual(cfg.port, 8000)
        self.assertEqual(cfg.execution_timeout_seconds, 120)
        self.assertEqual(cfg.execution_cpu_limit, 1.0)
        self.assertFalse(cfg.execution_network_enabled)
        with self.assertRaises(Exception):
            cfg.port = 9000  # type: ignore[misc]

    def test_missing_keys_name_only_keys(self):
        env = base_env()
        env["AI_RUNTIME_PORT"] = "secret-port-value"
        env["APP_ENV"] = ""
        with self.assertRaises(ConfigError) as ctx:
            read_config(env)
        text = str(ctx.exception)
        self.assertIn("APP_ENV", text)
        self.assertNotIn("secret-port-value", text)

    def test_rejects_bad_bool_port_and_float(self):
        for key, value in [
            ("EXECUTION_NETWORK_ENABLED", "maybe"),
            ("AI_RUNTIME_PORT", "70000"),
            ("AI_RUNTIME_PORT", "abc"),
            ("EXECUTION_TIMEOUT_SECONDS", "0"),
            ("EXECUTION_CPU_LIMIT", "-1"),
        ]:
            env = base_env()
            env[key] = value
            with self.assertRaises(ConfigError, msg=key):
                read_config(env)

    def test_secret_required_and_not_echoed(self):
        self.assertEqual(get_secret({"AI_RUNTIME_INTERNAL_TOKEN": "abc"}, "AI_RUNTIME_INTERNAL_TOKEN"), "abc")
        with self.assertRaises(ConfigError) as ctx:
            get_secret({}, "AI_RUNTIME_INTERNAL_TOKEN")
        self.assertIn("AI_RUNTIME_INTERNAL_TOKEN", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
