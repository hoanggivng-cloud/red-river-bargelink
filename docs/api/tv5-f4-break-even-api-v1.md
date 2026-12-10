# TV5 F4 Break-even Backend Integration — F4A / F4B Baseline

**Review date:** 2026-12-10  
**Status:** `F4A INTERNAL ADAPTER IMPLEMENTED; F4B PUBLIC API BLOCKED`  
**Scope:** Internal typed adapter implemented against TV1's actual f4.1 wire behavior. No public controller, tariff mapping, or calculation code is included.

## Summary

TV1 has implemented a deterministic F4 calculation core and a Python HTTP route on `origin/feature/optimizer-f4` (`d2ad5bf`, including contract commit `0564f3c`). F4A adds a typed internal NestJS adapter and verifies it against that real endpoint. The branch contract calls itself `f4.1` and says TV1 approved it. The current BA source still marks F4 requirements `DRAFT; PENDING_APPROVAL`, and OQ-06 asks to record TV5 acceptance, merge the implementation, reconcile the spec, and supply usable tariffs. This adapter does not resolve those F4B requirements.

The Backend must not expose a request that treats client-supplied tariffs, source labels, or risk values as authoritative. The F4.1 contract assigns NestJS tariff/source selection and validity checking, but the current Prisma tariff shape has not been mapped to F4 cost codes and applicability rules. Current research inputs are explicitly not logistics-ready. F4A therefore exposes only an injectable internal client, not an endpoint.

## Evidence and status

| Finding | Status | Evidence |
|---|---|---|
| TV1 F4 calculation exists | VERIFIED | `breakeven.py` on `origin/feature/optimizer-f4`: exact `Fraction` arithmetic, `f4.1`, cost/status enums, validation and calculation. The branch has 20 domain test functions. |
| TV1 F4 HTTP route exists | VERIFIED | `breakeven_api.py` registers `POST /v1/breakeven`, returns 200 for domain results, 422 for input errors, and 500 for unexpected failures. `app.py` includes the router. The branch has 7 HTTP test functions. |
| F4 source is merged into current main | VERIFIED: NO | At review HEAD `b35907d` / `origin/main`, no Python F4 source or route exists. The F4 implementation remains on the remote TV1 branch; it was not merged. |
| TV1 published f4.1 as approved | VERIFIED as TV1's statement only | `origin/feature/optimizer-f4:docs/api/optimizer-contract.md` labels f4.1 approved by TV1 and defines the route, fields, arithmetic, errors, retry and synthetic guard. This is not evidence of TV4 or team approval. |
| BA/business approval is complete | VERIFIED: NO | `docs/ba/BA-TV4.md` keeps FR-F4-01..05 in draft/pending status; OQ-06 is `PENDING_APPROVAL` and requests explicit TV5 acceptance and real tariff input. TC008/TC009 are `NOT_RUN`. |
| Current Frontend calls a live F4 API | VERIFIED: NO | `BreakevenPanel.tsx` returns an explicit missing-endpoint error in API mode; preview uses static fixtures. `types/breakeven.ts` documents a proposed D1–D11 shape, not the TV1 f4.1 shape. |
| F4A internal adapter exists on this branch | VERIFIED: YES | `BreakEvenOptimizerClient` is registered/exported from `IntegrationsModule`; it has no controller or public route. |
| Current Backend has a public F4 route | VERIFIED: NO | No `POST /api/v1/hoa-von` or F4 controller is present. |

## TV1 f4.1 contract observed on its branch

The Python route is internal: `POST /v1/breakeven`, JSON request. The body requires `contract_version: "f4.1"`, UUID v4 `request_id`, `lot_id`, 20FT/40FT integer container counts, 1–200 itemized cost entries, capacity/status, risk inputs/status, and `allow_synthetic`. Bounds include 256 KiB, 500 containers, and VND amounts up to 10^12. It rejects unknown fields and avoids numeric coercion. Cost fields include `scope`, `cost_code`, `basis`, unit, applicability and source ID. The contract expects NestJS to choose fees from storage, check `valid_from`/`source_id`, generate request ID, set synthetic permission, then call Python.

The response includes `f4.1`, echoed IDs/containers, status and recommendation, provenance label, VND integer totals and breakdown, exact ratio strings plus decimal representations rounded to at most six places, missing inputs and notes. Python computes with exact fractions, rounds each money breakdown line half-up, then sums rounded lines. Domain outcomes including `INSUFFICIENT_DATA` are HTTP 200; validation errors are 422. NestJS is specified to map upstream failures to 502/504, use 10 seconds, retry once only if the connection failed before request acceptance, and never retry a timeout. Synthetic requires both Backend and Python configuration gates.

