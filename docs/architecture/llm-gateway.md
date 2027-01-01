# SYNTRA — LLM Gateway and Provider Abstraction (CORE-08)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / P2-01 (see `llm-provider-evaluation.md`) |
| Source of truth | `SYNTRA_01` FR-16, NFR-07; `SYNTRA_02` §9; `SYNTRA_03` §9; `SYNTRA_04` §4; ADR 0008 |
| Code | `services/ai-runtime/app/llm/`, `services/ai-runtime/app/main.py`, `services/ai-runtime/app/server.py` |

## Request flow

```text
API POST .../runs  ──►  worker loads run + agent_versions.model_policy
worker             ──►  POST /internal/agent-runs/execute  { task, modelPolicy }
runtime main.py    ──►  validate task, call run_llm_task(task, gateway, policy)
gateway            ──►  policy check → model select → redact → size/token ceilings
provider adapter   ──►  POST {LLM_BASE_URL}/chat/completions  (server-side key)
gateway            ──►  normalize usage, retries on transient errors, semaphore
runtime            ──►  validate agent-result, return result with metadata.llm
worker             ──►  validate result, save usage ledger row, finish run
```

The worker sends `{ "task": {...}, "modelPolicy": {...} | null }`. The runtime still accepts a bare task object for CORE-07 tests; unknown envelope keys return `400 invalid_agent_task`. With the gateway absent or disabled, the base executor behaves exactly as in CORE-07 (`modelCalled: false`, no `metadata.llm`).

## Module map

| File | Duty |
|---|---|
| `app/llm/config.py` | `LlmConfig` frozen dataclass, `read_llm_config(env)`, `require_llm_key(env)`, task-class model map |
| `app/llm/redact.py` | `redact_text()` masks bearer tokens, JWTs, `sk-`/`AKIA` keys, URL passwords and `key=value` secret patterns |
| `app/llm/provider.py` | `OpenAICompatibleProvider`, `ProviderResponse`, `ProviderError`; httpx client, timeout, error normalization |
| `app/llm/gateway.py` | `LlmGateway.generate()`, policy check, model choice, ceilings, retry/backoff, semaphore, usage dict, `LlmError` |
| `app/llm/executor.py` | `build_prompt()`, `run_llm_task()` builds a valid `agent-result` and converts `LlmError` to a valid `FAILED` result |

## Configuration (root `.env`, never committed)

| Key | Default | Rule |
|---|---|---|
| `LLM_ENABLED` | `false` | `true` enables the gateway; anything else disables it |
| `LLM_PROVIDER` | `none` | `none`, `bansos`, `openai_compatible`; `none` refused when enabled |
| `LLM_BASE_URL` | `https://bansos.gratis/v1` | `http(s)` URL; `https://bansos.gratis/v1` is the experimental provider endpoint |
| `LLM_API_KEY` | empty | Required at startup when enabled; read with `get_secret`; never logged or returned |
| `LLM_MODEL` | empty | Default model; required if no task-class model matches |
| `LLM_TASK_CLASS_MODELS` | empty | Comma list `task_class=model`, task class `^[a-z0-9][a-z0-9._-]{0,79}$`, max 32 entries |
| `LLM_TIMEOUT_MS` | `60000` | 1000..300000 |
| `LLM_MAX_RETRIES` | `2` | 0..5 total retries after the first attempt |
| `LLM_MAX_CONCURRENT_REQUESTS` | `2` | 1..32 semaphore slots per runtime process |
| `LLM_MAX_PROMPT_TOKENS` | `8000` | 16..200000 hard prompt ceiling (estimated at 4 chars per token) |
| `LLM_MAX_COMPLETION_TOKENS` | `2000` | 1..32000 hard completion ceiling |
| `LLM_RETRY_BASE_MS` | `500` | 50..10000; delay doubles per retry |
| `LLM_COST_INPUT_PER_1K_USD` | `0` | >= 0; zero means cost estimate is 0 |
| `LLM_COST_OUTPUT_PER_1K_USD` | `0` | >= 0 |
| `LLM_WORKSPACE_DAILY_REQUEST_LIMIT` | `500` | >= 0; 0 means unlimited; used by worker and usage API |
| `LLM_WORKFLOW_DAILY_REQUEST_LIMIT` | `100` | >= 0; 0 means unlimited |
| `LLM_PROMPT_VERSION` | `gateway-v1` | Safe tag `^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$`; stored on usage rows |
| `LLM_FALLBACK_PROVIDER` | `none` | `none`, `bansos`, `openai_compatible`; must differ from `LLM_PROVIDER` |
| `LLM_FALLBACK_BASE_URL` | empty | Required when fallback is set; http(s) URL |
| `LLM_FALLBACK_MODEL` | empty | Required when fallback is set |
| `LLM_FALLBACK_API_KEY` | empty | Required at startup when fallback is set; never logged or returned |
| `LLM_WORKFLOW_COST_BUDGET_USD` | `0` | >= 0; 0 means unlimited; cumulative estimated cost per workflow |

