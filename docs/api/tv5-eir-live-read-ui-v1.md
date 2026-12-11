# TV5 EIR Live Read UI v1

Status: local research/demo read integration. Upload and review mutations keep
the existing guarded workflow and are not exposed to browser code.

## Browser read endpoints

The React EIR page has a separate `EIR live` tab. It calls NestJS only:

- `GET /api/v1/eirs/research-read/documents` returns at most 20 newest
  synthetic EIR metadata records.
- `GET /api/v1/eirs/research-read/documents/{uuid}` returns the persisted
  synthetic document, validated OCR attempt history and audit summary.

The detail endpoint delegates to the existing EIR workflow read service. Both
routes are read-only, reject non-synthetic document labels, and avoid exposing
the stored document bytes. Responses use `Cache-Control: no-store`; the list
query is bounded and ordered by upload time and ID.

## Access boundary

- `EIR_BROWSER_READ_ENABLED` defaults to `false`; it is accepted only in
  `development` and `test`.
- When enabled, the Backend binds to `127.0.0.1`, and the read guard also checks
  the socket peer is loopback. Existing CORS remains restricted to
  `FRONTEND_ORIGIN`.
- Both read routes work with `EIR_BROWSER_READ_ENABLED=true` alone;
  `EIR_UPLOAD_ENABLED` and `EIR_REVIEW_MUTATIONS_ENABLED` may stay `false`.
  The detail route's audit summary uses a separate audit-read check
  (`development`/`test` and either the browser-read or the review flag). Before
  2026-12-12 it wrongly reused the review-mutation check and returned
  `404 EIR_REVIEW_MUTATIONS_DISABLED` whenever review mutations were off. The
  audit check fails closed with `404 EIR_AUDIT_READ_DISABLED`.
- The UI displays the synthetic/research label and keeps file upload,
  confirmation and rejection controls disabled.
- Upload and review endpoints remain protected by their existing loopback,
  development/test feature gates and server-side `X-EIR-Upload-Token`. The
  token must never be placed in Vite configuration, browser storage or source.
- This read-only local demo boundary is not production authentication or
  authorization and must not be enabled in production.

## Local demonstration

Run PostgreSQL/PostGIS and Python OCR on loopback, deploy the Backend Prisma
migrations, and start NestJS with the dedicated database and OCR URL:

```sh
cd services/ocr
BARGELINK_OCR_WARMUP=0 python3.11 -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8001
```

In `apps/backend`, set `NODE_ENV=development`, `EIR_BROWSER_READ_ENABLED=true`,
`EIR_UPLOAD_ENABLED=true`, `EIR_REVIEW_MUTATIONS_ENABLED=true`, and a random
`EIR_UPLOAD_DEV_TOKEN` held only by the Backend and trusted local terminal.
Set `DATABASE_URL`, `OCR_URL=http://127.0.0.1:8001`, and
`FRONTEND_ORIGIN=http://127.0.0.1:5173`, then run `npm run start:dev`.

To seed one allowed synthetic record, call the existing controlled upload from
a trusted terminal; this is not a browser operation:

```sh
curl --fail-with-body \
  -H "X-EIR-Upload-Token: ${EIR_UPLOAD_DEV_TOKEN}" \
  -F 'dataLabel=synthetic' \
  -F 'file=@services/ocr/tests/fixtures/icd_valid_barge.pdf;type=application/pdf' \
  http://127.0.0.1:3000/api/v1/eirs/workflow
```

In `apps/frontend`, set
`VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1` and run
`npm run dev -- --host 127.0.0.1`. Open `/#/eir?tab=live` to read persisted
synthetic history and OCR fields.

The browser has no approved operator session/authentication implementation.
Therefore upload → review → confirmation is deliberately not claimed as a
browser E2E workflow. The trusted terminal upload above verifies Python OCR
and persistence; the React live view is read-only.
