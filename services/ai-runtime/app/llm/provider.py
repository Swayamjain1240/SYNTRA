"""OpenAI-compatible provider adapter for the LLM Gateway (CORE-08).

The adapter owns provider-specific URLs, headers and response fields. It maps
failures to stable codes. It never puts the API key or raw response text in
an error message.
"""

from __future__ import annotations

from dataclasses import dataclass

import httpx


class ProviderError(Exception):
    def __init__(self, code: str, retryable: bool = False):
        super().__init__(code)
        self.code = code
        self.retryable = retryable


@dataclass(frozen=True)
class ProviderResponse:
    text: str
    model: str
    prompt_tokens: int | None
    completion_tokens: int | None
    finish_reason: str | None = None
    request_id: str | None = None


def _token_value(value: object) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        return None
    return value


def _text(value: object, limit: int) -> str | None:
    if isinstance(value, str) and 0 < len(value) <= limit:
        return value
    return None


class OpenAICompatibleProvider:
    """Experimental adapter for OpenAI-compatible endpoints such as BANSOS.GRATIS."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        timeout_seconds: float,
        transport: httpx.BaseTransport | None = None,
    ):
        if not base_url or not api_key:
            raise ValueError("Provider needs a base URL and an API key")
        self._base = base_url.rstrip("/")
        self._url = self._base + "/chat/completions"
        self._models_url = self._base + "/models"
        self._api_key = api_key
        self._client = httpx.Client(timeout=timeout_seconds, transport=transport)

    def complete(
        self, *, model: str, messages: list[dict], max_tokens: int
    ) -> ProviderResponse:
        try:
            response = self._client.post(
                self._url,
                headers={
                    "authorization": f"Bearer {self._api_key}",
                    "content-type": "application/json",
                },
                json={"model": model, "messages": messages, "max_tokens": max_tokens},
            )
        except httpx.TimeoutException as exc:
            raise ProviderError("provider_timeout", True) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("provider_unavailable", True) from exc

        status = response.status_code
        if status in (401, 403):
            raise ProviderError("provider_unauthorized", False)
        if status == 429:
            raise ProviderError("provider_rate_limited", True)
        if status == 400:
            raise ProviderError("provider_bad_request", False)
        if status >= 500:
            raise ProviderError("provider_unavailable", True)
        if status < 200 or status >= 300:
            raise ProviderError("provider_error", False)

        try:
            data = response.json()
        except ValueError as exc:
            raise ProviderError("provider_invalid_response", False) from exc
        if not isinstance(data, dict):
            raise ProviderError("provider_invalid_response", False)
        choices = data.get("choices")
        if not isinstance(choices, list) or len(choices) == 0 or not isinstance(choices[0], dict):
            raise ProviderError("provider_invalid_response", False)
        choice = choices[0]
        message = choice.get("message")
        content = message.get("content") if isinstance(message, dict) else None
        if not isinstance(content, str) or content.strip() == "":
            raise ProviderError("provider_invalid_response", False)

        usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
        model_name = data.get("model") if isinstance(data.get("model"), str) and data.get("model") else model
        finish_reason = choice.get("finish_reason") if isinstance(choice.get("finish_reason"), str) else None
        request_id = _text(response.headers.get("x-request-id"), 120) or _text(data.get("id"), 120)
        return ProviderResponse(
            text=content,
            model=model_name[:160],
            prompt_tokens=_token_value(usage.get("prompt_tokens")),
            completion_tokens=_token_value(usage.get("completion_tokens")),
            finish_reason=finish_reason[:40] if finish_reason else None,
            request_id=request_id,
        )

    def health(self) -> dict:
        """Check the provider models endpoint without returning secrets or bodies."""
        try:
            response = self._client.get(
                self._models_url,
                headers={"authorization": f"Bearer {self._api_key}"},
            )
        except httpx.TimeoutException as exc:
            raise ProviderError("provider_timeout", True) from exc
        except httpx.HTTPError as exc:
            raise ProviderError("provider_unavailable", True) from exc

        status = response.status_code
        if status in (401, 403):
            raise ProviderError("provider_unauthorized", False)
        if status == 429:
            raise ProviderError("provider_rate_limited", True)
        if status >= 500:
            raise ProviderError("provider_unavailable", True)
        if status < 200 or status >= 300:
            raise ProviderError("provider_error", False)
        try:
            data = response.json()
        except ValueError as exc:
            raise ProviderError("provider_invalid_response", False) from exc
        if not isinstance(data, dict):
            raise ProviderError("provider_invalid_response", False)
        models = data.get("data")
        count = len(models) if isinstance(models, list) else None
        return {"ok": True, "status": "ok", "modelCount": count}

    def close(self) -> None:
        self._client.close()
