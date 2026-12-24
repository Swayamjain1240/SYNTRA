-- SYNTRA CORE-08 — LLM Gateway usage ledger.
-- One row per gateway request. No prompt or response content is stored.
-- Usage rows are append-only; retention purge needs a reviewed migration or script.

CREATE TABLE llm_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  workflow_id uuid NOT NULL,
  task_id uuid NOT NULL,
  run_id uuid,
  agent_id uuid,
  correlation_id text NOT NULL CHECK (char_length(correlation_id) BETWEEN 1 AND 120),
  provider text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 80),
  model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 160),
  task_class text NOT NULL CHECK (char_length(task_class) BETWEEN 1 AND 80),
  status text NOT NULL CHECK (status IN ('ok', 'failed', 'denied')),
  prompt_tokens integer NOT NULL DEFAULT 0 CHECK (prompt_tokens >= 0),
  completion_tokens integer NOT NULL DEFAULT 0 CHECK (completion_tokens >= 0),
  total_tokens integer NOT NULL DEFAULT 0 CHECK (total_tokens >= 0),
  tokens_estimated boolean NOT NULL DEFAULT false,
  latency_ms integer NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
  estimated_cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  cost_estimated boolean NOT NULL DEFAULT true,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 10),
  request_id text CHECK (request_id IS NULL OR char_length(request_id) BETWEEN 1 AND 120),
  error_code text CHECK (error_code IS NULL OR char_length(error_code) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX llm_usage_workspace_created_idx
  ON llm_usage (workspace_id, created_at DESC, id DESC);
CREATE INDEX llm_usage_workspace_workflow_created_idx
  ON llm_usage (workspace_id, workflow_id, created_at DESC);
CREATE INDEX llm_usage_workspace_provider_model_idx
  ON llm_usage (workspace_id, provider, model);

CREATE FUNCTION prevent_llm_usage_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'llm_usage is append-only';
END;
$$;

CREATE TRIGGER llm_usage_no_update
  BEFORE UPDATE OR DELETE ON llm_usage
  FOR EACH ROW EXECUTE FUNCTION prevent_llm_usage_mutation();
