# F10 Frontend Contract Mismatch — Resolution Record v1

## Status

**PROVISIONAL DEMO CONTRACT — NOT OPERATIONALLY APPROVED.** The integration owner selected OCR 0.3-proposed for the isolated Frontend demo. F10 now presents the canonical OCR 0.3 example without calling a live API or recomputing the supplied result. This decision does not change the BA requirements' `PENDING_APPROVAL` status or approve production use.

The original mismatch evidence and the remaining production decisions are retained below.

## Original failure reproduction (before implementation)

Command: `cd apps/frontend && npm run test:f10`

Result: 7 tests, 6 passed, 1 failed. The only failing case is `F10 uses byte-identical TV3 inputs and outputs without editing the source evidence` at `apps/frontend/tests/f10.test.mjs:49`. Its assertion at line 55 compares the Frontend request fixture byte-for-byte with the current TV3 request example. The Frontend fixture is 1,037 bytes; the current TV3 example is 1,048 bytes. The response fixture also differs from the current TV3 response example, so replacing only the request would still leave the same test failing.

The Frontend fixtures are byte-identical to the historical OCR 0.2-proposed examples at commit `19946b8`:

| Fixture | SHA-256 | Bytes |
| --- | --- | ---: |
| `apps/frontend/src/data/mockEirTravelRequest.json` | `8d0d3473e6ab0bcd6ed34e436d1a921dcf2871d1b14886430c1862eb5e968987` | 1,037 |
| `apps/frontend/src/data/mockEirTravelResponse.json` | `19133d86fd5c631c7d2af9ab75878c90f93328cda340ae3c3f8f9e18645bde37` | 783 |

Current OCR 0.3-proposed examples in `services/ocr/contract/examples/`:

| Fixture | SHA-256 | Bytes |
| --- | --- | ---: |
| `services/ocr/examples/travel-request.example.json` | `dd2ce91337ec054b9aa10743c6afaab1bbc7a33025f02c058a08f3af18bce83f` | 1,048 |
| `services/ocr/examples/travel-response.example.json` | `2cc99235398e0afdaab6ed3b75c66d059c0055d375ec0a5cfe078e59f714944d` | 880 |

## Contract comparison

The source of the current Python contract is `docs/api/ocr-contract.md` and the OCR 0.3-proposed examples/implementation. The document labels 0.3-proposed as a TV3 draft awaiting TV5 approval and explicitly says it is not backward-compatible with 0.2-proposed. No NestJS F10 route or approved Backend F10 API contract was found; the Frontend API mode remains blocked and the current displayed workflow is Mock-only.

| Concern | OCR 0.2-proposed / Frontend mock | OCR 0.3-proposed | Compatibility finding |
| --- | --- | --- | --- |
| Event pairing | `GATE_OUT` at ICD paired with `GATE_IN` at port | Supports gate-to-gate and separately `BARGE_LOAD` at ICD berth paired with `BARGE_DISCHARGE` at port berth | Event classes describe different physical boundaries. Do not substitute one pair for the other or cross-pair them. |
| Start/end events | Exit time from ICD gate and entry time at port gate | Gate pair uses gate event times; berth pair uses berth event times | Same timestamp field family does not make the measured interval equivalent. The sample timestamps happen to produce 18 hours, but that does not establish business equivalence. |
| Data classification | `data_label`: `real` or `synthetic` | `data_status`: `SYNTHETIC`, `CANDIDATE`, or `VERIFIED` | `SYNTHETIC` can identify synthetic observations. There is no approved mapping from `CANDIDATE` or `VERIFIED` to the old `real` label. |
| Response identity / grouping | Summary is issuer-level, grouped by destination issuer, season, and label | Response carries origin/destination node IDs and mode; summary groups by `(origin_node, dest_node, mode, season, data_status)` | Collapsing node/mode dimensions can combine gate and berth observations or otherwise lose provenance. No approved aggregation rule permits this collapse. |
| Season | Lowercase/free-string examples | `DRY`, `FLOOD`, or null | Requires an explicit UI/data normalization rule; none is approved for this F10 conversion. |
| Time calculation | Difference between paired gate event UTC timestamps | Difference between the selected same-class event timestamps, returned as `travel_hours` rounded to four decimals | The unit is hours in both, but event-boundary semantics differ by pair type. Preserve event provenance and do not relabel the resulting metric. |
| Bounds and minimum sample count | Request includes `min_hours`, `max_hours`, and `min_samples`; BA draft says caller-supplied | Request accepts `rules`, otherwise service config; checked-in `config/transit_bounds.json` has 8–30 hours and 5 samples and labels the values as placeholders | Frontend mock uses different example bounds (1–72). Neither values nor fallback policy are approved for operational reporting. |

OCR 0.3 response node IDs distinguish `ICD001_GATE`, `ICD001_BERTH`, `PORT001_GATE`, and `PORT001_BERTH`. Replacing them with issuer-only `ICD001`/`PORT001` removes the boundary information needed to keep the two duration series separate.

## Business requirements and authority

