# ADR 0039 — LLM Provider Evaluation and Enablement (P2-01)

| Field | Value |
|---|---|
| Status | Accepted |
| Date | 2027-01-01 |
| Phase | Phase 2 / P2-01 |
| Related | ADR 0008, `docs/architecture/llm-provider-evaluation.md`, `REMAINING_WORK_PLAN.md` |

## Context

CORE-08 added a gateway, one OpenAI-compatible adapter, retries and an append-only usage ledger. P2-01 asks for provider evaluation and enablement with fallback policy, prompt/model version tags, per-workflow cost budget, quota alerts and a provider health check. No live provider key is available in this workspace.

## Decision

1. Keep `LLM_ENABLED=false` and `LLM_FALLBACK_PROVIDER=none` as defaults. Enabling either is an explicit operator opt-in.
2. Add an optional `openai_compatible` or `bansos` fallback adapter. Fallback requires a separate base URL/model/key, an allowlist entry in agent `modelPolicy.allowedProviders`, and only follows retryable primary errors (`provider_rate_limited`, `provider_timeout`, `provider_unavailable`).
3. Block experimental `bansos` for `division=aegis` in the gateway with non-retryable `aegis_provider_blocked`.
4. Tag every usage row with `prompt_version` (`LLM_PROMPT_VERSION`, default `gateway-v1`), `model_version` (served model or selected model), `fallback_used` and `fallback_provider` through forward migration `0018`.
5. Add `LLM_WORKFLOW_COST_BUDGET_USD` (default `0`, unlimited) for cumulative per-workflow estimated cost. The worker denies with `workflow_cost_budget_exceeded`; owners/admins get deduplicated warning/exceeded notifications.
6. Add token-protected runtime `GET /internal/llm/health` that probes `/models` and returns safe status only.
7. Document provider evaluation and a synthetic-only live smoke procedure. Do not claim a live provider run without a key.

## Consequences

- Default local behavior stays deterministic and zero-budget.
- Usage rows remain append-only and safe; migration `0018` is additive with defaults for old rows.
- Fallback can increase cost if enabled; agents must allowlist the fallback provider and budgets still cap workflow spend.
- Live provider quality, terms and billing are not validated yet.
