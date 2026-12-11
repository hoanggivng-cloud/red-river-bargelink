# TV6 full-stack live integration evidence

## Scope and limits (read first)

- **What was tested (2026-12-11 run):** an isolated headless Chrome session drove the real React app against NestJS, PostGIS and the Python optimizer/OCR, all on loopback. Covered: TV2 research reads, EIR research-read history/detail, F5 v2 research optimizer (three modes) and F4 break-even.
- **Synthetic data:** the EIR document comes from the synthetic OCR fixture `icd_valid_barge.pdf`; the optimizer runs on the pinned BASE CONTROL research input.
- **Research-only:** TV2 locations and routes are `PENDING` / `logistics_ready=false`. Optimizer output is labelled `APPROVED_RESEARCH_ONLY` and is never saved as a plan.
- **Not available:** Planning Write (the plans API is GET-only), browser EIR upload/review/confirm, real authentication (the login is a frontend demo gate).
- **Screenshots are historical:** they predate later UI work — the "Điều phối Vận tải" branding, rebuilt dashboard, System Status page, F1 catalogue map and the CSS login scene. They show the earlier "Red River BargeLink" chrome. No screenshot here covers the new dashboard or the F1 map; those are covered by automated tests (`overview-dashboard*.test.mjs`, `f1-map-catalog.test.mjs` with a live GET pass).
- **Committed subset:** `screenshots/eir-live-history.png`, `optimizer-balanced.png`, `optimizer-f4-breakeven.png` and `tv2-coordinate-provenance.png`. The other captures, the browser runner `run-browser-e2e.mjs` (machine-specific temporary paths and DevTools port) and its generated `browser-e2e-results.json` are kept locally and not committed. `login-demo.png` is excluded because it shows the login hero image, whose rights are unverified.


Run date: 2026-12-11. The test used the existing `integration/frontend-ocr-eir-live` worktree and Chrome 158 headless with a fresh temporary profile outside the repository. Browser DevTools and every application service were bound to loopback. No user Chrome session was used.

## Isolated database

- Docker context `desktop-linux`, Engine 29.8.2.
- Existing `red-river-bargelink-db-1` stayed healthy on host port 55433 and was not changed.
- New `red-river-tv6-integration-test-db` is bound only to `127.0.0.1:55434` and has its own anonymous Docker data volume; it shares no volume with the existing database. Test database `bargelink_tv2_live_tv6_20261211` uses PostGIS 3.4.
- All eight current Prisma migrations applied successfully.
- DATA-18C import: 12 inserted, 0 updated, 0 skipped, 0 rejected. The 12 rows retain `estimated`, inactive, pending/research provenance.
- TV2 inventory/routes import: 8 inventory rows and 24 research routes inserted. SQL readback found all 24 routes `PENDING` and `logistics_ready=false`.

## Services left running

| Service | Loopback address | Result |
|---|---|---|
| PostgreSQL/PostGIS test DB | `127.0.0.1:55434` | Ready; migration and import verified |
| Python Optimizer | `127.0.0.1:8001` | `/health` HTTP 200; F4, F5 v1 and F5 v2 routes mounted |
| Python OCR | `127.0.0.1:8002` | `/health` HTTP 200 |
| NestJS | `127.0.0.1:3000` | `/api/v1/health` reports DB, Optimizer and OCR up |
| Vite | `127.0.0.1:5173` | API mode enabled for the local research demonstration |

The existing shared database is separate and remains running at port 55433. A random EIR dev token was held only in a mode-600 temporary file outside the repository and in the Backend process. It was not placed in React, browser storage, or screenshots.

## Browser results

The local browser runner (not committed) interacted with the actual React application at 1440×1000. All eight TV6 routes open successfully. It switches to API Mode, opens the Catalog and EIR live tabs, and submits F5 cheapest, balanced (`epsilon_kgco2e=3024`), green (`delta_vnd=500000`), and F4 break-even through the UI.

- TV2: browser GETs to `/api/v1/tv2/source-inventory` and `/api/v1/tv2/research/routes` returned HTTP 200; React rendered 8 inventories and 24 routes. Location detail for `ICD001_GATE` rendered TV2 provenance with `RESEARCH_APPROVED`, `PENDING`, `field_verified=false`, and `logistics_ready=false`.
- EIR: a synthetic `icd_valid_barge.pdf` was uploaded from a trusted terminal through the guarded NestJS route (HTTP 201). Python `pdfplumber 0.11.11` extracted container `IBDU1756438` and node `ICD001_GATE`; the persisted document remains `pending` and `synthetic`. React fetched history and detail over HTTP 200 and rendered those fields. The browser mutation fieldset is disabled; no browser mutation request was sent.
- Optimizer: all three F5 modes and F4 returned HTTP 200 through NestJS to Python. Results shown in React: cheapest `151915200` VND / `3360` kgCO₂e; balanced `152556800` / `3000`; green `152236000` / `3180`; each displays assignments. F4 shows road `160000000` VND, multimodal `154000000` VND, ratio `50/3`. Missing balanced epsilon is blocked by browser validation and sends no request.
- OpenAPI lists only GET methods under `/api/v1/plans`; no public Planning Write endpoint is exposed. API calls use the configured loopback NestJS origin.
- Browser network assertions found no direct request to Python ports 8001/8002 and no EIR `POST` request. The random operator token was absent from browser storage.

The runner's local results file recorded the observed browser HTTP methods, paths, statuses and assertions; it is not committed. The committed screenshots are listed in the Scope section. The UI started in its explicit Demo login, then the tester selected API Mode; no mock response was used for live results.

## Regression checks

- Live React API/component tests against the running services: 4/4 PASS (TV2 coordinates, TV2 inventory/routes, EIR history, Optimizer F4/F5).
- Optimizer pytest: 383 PASS, 10 deselected.
- OCR pytest: 356 PASS, 4 skipped.
- Frontend full test suite with live API gates: 90 total, 88 PASS, 1 SKIP, 1 FAIL. The one failure is the known F10 byte-identity mismatch between the older expected fixture and current TV3 source evidence; no F10 code was changed in this run. (Later fixed in `2b13fdb`; at `2effc0d` the suite is 107 tests, 100 pass, 7 env-gated skip, 0 fail.)

## Manual use and shutdown (as of the run)

Open `http://127.0.0.1:5173/`, choose **Trải nghiệm bản Demo**, then select **API Mode** in the top bar. The TV2, EIR live, and research optimizer paths are available from their normal TV6 screens.

Stop only the local test services after manual review: send Ctrl+C to the four service terminals (ports 8001, 8002, 3000, 5173), then run `docker stop red-river-tv6-integration-test-db`. Do not stop `red-river-bargelink-db-1`.