These are **observed TV1 branch semantics**, implemented by F4A for the internal adapter, not an accepted public Backend/Frontend API. `f4.1` differs materially from the Frontend's proposed shape (`road_total_vnd`, `multimodal_total_vnd`, `breakeven_point`, `breakeven_p_star`, `breakdown`). The repository also has older TV5 contract proposals with different operational settings, while the BA's current FRs remain pending. Do not silently adapt one shape into the other.

## F4A internal adapter behavior

- Injectable `BreakEvenOptimizerClient` is registered only in `IntegrationsModule`; there is no public F4 controller or browser-facing feature flag.
- It sends the exact request object to `POST /v1/breakeven` with `contract_version: "f4.1"`, JSON content type and the existing `OPTIMIZER_URL` base URL.
- Request structure and bounds are checked before transport. The adapter does not construct tariffs, `pi`, `beta`, penalty, or provenance and does not call Prisma or Planning services.
- Response validation is strict: exact keys/version, request correlation, enums, echoed containers and TEU, integer bounds, ratio strings and breakdown shape. Unknown fields or malformed JSON fail as `BreakEvenInvalidResponseError`.
- Wire integer tokens are parsed losslessly and monetary VND values are represented internally as `bigint`; rational and decimal ratio values remain strings. No F4 calculation is performed in TypeScript.
- Transport maps timeout, network failure, malformed response and upstream f4.1 error envelope to typed errors. It retries once only when the Node transport confirms that no request bytes were sent; timeout and uncertain failures are never retried.
- `OPTIMIZER_BREAKEVEN_TIMEOUT_MS` defaults to the f4.1 timeout of 10 seconds and is separate from the F5 timeout. HTTP is accepted only for explicitly allowed loopback development; HTTPS uses the existing optimizer mTLS file settings.

## F4A verification evidence

- Focused unit/contract/config tests: **PASS, 24/24** (response fixture mapping, status/error envelopes, malformed and missing fields, signed integer VND, retry boundary, timeout, request validation and timeout configuration).
- Real NestJS → Python HTTP: **PASS, 1/1**, using the TV1 `multimodal` synthetic f4.1 example and actual service from a detached temporary worktree at `d2ad5bf`; Python ran under 3.11 on `127.0.0.1:18001` with `OPTIMIZER_ALLOW_SYNTHETIC=true`. The server returned HTTP 200 and expected totals/ratio. The service was stopped after the test.
- Python domain/API pytest suites: **NOT RUN**. No claim is made that those suites passed.
- Full Backend Jest: **355 PASS, 63 SKIP**, 45 passing suites out of 52; skipped tests were not counted as passes. The opt-in real HTTP test above was separately enabled and passed.
- ESLint, TypeScript typecheck and Nest build: **PASS**. Prisma validation was not run because schema/migrations are unchanged.
- `git diff --check`: **PASS**.

### Reproduce the opt-in real HTTP test

Use a disposable detached worktree so the unmerged TV1 branch does not alter the current checkout. The Python service must bind to loopback only, and synthetic execution must be enabled on the server for the repository fixture:

```sh
git worktree add --detach /private/tmp/bargelink-f4-tv1-worktree origin/feature/optimizer-f4
cd /private/tmp/bargelink-f4-tv1-worktree/services/optimizer
uv venv --python python3.11 .venv
UV_CACHE_DIR=/private/tmp/bargelink-uv-cache uv pip install --python .venv/bin/python 'fastapi>=0.115,<1' 'uvicorn>=0.34,<1'
OPTIMIZER_ALLOW_SYNTHETIC=true PYTHONPATH=src .venv/bin/uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 18001
```

In another terminal, from `apps/backend`:

```sh
F4_OPTIMIZER_INTEGRATION_TEST=1 OPTIMIZER_URL=http://127.0.0.1:18001 OPTIMIZER_BREAKEVEN_TIMEOUT_MS=10000 npx jest --runInBand src/integrations/breakeven-optimizer.client.integration.spec.ts
```

Remove only the temporary worktree after stopping Uvicorn. The local HTTP configuration is accepted only for loopback when `OPTIMIZER_ALLOW_INSECURE_LOOPBACK=true`; no public endpoint is activated.

## Input readiness and blockers

