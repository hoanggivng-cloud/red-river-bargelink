# Live Optimizer browser E2E evidence

This evidence was captured on 2026-12-11 with Chrome 158 headless and an
isolated profile. Playwright is not installed in the repository, so the E2E
script uses Chrome's loopback-only DevTools Protocol. It does not connect to or
control a user's Chrome session and uses no mocked HTTP responses.

## Reproduce

Start the Python service from `services/optimizer`:

```sh
F5_RESEARCH_ROOT=../.. OPTIMIZER_ALLOW_SYNTHETIC=true \
  /private/tmp/bargelink-tv1-optimizer-venv/bin/uvicorn \
  bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
```

Start NestJS from `apps/backend`:

```sh
NODE_ENV=development PORT=3000 FRONTEND_ORIGIN=http://127.0.0.1:5173 \
  OPTIMIZER_URL=http://127.0.0.1:8001 \
  OPTIMIZER_ALLOW_INSECURE_LOOPBACK=true \
  OPTIMIZER_RESEARCH_DEMO_ENABLED=true npm run start:prod
```

Start Vite from `apps/frontend`:

```sh
VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1 \
  VITE_OPTIMIZER_RESEARCH_DEMO_ENABLED=true \
  npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

Launch installed Chrome headless with a disposable profile and a loopback
DevTools port, then run the saved test:

```sh
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --headless=new --disable-gpu --no-first-run --no-default-browser-check \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 \
  --user-data-dir=/private/tmp/bargelink-optimizer-e2e-profile about:blank

node docs/evidence/optimizer-live-browser/run-headless-e2e.mjs
```

To check the hidden UI state, run a second Vite process on port 5174 with
`VITE_OPTIMIZER_RESEARCH_DEMO_ENABLED=false`, then open
`http://127.0.0.1:5174/#/planning?tab=f5`. The Backend's disabled-route
behavior is covered by `research-optimizer.controller.spec.ts`.

## Results

`browser-e2e-results.json` records the real POST paths, status codes, CORS
origin, visible loading/results, assignments, and research label. Cheapest,
Balanced (epsilon 3024), Green (delta 500000), and F4 all passed. The browser
rejected empty Balanced epsilon without sending a request. Separate failure
scenarios confirmed the UI error state with NestJS stopped and the HTTP 500/UI
error state with Python stopped while NestJS remained available. The panel was
absent when the Vite feature flag was false.

Captured screenshots: `panel-enabled.png`, `panel-disabled.png`, `cheapest.png`,
`balanced.png`, `green.png`, `f4-breakeven.png`, `backend-unavailable.png`, and
`python-unavailable.png`. The full Planning page also reports unrelated DB
read errors because this optimizer E2E did not start PostgreSQL; the research
optimizer flow itself succeeded through the live Python service.