Invalid values fail closed at startup with the key name only. Config is parsed only when `LLM_ENABLED=true`; disabled config ignores unrelated values.

## Provider contract

- Request: `POST {baseUrl}/chat/completions` with `Authorization: Bearer <key>`, JSON `{ model, messages, max_tokens }`. The key is held by the provider object, not in config logs or responses.
- Success requires HTTP 200, JSON object, non-empty `choices[0].message.content` string. Missing usage tokens are `None` and become gateway estimates.
- Normalized error codes (message is the code only, never response bodies or keys):

| Condition | Code | Retry |
|---|---|---|
| HTTP 401/403 | `provider_unauthorized` | no |
| HTTP 429 | `provider_rate_limited` | yes |
| HTTP 400 | `provider_bad_request` | no |
| Other 4xx | `provider_error` | no |
| HTTP 5xx / network error | `provider_unavailable` | yes |
| Request timeout | `provider_timeout` | yes |
| Bad JSON, missing choices or content | `provider_invalid_response` | no |

## Gateway rules and errors

- `provider_not_allowed`: `modelPolicy.allowedProviders` is empty or does not include the configured provider. No provider call; usage status `denied`.
- `model_not_configured`: task class has no model and `LLM_MODEL` is empty. No provider call.
- `prompt_too_large`: prompt estimate over `LLM_MAX_PROMPT_TOKENS`. No provider call.
- `token_limit_exceeded`: provider returned more completion tokens than the requested ceiling. Status `failed`.
- `aegis_provider_blocked`: `division=aegis` task tried to use experimental `bansos`; non-retryable denied status, no provider call.
- Fallback: when configured and allowed by `allowedProviders`, the gateway tries the fallback adapter only after retryable primary errors in `provider_rate_limited`, `provider_timeout`, `provider_unavailable`. Primary non-retryable errors do not fall back.
- `GET /internal/llm/health` requires `x-internal-token` and probes `/models`; it returns `disabled`, `ok` or `unavailable` with a safe error code.
- `provider_error`: unexpected gateway failure.
- Retries happen only for retryable `ProviderError`; delays are `retry_base_ms * 2^(attempt-1)`, total attempts = `max_retries + 1`.
- Prompt is redacted before the size check and before it leaves the runtime. Redaction is best-effort.
- Usage dict keys: `provider`, `model`, `taskClass`, `status` (`ok`/`failed`/`denied`), `promptTokens`, `completionTokens`, `totalTokens`, `tokensEstimated`, `latencyMs`, `estimatedCostUsd`, `costEstimated`, `attempts`, `requestId`, `errorCode`, `redacted` (a boolean), `promptVersion`, `modelVersion`, `fallbackUsed`, `fallbackProvider` (prompt text is never in the usage dict).
- A valid FAILED result is returned when the gateway fails, with safe `error.code` and `error.message` and `metadata.llm` kept for the usage ledger. `provider_not_allowed` is not retried by the worker job; the run ends FAILED.

## Prompt and output limits

`build_prompt` combines objective, inputs, constraints and a fixed instruction. The LLM output becomes `summary` (max 4000 chars) and a `response` text output (max 2000 chars), no artifacts. The result passes the same `agent-result` validation as CORE-07.

## Security rules (SRS §9 and PDF 04 §4)

- All provider calls go through the gateway; `npm run verify:llm` checks that no other module references a provider endpoint.
- API keys stay server-side in the runtime process. They are never written to logs, responses, audit rows or the usage ledger.
- Do not send sensitive data, secrets or personal data to the experimental BANSOS.GRATIS provider. Treat it as untrusted and experimental; redaction is a safety net, not permission to send protected data.
- No live provider call is part of tests or CI. `LLM_ENABLED=false` is the default in `.env.example` and in the local `.env`.
- Prompt/schema versioning: prompts are code in `executor.py`; result schema is contract version `1.0`. Version tags for prompts are a follow-up.

## Checks

```bash
python -m unittest discover -s services/ai-runtime/tests -v
npm run verify:llm
```

Tests cover config validation, provider request/response mapping and error classes with `httpx.MockTransport`, gateway policy/redaction/ceilings/retries/cost/concurrency, executor result mapping and app envelope handling.
