# TV6 EIR Browser Upload Gap v1

Status: diagnosis and development path, 14/12/2026. No route, flag or contract
is changed by this document. It explains why the browser cannot send an EIR
document to OCR and which contract is missing before it may.

## Why the digitize tab cannot upload

On `#/eir?tab=digitize` in Backend mode the browser validates the file (magic
bytes, size, image pixels) and shows a local preview. It does not send the file.
Four separate reasons apply:

1. Frontend: there was no adapter for `POST /eirs/extract` or
   `POST /eirs/workflow`. The former button was hard-coded `disabled`; its
   handler only reloaded a fixture scenario.
2. Backend gates: `EIR_UPLOAD_ENABLED` and `EIR_REVIEW_MUTATIONS_ENABLED`
   default to `false`, so both upload routes return 404.
3. Authorization (decisive): both routes accept only an operator-held
   development token. [tv5-eir-workflow-api-v1.md](tv5-eir-workflow-api-v1.md)
   ("TV6 integration blocker") forbids browser calls with that token, a Vite
   secret, token forwarding, a CORS workaround or a fabricated identity.
   `GET /capabilities` therefore always reports `eirBrowserMutations: false`,
   and the confirm/reject audit records `actorVerification: "unverified"`.
4. OCR runtime: image and scanned-PDF OCR need `opencv` and `paddleocr` (the
   `ocr` extra in `services/ocr/pyproject.toml`). Without them the OCR service
   answers `OCR_ENGINE_UNAVAILABLE` for images; text PDFs still work through
   `pdfplumber`.

## What the UI does now

- The digitize tab shows five stages: local preview, send and run OCR (locked,
  with the server-reported reason), extracted results (none until the server
  runs OCR), saved EIR record (readable), authorized review (locked).
- It no longer asks the user to edit or confirm OCR fields in Backend mode and
  never shows extracted fields for a file that was not sent.
- `#/eir?tab=live&document=<uuid>` opens one saved synthetic record, including
  links opened while the tab is already showing. An unknown or non-synthetic
  ID shows a notice and falls back to the newest record. "Làm mới danh sách"
  reloads the list.
- `resolveEirBrowserUpload` (`apps/frontend/src/utils/eirUploadAvailability.ts`)
  keeps upload unavailable in every capability state, including
  `eirBrowserMutations: true`, until an approved browser flow exists.

## Isolated development path (trusted terminal)

This is the approved path from
[tv5-eir-controlled-upload-v1.md](tv5-eir-controlled-upload-v1.md) and
[tv5-eir-workflow-api-v1.md](tv5-eir-workflow-api-v1.md). Use a disposable
loopback PostgreSQL database whose name ends in `_test`, never the demo
database.

1. Run the OCR service from `services/ocr` with the `ocr` extra installed, on a
   loopback port.
2. Run NestJS with `NODE_ENV=development`, `EIR_UPLOAD_ENABLED=true`,
   `EIR_REVIEW_MUTATIONS_ENABLED=true`, `EIR_BROWSER_READ_ENABLED=true`, a
   random `EIR_UPLOAD_DEV_TOKEN` of at least 32 bytes kept outside source
   control, `OCR_URL` pointing to that OCR service and `DATABASE_URL` pointing
   to the disposable database. NestJS then binds to `127.0.0.1`.
3. From a terminal on the same machine, send a synthetic document:
   `curl -H "X-EIR-Upload-Token: …" -F "file=@<synthetic.jpg>;type=image/jpeg" -F dataLabel=synthetic http://127.0.0.1:<port>/api/v1/eirs/workflow`.
4. Open `#/eir?tab=live&document=<returned document.id>` in a Vite instance
   whose `VITE_API_BASE_URL` points to that NestJS. The browser only reads.

## Verification on 14/12/2026 (synthetic data only)

Disposable stack: PaddleOCR 3.7.0 (onnxruntime), NestJS, PostGIS 16 database
`*_test`. All inputs come from `tools.synth_eir` (seed 20261114) or committed
synthetic fixtures; the layout is team-designed, not a real port EIR.

- Direct OCR on all 120 generated samples: container number correct 120/120;
  all seven checked fields correct on 48/48 text PDFs, 36/36 scanned PDFs and
  36/36 JPEG images.
- Through NestJS `POST /eirs/workflow`: a JPEG returned 201 in about 0.6 s with
  the seven ground-truth fields; a sample with a wrong ISO 6346 check digit
  returned `ISO6346_CHECK_DIGIT` (blocking, `can_confirm: false`); a blank
  non-EIR JPEG returned only `MISSING_FIELD` errors and confirm was refused
  with 422.
- Guard and validation errors: no or wrong token 401; text renamed `.jpg` 415;
  truncated JPEG 422; declared type mismatch 415; 11 MB file 413; stale confirm
  409.
- Browser: preview, five-stage panel, invalid-file error and saved-record deep
  links worked, with GET requests only, against the disposable stack and the
  demo backend.

## Missing contract before browser upload may be enabled

- An approved operator identity and authentication mechanism for browser
  sessions (P1 F14, group decision; TV5 owns the Backend side).
- An authorization rule saying which roles may upload, confirm and reject.
- An actor/audit contract so confirm/reject record a verified actor instead of
  `unverified`.
- A server capability driven by that mechanism, replacing the fixed
  `eirBrowserMutations: false`.
- The OCR `ocr` extra installed in the OCR runtime used for the demo.

Only after these exist should TV6 add a frontend adapter for
`POST /eirs/workflow` and review actions.
