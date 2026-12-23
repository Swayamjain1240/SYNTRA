# ADR 0001 — Repository Layout, Roadmap Labels and Environment File Policy

| Field | Value |
|---|---|
| Date | 2026-12-23 |
| Status | Accepted for Phase 1 / CORE-01 |
| Deciders | Project owner |

## Context

Three conflicts existed between the planning inputs:

1. Two directory layouts: the approved `FOLDER_STRUCTURE.txt` layout (`apps/`, `services/`, `packages/`, `infrastructure/`, `tests/`, `.github/`) and the PDF 04 §13 layout (`frontend/`, `backend/`, `ai-runtime/`, `infra/`, `docs/`).
2. Three roadmap numberings: the delivery prompt phases, README stages P0–P12, and PDF 02 stages P0–P10.
3. Local folder `Docs/` (PDFs) versus GitHub folder `docs/` (case collision on Windows).
4. Commit target stated as 60 commits (2 per subpart × 30 subparts) and "at least 50" in one section.

## Decision

1. **Layout:** `FOLDER_STRUCTURE.txt` is the accepted layout. PDF 04 §13 is a logical view, not the folder tree.
2. **Roadmap labels:** README stages **P0–P12** are the canonical roadmap labels for documentation. The 30 division subparts (CORE-01…CORE-10, GEN-01…GEN-10, AEG-01…AEG-10) are the work packages. Phase 1 / CORE-01 maps to roadmap P1.
3. **Docs folder:** one lowercase `docs/` folder. The four approved PDFs live in `docs/source/`. `Docs/` was removed.
4. **Commit target:** 2 meaningful commits per subpart × 30 subparts = **60 commits**, pushed to `main`. Each subpart ends with a DUCK review.
5. **Environment file:** root `.env` only. Node processes use `@syntra/shared-config`; the Python runtime uses `services/ai-runtime/app/env.py`. Both use the same rules: root is the folder that holds `.env.example`; process environment wins; `.env` is never committed.

## Consequences

- Later subparts must not create `frontend/`, `backend/`, `infra/` or `ai-runtime/` root folders.
- Every new variable is added to `.env.example` first with a safe placeholder, then to local `.env` only.
- The `.env.example` line `[TEMPLATE]` is not valid dotenv syntax and was removed.
