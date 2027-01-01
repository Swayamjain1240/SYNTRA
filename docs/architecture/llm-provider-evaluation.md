# SYNTRA — LLM Provider Evaluation and Enablement (P2-01)

| Field | Value |
|---|---|
| Status | Implemented baseline — Phase 2 / P2-01 |
| Source | `REMAINING_WORK_PLAN.md` P2-01; `SYNTRA_01` FR-16, NFR-07, §9; `SYNTRA_04` §4; ADR 0039 |
| Supersedes | CORE-08 provider notes in `llm-gateway.md` where fallback, tags, cost budget or health differ |

## Honest result

- No live provider key is present in this workspace and no live provider call was run for P2-01.
- Provider contract, fallback, health, version tags and budget checks are verified with fake HTTP transports and unit tests only.
- `LLM_ENABLED=false` remains the default in `.env.example` and local configuration.
- The experimental `bansos` provider is not validated for production use and is blocked for AEGIS division tasks.
- A live smoke run is a manual operator step below, with synthetic data only. Do not send AEGIS evidence, secrets, private code or customer data to an experimental provider.

## Evaluation criteria

| Criterion | Requirement | Current evidence |
|---|---|---|
| Contract compatibility | OpenAI-compatible `POST /chat/completions` and `GET /models` | Fake transport tests in `test_llm_provider.py`, `test_llm_p2_01.py` |
| Terms and data handling | Operator reviews provider terms and retention before enabling | Not reviewed in this phase; no live run |
| Budget and local-first default | Disabled by default; zero-budget defaults; hard per-workflow cost budget available | `.env.example`, unit tests, `verify:llm` |
| Security boundary | Server-side key only; no key, prompt or response bodies in logs, audit, usage or UI | Static checks, unit/integration tests |
| Division isolation | Experimental provider cannot receive AEGIS tasks | Gateway `aegis_provider_blocked` test |
| Fallback safety | Fallback disabled by default; opt-in, different provider, allowlisted by agent policy, retryable errors only | Gateway fallback tests |
| Health visibility | Token-protected runtime health endpoint with safe status only | `/internal/llm/health` tests |
| Cost attribution | Usage rows carry workflow, prompt/model version tags and fallback fields | Migration `0018`, usage tests, usage API |

## Provider options

| Provider | Use | Default |
|---|---|---|
| `none` | Gateway disabled; deterministic baseline only | Yes |
| `bansos` | Experimental OpenAI-compatible endpoint for synthetic evaluation | No; blocked for AEGIS |
| `openai_compatible` | Any operator-approved OpenAI-compatible endpoint, including local or self-hosted | No |

## Enablement rules

1. Set `LLM_ENABLED=true` explicitly. `LLM_PROVIDER`, `LLM_BASE_URL`, a valid model and `LLM_API_KEY` are required at runtime startup.
2. Set `LLM_PROMPT_VERSION` (default `gateway-v1`) so usage rows identify the prompt contract.
3. Leave `LLM_FALLBACK_PROVIDER=none` unless a second approved provider exists. If set, it must differ from `LLM_PROVIDER`, has its own base URL/model/key, and is used only when the agent's `allowedProviders` includes it. Only `provider_rate_limited`, `provider_timeout` and `provider_unavailable` trigger fallback.
4. Set `LLM_WORKFLOW_COST_BUDGET_USD` above `0` to enforce a cumulative per-workflow estimated cost budget. The worker denies further runs with `workflow_cost_budget_exceeded`; owners/admins get warning (80%) and exceeded alerts.
5. Keep prompt and model prices configured if cost values must be meaningful. Missing provider tokens are estimated and marked `tokensEstimated`.
6. Use only synthetic tasks for the live smoke. Never use AEGIS evidence, real credentials, private source code or personal data.

## Provider health check

`GET /internal/llm/health` on the runtime requires `x-internal-token`. It returns `disabled` when the gateway is off; otherwise it probes `GET {LLM_BASE_URL}/models` and returns `ok` or `unavailable` with a safe error code. It never returns keys, prompts or response bodies. A health probe needs a configured key and network access.

## Manual synthetic live smoke (only with an approved key)

1. In a local `.env` that is not committed, set `LLM_ENABLED=true`, provider/base URL, a synthetic-evaluation model, `LLM_API_KEY`, and low token/request limits. Keep fallback `none` unless separately approved.
2. Start the runtime and check `curl -H "x-internal-token: $AI_RUNTIME_INTERNAL_TOKEN" http://127.0.0.1:8000/internal/llm/health`.
3. Execute one synthetic planning task through an agent whose `modelPolicy.allowedProviders` contains only the approved provider, with `LLM_WORKSPACE_DAILY_REQUEST_LIMIT=1` and `LLM_WORKFLOW_COST_BUDGET_USD` small.
4. Confirm one `llm_usage` row with workflow id, `prompt_version`, `model_version`, `fallback_used=false`, safe error metadata and no prompt/key text.
5. Set `LLM_ENABLED=false` again. This smoke procedure was **not executed** in P2-01 because no approved key is available.

## Known gaps

- Live provider quality, latency, rate limits and terms are not evaluated here.
- The health endpoint checks `/models` only; it does not send a completion request.
- Redaction is best-effort and prompts are not encrypted at rest before the provider call.
- Cost is an estimate from configured per-1k prices; provider billing reconciliation is out of scope.
