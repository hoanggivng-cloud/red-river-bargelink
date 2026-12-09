# TV5 internal OCR extraction integration v1

Status: **TV5 integration contract and implementation boundary**. This document records TV5's NestJS integration decisions. It does not claim formal approval by TV3 or TV4/BA and does not change Python's `0.3-proposed` version.

## Verified Python behavior

The implementation evidence is the current repository source at this revision:

- `services/ocr/src/bargelink_ocr/app.py`: `POST /v1/extract` accepts multipart fields `file` and required `file_id`; the handler reads a bounded upload and calls `process` synchronously.
- `services/ocr/src/bargelink_ocr/schemas.py`: `CONTRACT_VERSION = "0.3-proposed"`; `ExtractResponse`, `EirRecord`, and `ExtractedFields` define the response shape. Models reject unknown fields. Records are pending, include review metadata, and expose `can_confirm`.
- `services/ocr/src/bargelink_ocr/pipeline.py`: response contains SHA-256 of the uploaded bytes, one record per page, and extraction timing. It does not write EIR records to a database.
- `services/ocr/src/bargelink_ocr/errors.py`: current expected errors are 400 `UNSUPPORTED_MEDIA_TYPE`, 413 `FILE_TOO_LARGE` or `TOO_MANY_PAGES`, 422 `UNREADABLE_DOCUMENT` or `INVALID_REQUEST`, and 503 `OCR_ENGINE_UNAVAILABLE`; error bodies are `{code, message}`.
- `services/ocr/src/bargelink_ocr/limits.py`: current limits are 10 MiB, 10 PDF pages and 25 MP per image.

The NestJS client supports the exact `ExtractResponse` shape and version currently returned by Python. It validates all required nested fields, rejects unknown/missing fields, verifies the echoed `file_id` and SHA-256, verifies sequential page records, and preserves `validation_errors`, `suggestions`, `needs_review_fields`, `review_required`, `review_reasons`, and `masked_image`. It rejects any record not `pending` or with `can_confirm=true`.

## TV5 integration decisions

- Only NestJS calls Python. The internal client sends one `POST {OCR_URL}/v1/extract` request with multipart `file` and server-generated UUID `file_id`.
- NestJS sends bytes as `application/octet-stream` with a fixed filename; OCR detects type from content. User-supplied filenames are not forwarded.
- The NestJS client does not retry extraction automatically.
- Known Python HTTP errors are mapped to stable `OcrExtractionError` codes. Network, timeout, malformed JSON/shape, unknown code and unsupported response version are normalized separately. Upstream messages and response bodies are not copied into thrown error messages.
- OCR output remains a proposal. The client rejects `can_confirm=true`; confirmation belongs to a later Backend workflow after a human review.
- This milestone adds no public EIR route, EIR persistence, Prisma migration, auth policy, or shipment association.
- The transport does not log upload bytes, filename, OCR response or Python error body.
- Backend's existing `LoggingInterceptor` records only HTTP method, path and elapsed time; the adapter adds no payload logging.

### Error mapping

| Python response/failure | NestJS code |
|---|---|
| 400 `UNSUPPORTED_MEDIA_TYPE` | `OCR_UNSUPPORTED_MEDIA_TYPE` |
| 413 `FILE_TOO_LARGE` | `OCR_FILE_TOO_LARGE` |
| 413 `TOO_MANY_PAGES` | `OCR_TOO_MANY_PAGES` |
| 422 `UNREADABLE_DOCUMENT` | `OCR_UNREADABLE_DOCUMENT` |
| 422 `INVALID_REQUEST` | `OCR_INVALID_REQUEST` |
| 503 `OCR_ENGINE_UNAVAILABLE` | `OCR_ENGINE_UNAVAILABLE` |
| Unexpected known/unknown status or code | `OCR_UPSTREAM_ERROR` or `OCR_MALFORMED_RESPONSE` |
| Caller timeout | `OCR_TIMEOUT` |
| Connection/DNS failure | `OCR_NETWORK_ERROR` |

Errors carry a stable code and optional upstream status, but never the upstream message/body.

## Provisional operational setting

`OCR_EXTRACT_TIMEOUT_MS` is separate from `OCR_TIMEOUT_MS` (health ping), defaults to **30000 ms**, and is provisionally bounded to 1–300000 ms. This is a configurable operational default for the synchronous extraction call, not a BA-approved latency target. The OCR route can continue its current page computation after the caller times out; automatic retries are disabled to avoid duplicate work.

## Cross-team decisions still pending

- TV3/TV5/BA still need to reconcile the proposed Python contract with Frontend types and agree when to version/freeze it. This adapter pins the currently verified Python behavior without changing that version.
- At the time of this integration milestone, OQ-17 was pending. The 2026-12-10 `docs/ba/f3-mvp-contract-v1.md` resolves it only for the isolated local MVP boundary; production authentication/authorization, roles and mutation permissions remain pending. This internal client does not make an EIR upload route safe to expose.
- EIR storage/retention, deduplication by document hash, page/attempt persistence, shipment association, review-reason persistence, timeout/retry lifecycle and PII treatment for the Backend-held original file remain outside this milestone.
- OpenAPI currently identifies itself as version `0.1.0` and does not list all runtime Python error statuses. Tests assert the implemented runtime behavior, not formal TV3/BA approval.

## Verification

Unit/contract tests:

```sh
cd apps/backend
npm test -- --runInBand integrations/ocr-extraction.client.spec.ts config/environment.spec.ts
```

Opt-in real HTTP test with the OCR service available at `OCR_URL` (default `http://localhost:8002`). Start the service in `services/ocr` using the README instructions, then run:

```sh
cd apps/backend
OCR_EXTRACT_INTEGRATION_TEST=1 npm test -- --runInBand integrations/ocr-extraction.client.integration.spec.ts
```

The test uses `services/ocr/tests/fixtures/icd_valid_barge.pdf`, a synthetic fixture. It requires no database and is not enabled in CI by this change.
