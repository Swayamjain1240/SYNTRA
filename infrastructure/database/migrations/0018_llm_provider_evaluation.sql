-- P2-01 LLM provider evaluation and enablement.
-- Adds prompt/model version tags and fallback attribution to the append-only usage ledger.
-- Existing rows stay readable with NULL tags and fallback_used=false.

ALTER TABLE llm_usage
  ADD COLUMN prompt_version text CHECK (prompt_version IS NULL OR char_length(prompt_version) BETWEEN 1 AND 80),
  ADD COLUMN model_version text CHECK (model_version IS NULL OR char_length(model_version) BETWEEN 1 AND 160),
  ADD COLUMN fallback_used boolean NOT NULL DEFAULT false,
  ADD COLUMN fallback_provider text CHECK (fallback_provider IS NULL OR char_length(fallback_provider) BETWEEN 1 AND 80);