`docs/ba/BA-TV4.md` records FR-F10-01 and FR-F10-03 as `DRAFT; PENDING_APPROVAL` (around lines 962–988). The draft describes gate-out-at-ICD to gate-in-at-port pairing, confirmed EIR filtering, and grouping by destination/season/data label; it also says thresholds are unsettled. The same BA source states F10 samples are synthetic placeholders and must not represent actual operating performance. F10 UAT case TC018 is `NOT_RUN`; this is not approval evidence.

Therefore the BA draft is evidence of the intended draft, not authority to convert OCR 0.3 records or declare an approved F10 metric. OCR 0.3 defines distinct gate and berth pairings, but its proposal status does not approve how TV6 must display or aggregate them.

## Provisional demo policy implemented

- Barge transport uses `BARGE_LOAD` → `BARGE_DISCHARGE`; gate transport uses `GATE_OUT` → `GATE_IN`. The event classes are validated as separate pair types; cross-pairing fails closed.
- The F10 demo preserves and groups by `origin_node`, `dest_node`, `mode`, `season`, and `data_status`. It displays both UTC source timestamps and the arrival time in the existing local display format.
- F10 uses `SYNTHETIC`, `CANDIDATE`, and `VERIFIED` as OCR 0.3 values. It does not map them to the obsolete `real`/`synthetic` values used by the shared F3 extraction types.
- The F10 demo validates the provided output and displays it as source evidence. The canonical request example contains `rules` values `8`, `30`, and `5`; the UI does not submit that request, invoke `/v1/travel-times`, recalculate hours, or enforce those values against the response. The UI explicitly states that the demo is not operationally approved.
- API mode remains blocked because NestJS has no F10 route. No live API behavior was introduced.

## Remaining production decisions

1. **TV4 / BA — metric scope:** Confirm whether MVP F10 reports only gate-to-gate elapsed time as in the draft requirement, or reports gate-to-gate and berth-to-berth as separate metrics. Cross-pairing is not supported by the current OCR contract.
2. **TV3 — source contract:** Publish or identify a canonical 0.3-proposed request/response example for the selected F10 scope, including whether both pair types are present and how unmatched/invalid pairs are represented. Confirm the event timestamp semantics for each event type.
3. **TV6 — presentation and aggregation:** Confirm whether the UI will display origin node, destination node, and mode, or define a safe aggregation that cannot merge gate and berth observations. Specify how a user selects/filter start and end timestamps and how the metric is labeled.
4. **TV3 + TV4 + TV6 — classification:** Define the approved mapping, if any, from `data_status` to UI/BA `data_label`. Do not map `VERIFIED` to `real` without explicit provenance semantics.
5. **TV4 + TV5 — rules:** Approve the source and values of `min_hours`, `max_hours`, and `min_samples`, including whether the caller must provide them and whether any service defaults are permitted. Placeholder config values must not be presented as approved thresholds.
6. **TV4 / TV3 / TV6 — production approval:** Reconcile the BA gate-to-gate draft with the two distinct OCR 0.3 metrics before production reporting. Keep BA requirement status pending until formally updated.

## Files and test status

Changed Frontend files for the demo implementation:

- `apps/frontend/src/types/eirTravelTime.ts` — F10-only OCR 0.3 types and version; shared F3 extraction types remain unchanged.
- `apps/frontend/src/utils/eirTravelTimeExample.ts` — strict request/response correlation, event-pair validation, full-dimension grouping/filtering, and no local duration calculation.
- `apps/frontend/src/components/eir/MockEirTravelTimePanel.tsx` and `apps/frontend/src/pages/EirPage.tsx` — display source provenance, distinct node/mode dimensions, and the provisional/demo boundary; API mode remains blocked.
- `apps/frontend/src/data/mockEirTravelRequest.json` and `apps/frontend/src/data/mockEirTravelResponse.json` — exact byte copies of the current OCR 0.3-proposed travel-time examples.
- `apps/frontend/tests/f10.test.mjs` — canonical fixture hashes plus contract, provenance, grouping, event-pair, bound non-recalculation, and rendering regression checks.

Verification in this worktree:

- `npm run test:f10`: **PASS** — 8 passed, 0 failed, 0 skipped.
- `npm run test:p0`: **PASS** — 9 passed.
- Full Frontend suite excluding the isolated-DB live F1/F2 test: **PASS** — 83 passed, 0 failed, 0 skipped.
- `npm run lint`, `npm run typecheck`, and `npm run build`: **PASS**.
- `git diff --check`: **PASS**.
- The opt-in F1/F2 live API integration test was **NOT RUN** because it requires a dedicated loopback PostgreSQL test DB and running Backend; it is not counted as a pass. The Python OCR HTTP endpoint was not called; F10 remains Mock-only.

The direct command `node --test tests/*.test.mjs` also discovers `tests/f1-f2-live-api.test.mjs`, which requires `RUN_LIVE_F1_F2_API_TESTS=1` and an isolated local PostgreSQL test database. Its result is reported separately when those prerequisites are unavailable. The two previously restored binary fixtures remain unchanged; their SHA-256 values are recorded in the P0 stabilization report.
