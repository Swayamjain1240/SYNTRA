# ADR 0008 — LLM Gateway and Usage Management (CORE-08)

| Field | Value |
|---|---|
| Status | Accepted — extended by ADR 0039 (P2-01: fallback, version tags, cost budget, health) |
| Date | 2026-12-24 |
| Source | `SYNTRA_01` FR-16, NFR-07; `SYNTRA_02` §9; `SYNTRA_03` §9; `SYNTRA_04` §4; ADR 0007 |

## Context

CORE-07 delivered the agent runtime, run records and background worker with a base executor that makes no model call. FR-16 requires usage records (provider, model, tokens/quota, latency, estimated cost, workflow attribution) and NFR-07 requires cost control. PDF 04 §4 makes the LLM Gateway the only place that talks to providers and requires provider/model selection, auth, budgets, rate limits, timeouts, concurrency, error normalization, prompt/version discipline and usage telemetry. The project is local-first with no paid API budget, so the default must stay disabled and the experimental provider must stay optional.

## Decision

1. **Gateway lives in the Python AI runtime** under `services/ai-runtime/app/llm/`. No other module calls a provider endpoint. The worker never talks to a provider; it calls the internal runtime endpoint as in CORE-07.
2. **Provider abstraction:** `OpenAICompatibleProvider` calls `{baseUrl}/chat/completions` with a server-side key over httpx. `LLM_PROVIDER` allows only `none`, `bansos` and `openai_compatible`. No second provider is configured; the interface allows one later.
3. **Disabled by default:** `LLM_ENABLED=false` keeps the CORE-07 base executor. Enabling needs `LLM_ENABLED=true`, an allowed provider, `LLM_BASE_URL`, `LLM_MODEL` or task-class models, and `LLM_API_KEY`. Missing or invalid values fail closed with key names only, never values. Startup reads the key with `get_secret` and stores it only in the provider client.
4. **Per-agent policy enforced by the gateway:** the worker sends `{ task, modelPolicy }` from the run's agent version to the runtime. The gateway denies any provider not in `modelPolicy.allowedProviders` with `provider_not_allowed` before a provider call. Empty or missing allowlist denies. Task class selects the model from `LLM_TASK_CLASS_MODELS`, else `LLM_MODEL`.
5. **Hard SYNTRA-side ceilings:** prompt size is checked before the call (`LLM_MAX_PROMPT_TOKENS`), completion tokens are clamped with the smaller of `modelPolicy.maxTokens` and `LLM_MAX_COMPLETION_TOKENS`, and a provider response over the completion ceiling becomes `token_limit_exceeded`.
6. **Bounded retry:** only transient failures retry (`provider_rate_limited`, `provider_unavailable`, `provider_timeout`), up to `LLM_MAX_RETRIES` with exponential backoff from `LLM_RETRY_BASE_MS`. Auth, bad-request, invalid-response and policy errors do not retry. A concurrency semaphore limits parallel calls to `LLM_MAX_CONCURRENT_REQUESTS`, and each call has `LLM_TIMEOUT_MS`.
7. **Redaction is best-effort:** tokens, bearer strings, `key=value` secrets and URL passwords are masked before a prompt leaves the runtime. It is a guard, not a guarantee; do not send sensitive data to the experimental provider.
8. **Usage ledger in PostgreSQL:** migration `0006_llm_usage.sql` adds an append-only `llm_usage` table. The worker writes one row from `result.metadata.llm` after a valid result; failed gateway calls still produce a valid FAILED result and a usage row. No prompt or response content is stored. A write failure is logged without details and does not change the run state.
9. **Quota enforcement in the worker:** when `LLM_ENABLED=true`, the worker checks workspace and workflow daily request ceilings (`LLM_WORKSPACE_DAILY_REQUEST_LIMIT`, `LLM_WORKFLOW_DAILY_REQUEST_LIMIT`, UTC day, `ok` and `failed` rows) before calling the runtime. A denial is non-retryable and the run becomes `FAILED` with `workspace_quota_exceeded` or `workflow_quota_exceeded`. `0` means unlimited. When disabled, the worker still records usage but does not block runs.
10. **Usage API:** `GET /api/workspaces/:workspaceId/usage` returns summary, quota state (alert at 80%, `warning`), by-model, by-workflow and recent rows. New permission `usage.read` applies to all workspace roles, matching the read-only visibility of workspace data.
11. **No direct provider calls:** the only outbound model HTTP call is in `services/ai-runtime/app/llm/provider.py`; `verify:llm` checks this.

## Consequences

- A workspace can use the gateway only when an operator enables it in `.env`, sets a server-side key and gives agents an allowlist. Default local behavior is unchanged from CORE-07.
- Usage and cost are estimates when the provider omits tokens or when per-1k prices are zero. `tokensEstimated` and `costEstimated` mark this.
- Quota state is a request-count ceiling, not a monetary budget. Cost ceilings and provider-side rate limits are follow-ups.
- The ledger is append-only with no retention job yet. Purging old rows needs a reviewed migration or script.
- Fallback to a second provider is not configured. The gateway interface and error model leave room for it, but no automatic fallback happens in CORE-08.
- Tests fake the provider and runtime. No live provider call was made in CORE-08, and `LLM_ENABLED` remains `false` locally.
