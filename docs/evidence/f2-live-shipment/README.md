# F2 Live Shipment Verification — 2026-12-11

## Scope and limits (read first)

- **What was tested:** real HTTP calls made with the production Frontend API client (`apiDataService`) to NestJS on loopback, backed by the isolated PostGIS test database, with SQL readback. Covered: shipment create/update/detail/list, template download, Excel dry-run and one explicit import. React output was checked with server-side rendering only.
- **Synthetic data:** both shipments (`F2-DEMO-*`) and the two `F2_TEST_*_V1` locations are `synthetic` and exist only in the isolated test database. They are not operational data.
- **Research-only data:** the 12 TV2 locations remain `estimated`, inactive, `PENDING` and `logisticsReady=false`. Shipment writes and Excel shipment rows reject them.
- **Superseded first run:** "F2 safeguards and business contract" and "Excel dry-run" describe a provisional rule that required active locations. The follow-up section at the end replaced it with the TV2 readiness guard committed in `2ca9f70`. Errors now say that TV2 research locations must be verified and logistics-ready; they no longer mention "inactive locations".
- **Not available:** operational shipments need approved active locations. Origin/destination node-type rules are unspecified. Planning Write is not part of F2 and stays disabled.
- **Evidence limits:** this folder has no screenshots and no browser automation run. Browser checks done by hand in Chrome were not archived as artifacts. Visible KPI refresh in the browser is therefore not proven here.


## Environment

- Existing isolated PostGIS database: `bargelink_tv2_live_tv6_20261211`, exposed on `127.0.0.1:55434`.
- Existing services: NestJS `127.0.0.1:3000`, Vite `127.0.0.1:5173`.
- No service was stopped or database reset.
- Current DB counts before and after the dry-run request: 12 locations, 0 operational routes, 0 tariffs, 0 shipments.

## Locations and API

The database contains 12 DATA-18C location records:

| Node type | Count | Active | `estimated` | TV2 `PENDING` |
| --- | ---: | ---: | ---: | ---: |
| `industrial_cluster` | 8 | 0 | 8 | 8 |
| `icd` | 1 | 0 | 1 | 1 |
| `seaport` | 1 | 0 | 1 | 1 |
| `inland_port` | 2 | 0 | 2 | 2 |

All 12 have `logisticsReady=false`. Codes: `ICD001_BERTH`, `ICD001_GATE`, `KCN001`–`KCN008`, `PORT001_BERTH`, `PORT001_GATE`.

Live `GET /api/v1/locations` returned HTTP 200, `limit=20`, `total=12`, `totalPages=1`. `?page=1&limit=100` also returned 12; page 2 returned 0. Node type filters returned 8 industrial clusters, 1 ICD, 1 seaport and 2 inland ports. API order is deterministic by name, then ID. The F1 endpoint has no active-status filter and currently returns inactive records as part of its catalog response.

The React API client called `listAllLocations()` and rendered `ShipmentFormModal` from that actual HTTP response. It received all 12 records and rendered zero selectable origin and destination records, a truthful “two active locations required” empty state, and a disabled create button. The UI keeps location UUIDs as option values and maps labels from each record's code, name and node type. API pagination did not omit records.

## F2 safeguards and business contract (first run — superseded, see Scope)

- The form exposes active nodes only. For an existing inactive endpoint, the option remains visible as disabled/read-only context.
- NestJS shipment create/update checks both foreign keys exist and are active; it still rejects identical endpoints.
- Excel shipment rows referencing inactive locations return row-level validation errors. Existing route import behavior was not changed.
- The existing contract does not constrain origin/destination node types. It does not say whether an origin must be an industrial cluster/ICD or a destination must be a port/ICD. No such rule was invented here.

## Excel dry-run (first run — superseded rule)

The Vite template download returned HTTP 200 and SHA-256 `cda7ca0332360754e4226d69d41d0d890c992ebdcd4ad9fc18519275bf953d69`, identical to `docs/templates/excel-import-v1.xlsx`.

The template's styled blank rows set ExcelJS `rowCount` to 5,001. The importer had treated that as 5,000 data rows and rejected the template before reading populated rows. The importer now counts non-empty data rows and still rejects more than 5,000 populated rows per sheet.

A copied template with one `synthetic` shipment row referencing `KCN001` and `PORT001_GATE` was POSTed to `/api/v1/imports/excel` with `dryRun=true`. NestJS returned HTTP 400 `IMPORT_VALIDATION_FAILED`, `totalRows=1`, and two row-2 errors stating that inactive locations cannot be used for shipments. DB counts remained 12/0/0/0; no `dryRun=false` request was sent. A successful live shipment dry-run cannot be demonstrated in this database because it has no active locations and no approved test shipment endpoints.

## Browser limitation

Interactive browser verification and screenshots were not available in this run. The CUA browser host reported unavailable, no Playwright/Puppeteer package is installed, and launching an isolated headless Chrome process exited with code 134. An existing user Chrome process was left untouched. The React result above is an SSR component render from the real NestJS response, not browser E2E.

## Verification

