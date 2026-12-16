# F3 Live EIR Evidence

Run date: 2026-12-11. The isolated check used a new Docker Compose project
`bargelink-eir-live`, a fresh named PostgreSQL volume, and ports bound only to
`127.0.0.1`. The synthetic fixture was
`services/ocr/tests/fixtures/icd_valid_barge.pdf`.

## Observed data path

1. NestJS controlled upload returned HTTP `201` for the synthetic PDF.
2. NestJS called Python OCR over HTTP. OCR reported `pdf_text`, engine
   `pdfplumber 0.11.11`, one page, and extracted container `IBDU1756438`,
   `20GP`, `GATE_OUT`, `ICD001_GATE`, `2026-10-12T01:35:00Z`. Validation errors
   were empty; the document remained pending and not confirmable pending
   explicit human review of event time.
3. PostgreSQL row `e5d374c7-0762-4202-99e4-15df9eb0177b` had status `pending`,
   label `synthetic`, filename `icd_valid_barge.pdf`, and SHA-256
   `2e2d1d51176c74623708a7577b1ac661c79a742dda8653c83af9167e6c5ffa93`. The
   corresponding OCR attempt row had attempt `1`, provider `pdfplumber`, and
   version `0.11.11`.
4. `GET /api/v1/eirs/research-read/documents` returned this row. The detail GET
   returned the persisted OCR record and `synthetic` label.
5. Isolated headless Chrome opened the actual Vite application at
   `/#/eir?tab=live`, received HTTP 200 from both live NestJS GET paths, and
   rendered the OCR engine, container, node, timestamp, synthetic label,
   pending status, and four disabled mutation controls. Screenshots are
   `live-eir-history.png`, `live-eir-loading.png`, and
   `live-eir-backend-unavailable.png` beside this file.
6. `apps/frontend/tests/eir-live-api.test.mjs` fetched those actual NestJS
   responses and rendered the React result component. It asserted the OCR
   engine, container, node, timestamp, status label and disabled mutation
   controls.

## Verification boundary

This is a real read-only browser E2E, not a full upload/review browser flow.
Playwright was not installed; Chrome ran headless with a fresh isolated profile
and loopback-only CDP. A delayed NestJS response displayed the loading state.
Stopping NestJS displayed the Backend unavailable error; restoring NestJS
returned the live data. The upload was invoked from a trusted local terminal
with a test-only token; no token entered React or the browser. Review and
confirmation remain disabled in React because there is no approved operator
login/session boundary. Backend-disabled and unauthorized mutation behavior
also passes the Backend HTTP tests.
