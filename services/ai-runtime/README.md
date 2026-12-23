# SYNTRA AI Runtime

Python + FastAPI agent and AI runtime.

## Phase 1 / CORE-01 state

- `app/env.py` — standard-library loader for the root `.env` (same rules as `@syntra/shared-config`).
- `tests/test_env.py` — unit tests for the loader.
- FastAPI app and dependencies arrive with the agent runtime subparts (CORE-07).

## Test

```bash
python -m unittest discover -s services/ai-runtime/tests -v
```