- Backend focused F1/F2 Jest: 8 suites, 61 tests passed (includes import reader/service, shipment create/update, F1 location and controller tests).
- Backend ESLint, typecheck and build passed.
- Frontend read API and F2 component rendering tests: 11 passed, including 2 F2 component cases.
- Frontend ESLint, typecheck and build passed.
- Live PostGIS, NestJS HTTP, Vite template download and React API-client rendering were exercised.
- No screenshot/browser E2E pass is claimed.

## F2 CRUD and Excel E2E follow-up — 2026-12-11

### Contract decision

The `CreateShipmentDto` requires valid distinct location UUIDs and the service contract does not require `isActive=true`. The earlier universal active check was a provisional safety restriction, not an approved rule, so it was replaced. F2 now preserves the existing generic-location behavior while rejecting TV2-provenance locations unless they are field-verified and logistics-ready; `PENDING` TV2 records remain blocked. The UI shows such TV2 rows disabled with an explanation. Origin/destination node-type rules remain unspecified.

### Synthetic test records

Two deterministic test-only locations were inserted only in `bargelink_tv2_live_tv6_20261211`:

| Code | ID | Type | Active | Label | Source |
| --- | --- | --- | --- | --- | --- |
| `F2_TEST_ORIGIN_V1` | `f2000000-0000-4000-8000-000000000001` | `icd` | false | `synthetic` | `f2-local-e2e-synthetic-only-v1` |
| `F2_TEST_DESTINATION_V1` | `f2000000-0000-4000-8000-000000000002` | `seaport` | false | `synthetic` | `f2-local-e2e-synthetic-only-v1` |

Names are explicitly marked synthetic/non-operational, `tv2_provenance` is null, and geometry reuses values from the existing F1/F2 synthetic API fixture. They were inserted directly into the isolated test database and are absent from production imports and TV2 artifacts. The original 12 TV2 locations remain `estimated`, inactive, `PENDING`, and `logisticsReady=false`.

### Real HTTP and PostgreSQL evidence

The existing Frontend `apiDataService` called the running NestJS API at `127.0.0.1:3000`:

| Action | HTTP | Result |
| --- | ---: | --- |
| Shipment create `POST /api/v1/shipments` | 201 | `F2-DEMO-CRUD-20261211`, initially 2×20 ft + 3×40 ft = 5 containers / 8 TEU |
| Shipment update `PATCH /api/v1/shipments/:id` | 200 | Changed 20 ft count to 4 |
| Detail read `GET /api/v1/shipments/:id` | 200 | 7 containers / 10 TEU and expected test endpoint UUIDs |
| Filtered list `GET /api/v1/shipments?page=1&limit=100&q=F2-DEMO-` | 200 | After Excel import, exactly two test shipments |
| Template `GET /templates/excel-import-v1.xlsx` | 200 | SHA-256 `cda7ca0332360754e4226d69d41d0d890c992ebdcd4ad9fc18519275bf953d69` |
| Excel validation `POST /api/v1/imports/excel`, `dryRun=true` | 201 | `validated`, 1 shipment row, 0 errors |
| Excel write `POST /api/v1/imports/excel`, `dryRun=false` | 201 | `imported`, 1 shipment row, 0 errors; isolated test DB only |
| TV2 negative Excel test, `dryRun=true` | 400 | `IMPORT_VALIDATION_FAILED`, errors for both inactive/PENDING TV2 endpoints |

The Excel shipment was `F2-DEMO-EXCEL-20261211`, 1×20 ft + 1×40 ft = 2 containers / 3 TEU. SQL readback confirmed two shipment rows, both with `dataLabel=synthetic`, the test-only source name, and the deterministic origin/destination IDs. No locations, routes, or tariffs were inserted by Excel. After the live list response, the Shipment page's existing aggregation inputs were 2 shipments, 9 containers and 13 TEU. Browser-visible KPI refresh was not independently confirmed.

### Safe cleanup

These exact test records can be removed without touching TV2 data:

```sql
BEGIN;
DELETE FROM lo_hang
WHERE ten_nguon = 'f2-local-e2e-synthetic-only-v1'
  AND ma_tham_chieu IN ('F2-DEMO-CRUD-20261211', 'F2-DEMO-EXCEL-20261211');
DELETE FROM diem_nut
WHERE ten_nguon = 'f2-local-e2e-synthetic-only-v1'
  AND ma IN ('F2_TEST_ORIGIN_V1', 'F2_TEST_DESTINATION_V1')
  AND nhan_du_lieu = 'synthetic'
  AND tv2_provenance IS NULL;
COMMIT;
```

Cleanup was not run; the test records remain available for local review.

### Browser status and manual verification

The browser host remains unavailable, Playwright/Puppeteer are not installed, and isolated Chrome launch exits with code 134. The user's active Chrome was not touched. The real HTTP flows above use the actual Frontend API client, but they are not browser interactions or proof that visible React KPIs refreshed.

Manual steps: open `http://127.0.0.1:5173/#/shipments`, choose API Mode if prompted, add a synthetic shipment using the two `F2_TEST_*_V1` locations and label `synthetic`; confirm it appears with recalculated totals. In Import Excel, download the template, add one `Shipments` row using those location codes and a new unique `referenceCode` (for example `F2-DEMO-EXCEL-MANUAL-01`), label it `synthetic`, run dry-run, then explicitly import it and refresh. The PENDING TV2 options should remain disabled.
