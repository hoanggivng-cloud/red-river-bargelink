# TV1 Python Optimizer HTTP Integration

## Source selection

Remote refs were fetched on 2026-12-11. The standalone F4 source was
`origin/feature/optimizer-f4` at `d2ad5bf03c2ac0386b62b782420978af18681890`.
The selected combined implementation was
`origin/feature/tv1-10-http-v2` at
`2197e028d7485199928ed6f056f6aba7c6c03b9e`, which contains the complete F4 `f4.1`
domain/router and the F5 v2 HTTP, multiobjective and shared MILP changes. It is the
source revision used for the imported Python files and matching tests. The newer
post-merge integration ref `origin/feature/tv1-postmerge-integration` at
`4c27f3f9725336256ad6a16bc0bffda9765f9546` contains the Monte Carlo work but not the
F5 v2 route. Source files were selected individually; no TV1 branch was merged.
The F4 core, router, and two F4 tests have identical Git blobs on the F4-only and
combined source refs; their hashes were compared before import.

## Routes and compatibility

The FastAPI application exposes one `GET /health` and one handler for each route:

| Route | Contract | Implementation |
|---|---|---|
| `POST /v1/breakeven` | `f4.1` | Exact `Fraction` calculations, TV1 validation, error mapping and research-only synthetic gate. |
| `POST /internal/v1/f5/solve` | `planning-optimizer-http.v1` / `f5-offline.1` | Existing main handler remains in place and continues to call `solve_plan()` in cheapest mode. |
| `POST /internal/v2/f5/solve` | `planning-optimizer-http.v2` / `f5-offline.1` | Separate router; uses the existing MILP through multi-stage epsilon constraints and independently validates the response. |

F5 v2 requires explicit objective parameters: none for `cheapest`,
`epsilon_kgco2e` for `balanced`, and `delta_vnd` for `green`. The algorithm is a
multi-stage epsilon-constraint method; it is not AUGMECON. V1's recorded BASE CONTROL
HTTP response is checked by Python regression tests after the shared core changes.

The only enabled solve input is the hash-pinned approved synthetic BASE CONTROL
research package. F4 rejects synthetic requests by default; set
`OPTIMIZER_ALLOW_SYNTHETIC=true` only for controlled local research verification.
Monte Carlo requests fail closed while the approved time-model registry is empty.
No TV2 pending location, route, tariff, time, or emission candidate is mapped into
optimizer input. Balanced/green values are caller-supplied research parameters, not
approved operational policy.

## Verification evidence

Python 3.11.16, OR-Tools 9.15.6755/SCIP and the repository's pinned RFC 8785 library
were used. Results from the integration worktree:

- Python default suite: **383 passed**, 10 interop tests deselected by the default
  pytest marker policy; the real F5 v1 interop set was run separately: **10 passed**.
- `ruff check .` and `ruff format --check .`: **PASS**.
- Real NestJS adapter HTTP tests against Uvicorn bound to `127.0.0.1:8001`: **5 passed**
  (F4 once; F5 v2 cheapest, balanced, green, and a genuine infeasible result).
- Real F5 v1 Backend adapter against a loopback Python service: **10 passed**. It
  includes a BASE CONTROL SCIP solve, response mapping, hash correlation, and refusal
  of a changed input by the source pin.
- Direct Uvicorn health: HTTP 200. OpenAPI lists exactly one health route and exactly
  one POST each for F4, F5 v1, and F5 v2.
- Expected actual solver results: F4 road `160000000` VND and multimodal `154000000`
  VND with exact break-even ratio `50/3`; F5 v1 `152556800` VND / `3000` kgCO2e;
  F5 v2 cheapest `151915200` / `3360`, balanced at epsilon `3024` gives `152556800` /
  `3000`, and green at delta `500000` gives `152236000` / `3180`.
- Balanced epsilon `0` returned `INFEASIBLE` from the actual solver through NestJS
  HTTP, with no plan. Python route tests cover malformed inputs/contract versions,
  invalid objective parameters, admission, solver failures and timeout semantics.
  Backend unit tests cover adapter timeout and upstream failures with injected
  transports; those failure cases are not represented as real Python outages.

The real NestJS integration tests call the existing adapters and their response
validators. Tests that force timeout or upstream failure use the adapter's test
transport. Full test commands and local startup are in [README](README.md).

## Remaining limits

The service is an internal research adapter. It has no service authentication or
TLS/mTLS and must remain on a protected internal network. The shared BASE package is
synthetic and does not establish operational prices, route approval, time calibration
or emission-factor approval. Production F4 tariff/risk mapping, Monte Carlo activation,
operational balanced/green policy and public Planning Write remain out of scope.
