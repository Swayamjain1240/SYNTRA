# SYNTRA Web

Command Center and division frontend: React + Vite + Tailwind CSS.

Status: Phase 4 / P10 frontend integration and observability baseline.

## Run locally

Start the Python AI runtime, API and worker first, then start the web dev server:

```bash
# Terminal A (from services/ai-runtime)
python -m app.server    # http://127.0.0.1:8000

# Terminal B
npm run api:start
npm run worker:start
npm run web:dev        # http://127.0.0.1:5173
```

The dev server proxies `/api` to `API_PUBLIC_URL` (default `http://127.0.0.1:4000`). This keeps the refresh cookie same-origin locally.

## Checks

```bash
npm run test -w @syntra/web
npm run web:build
npm run verify:web
```

## Browser smoke test

Start the web dev server, API, worker and Python AI runtime first, then run:

```bash
npm run smoke:web
```

The script uses headless Chromium through Playwright. It registers a fresh test account, creates a test workspace and checks login, Command Center, GENESIS, the AEGIS plan gate, monitoring, inbox and usage. It needs the Playwright dev dependency and a local Chromium browser (`npx playwright install chromium` if the browser is missing). It writes synthetic test rows to the local database only. It never uses real evidence, secrets or provider keys.

## Security rules

- The AEGIS page can review and approve or reject a pending workflow plan gate with the existing workflow routes.
- The browser bundle receives public config only. No secret from `.env` may reach this app.
- The access token stays in memory. The refresh token stays in the server-set HttpOnly cookie.
- No raw HTML, dynamic code evaluation, browser storage token persistence or direct provider call exists.
- Never put secrets, private data or real AEGIS evidence in UI inputs. `LLM_ENABLED=false` remains the provider control.
- No Socket.IO live push, evidence download, report export, CORS/CSRF change or production hosting exists yet. See `docs/architecture/web-frontend.md`.
