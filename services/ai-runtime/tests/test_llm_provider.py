import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx  # noqa: E402

from app.llm.provider import OpenAICompatibleProvider, ProviderError  # noqa: E402

KEY = "test-provider-key-0123456789"
URL = "https://example.invalid/v1"


def make_provider(handler):
    return OpenAICompatibleProvider(
        URL, KEY, 2.0, transport=httpx.MockTransport(handler)
    )


class ProviderTests(unittest.TestCase):
    def test_success_normalizes_response_and_usage(self):
        seen = {}

        def handler(request):
            seen["url"] = str(request.url)
            seen["auth"] = request.headers.get("authorization")
            seen["body"] = json.loads(request.content)
            return httpx.Response(
                200,
                headers={"x-request-id": "req-123"},
                json={
                    "model": "served-model",
                    "choices": [{"message": {"content": "Hello"}, "finish_reason": "stop"}],
                    "usage": {"prompt_tokens": 7, "completion_tokens": 3},
                },
            )

        provider = make_provider(handler)
        res = provider.complete(
            model="asked-model",
            messages=[{"role": "user", "content": "hi"}],
            max_tokens=50,
        )
        self.assertEqual(seen["url"], "https://example.invalid/v1/chat/completions")
        self.assertEqual(seen["auth"], f"Bearer {KEY}")
        self.assertEqual(seen["body"], {
            "model": "asked-model",
            "messages": [{"role": "user", "content": "hi"}],
            "max_tokens": 50,
        })
        self.assertEqual(res.text, "Hello")
        self.assertEqual(res.model, "served-model")
        self.assertEqual(res.prompt_tokens, 7)
        self.assertEqual(res.completion_tokens, 3)
        self.assertEqual(res.finish_reason, "stop")
        self.assertEqual(res.request_id, "req-123")
        provider.close()

    def test_missing_usage_is_returned_as_none(self):
        provider = make_provider(
            lambda request: httpx.Response(
                200, json={"choices": [{"message": {"content": "Hi"}}]}
            )
        )
        res = provider.complete(model="m", messages=[], max_tokens=5)
        self.assertIsNone(res.prompt_tokens)
        self.assertIsNone(res.completion_tokens)
        self.assertEqual(res.model, "m")
        provider.close()

    def test_status_codes_map_to_safe_errors(self):
        cases = [
            (401, "provider_unauthorized", False),
            (403, "provider_unauthorized", False),
            (429, "provider_rate_limited", True),
            (400, "provider_bad_request", False),
            (404, "provider_error", False),
            (500, "provider_unavailable", True),
            (503, "provider_unavailable", True),
        ]
        for status, code, retryable in cases:
            provider = make_provider(
                lambda request, status=status: httpx.Response(
                    status, json={"error": f"raw body {KEY}"}
                )
            )
            with self.assertRaises(ProviderError, msg=str(status)) as ctx:
                provider.complete(model="m", messages=[], max_tokens=5)
            self.assertEqual(ctx.exception.code, code)
            self.assertEqual(ctx.exception.retryable, retryable)
            self.assertNotIn(KEY, str(ctx.exception))
            self.assertNotIn("raw body", str(ctx.exception))
            provider.close()

    def test_timeout_and_network_errors_are_retryable(self):
        def timeout(request):
            raise httpx.ReadTimeout("timed out", request=request)

        def network(request):
            raise httpx.ConnectError("connect failed", request=request)

        for handler, code in ((timeout, "provider_timeout"), (network, "provider_unavailable")):
            provider = make_provider(handler)
            with self.assertRaises(ProviderError) as ctx:
                provider.complete(model="m", messages=[], max_tokens=5)
            self.assertEqual(ctx.exception.code, code)
            self.assertTrue(ctx.exception.retryable)
            provider.close()

    def test_invalid_response_shapes_are_rejected(self):
        bodies = [
            httpx.Response(200, text="not json"),
            httpx.Response(200, json=[]),
            httpx.Response(200, json={"choices": []}),
            httpx.Response(200, json={"choices": [{"message": {"content": "  "}}]}),
        ]
        for response in bodies:
            provider = make_provider(lambda request, response=response: response)
            with self.assertRaises(ProviderError) as ctx:
                provider.complete(model="m", messages=[], max_tokens=5)
            self.assertEqual(ctx.exception.code, "provider_invalid_response")
            self.assertFalse(ctx.exception.retryable)
            provider.close()

    def test_provider_needs_url_and_key(self):
        with self.assertRaises(ValueError):
            OpenAICompatibleProvider("", KEY, 1.0)
        with self.assertRaises(ValueError):
            OpenAICompatibleProvider(URL, "", 1.0)


if __name__ == "__main__":
    unittest.main()