1. **F4 tariff mapping is missing.** Prisma `BieuPhi` stores `code`, `mode`, `feeKind`, `basis`, amount, optional `routeId`, validity dates, data label and source metadata. It does not store F4's `scope`, `cost_code`, `applies_to`, `applicability`, `included_in`, or F4 `item_id` semantics. No reviewed mapping defines which tariff codes cover `truck_kcn_port`, `expressway_fee`, `port_infra_fee`, `truck_kcn_icd`, `lift_icd`, `barge_freight`, `barge_discharge_port`, or `terminal_handling`, nor how to handle included/bundled fees and the F4 50% multimodal port-infrastructure rule.
2. **Operational inputs are not approved.** BA says current researched costs, barge capacity/schedules and routes are `logistics_ready=false`; real-data F4 must remain `INSUFFICIENT_DATA`. Current tariff records carry source labels, but a label/source URL alone does not approve a mapping or operational use.
3. **Risk policy/input is incomplete.** f4.1 requires miss probability, beta and penalty metadata. BA OQ-05 keeps the per-container penalty field pending approval. The current shipment model does not provide the approved F4 penalty field; planning risk inputs/assignments are planning-specific and do not establish an F4 source-selection policy.
4. **Contract approvals disagree.** TV1's branch says `APPROVED f4.1`; BA OQ-06 and FR statuses remain pending and ask TV5's acceptance to be recorded. The main `docs/api/optimizer-contract.md` is not the branch's F4.1 contract, while the Frontend still documents proposed D1–D11.
5. **No live Frontend caller exists.** Frontend API mode intentionally does not call F4, so a NestJS response contract cannot be verified against an active client yet.
6. **No operational integration evidence exists in this review.** The TV1 branch tests were inspected, not executed. No real Python HTTP call or Backend F4 test was run.

## Safe boundary

- Do not add `POST /api/v1/hoa-von` until the contract and trusted input source are resolved.
- Do not accept arbitrary client cost items/provenance as operational inputs.
- Do not expose synthetic/research results as a transport recommendation. Any future research/demo endpoint must have explicit server-side opt-in, default disabled, and visibly label results; client input must not set `allow_synthetic`.
- Do not change the F4 formula, F5 Planning records, or F3 contracts to bridge the gap.
- F4 is read-only calculation and should not create or mutate Planning data.

## One implementation PR after unblock

**Proposed title:** `feat(backend): add controlled F4 break-even API`

After TV1 publishes/merges the exact Python contract and TV4/TV5 record acceptance, TV2/TV4 confirm the tariff-code/source mapping and synthetic policy, and the required request values have a trusted source, the narrow PR can add:

- `POST /api/v1/hoa-von` request/response DTOs matching one frozen contract version.
- A separate typed F4 Optimizer client using the existing native HTTP transport pattern, strict request/response validation, separate configured timeout, and the agreed retry/error mapping.
- An application service that reads the selected `LoHang`, `BieuPhi`, route and capacity data using the approved F4 mapping; returns `INSUFFICIENT_DATA` for missing/unapproved required inputs; does not mutate Planning.
- Default-disabled research/demo gate if and only if that mode is explicitly approved; never derive the gate from client JSON.
- Swagger, focused unit/contract/controller tests, and an opt-in real Python HTTP test using synthetic fixtures only.

No Prisma migration is currently justified. Reassess only if the approved mapping or approved risk inputs cannot be represented by existing models; do not add guessed fields as part of the API integration.

## Required verification for that PR

- Unit/contract: strict DTO shape, missing/extra fields, integer VND bounds, exact probability string handling, 20/40/mixed containers, response schema/version, all domain statuses, malformed response.
- Service: source and validity selection, missing required tariff/risk/capacity => `INSUFFICIENT_DATA`, synthetic default-off, no Planning writes.
- Adapter/controller: HTTP status/error mapping, network error, timeout, 5xx, one retry only if confirmed safe per contract, no retry after timeout, request ID correlation.
- Real HTTP: opt-in NestJS-to-Python call against the merged TV1 service with synthetic examples; record separate PASS/SKIP and never count a skip as a pass.
- Backend checks: focused/full Jest, ESLint, typecheck, build, Prisma validate if schema is touched, `git diff --check`.

## Exact unblock actions

1. TV1 merges F4 implementation and canonical f4.1 contract to the integration baseline, or publishes a new version if any contract changes are required.
2. TV1 + TV5 record acceptance of the chosen contract version and settle timeout/retry/error/response semantics; TV4 resolves FR-F4/OQ-06 and confirms the business formula/status/recommendation behavior.
3. TV2 + TV4 define a reviewable mapping from current tariffs/sources to F4 cost codes, including validity, route, basis, scope, container applicability and bundled-fee behavior; keep unverified data out of operational mode.
4. TV4 + TV2 decide the source and policy for miss probability, beta and penalty; explicitly approve or defer a research-only synthetic mode.
5. TV6 aligns the F4 API client/types to the frozen contract before claiming end-to-end compatibility.

Until these are complete, F4B public API readiness remains **BLOCKED**. F4A is ready for a narrow internal-adapter PR review; it does not provide operational break-even results or settle the tariff/risk business decisions.
