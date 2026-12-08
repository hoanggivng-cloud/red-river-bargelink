# TV5 Internal OCR Validation Adapter v1

Status: TV5 internal integration contract for the implemented Python OCR
`0.3-proposed` behavior. This document does not claim formal approval by TV3 or
BA and does not create a public EIR API.

## Verified Python behavior

Python implements synchronous `POST /v1/validate` with `Content-Type:
application/json`. `ValidateRequest` requires `extracted_fields`; fields in that
object are nullable and default to `null`, while `event_time_confirmed`
defaults to `false`. Unknown fields are forbidden. The `ValidateResponse`
contains `contract_version`, `validation_errors`, `suggestions`,
`review_required`, `review_reasons`, and `can_confirm`. A successful validation
may return `can_confirm: true` when supplied fields pass validation and the
caller explicitly marks the event time confirmed. Suggestions are hints and
are not applied by Python. The endpoint computes from the request and does not
persist EIR records.

Python's structured error responses use `{ "code": string, "message": string
}`. Implemented error codes include HTTP 400 `UNSUPPORTED_MEDIA_TYPE`, HTTP 413
`FILE_TOO_LARGE` / `TOO_MANY_PAGES`, HTTP 422 `INVALID_REQUEST` /
`UNREADABLE_DOCUMENT`, and HTTP 503 `OCR_ENGINE_UNAVAILABLE`. Some do not
normally apply to JSON validation requests; the adapter still normalizes the
known Python error codes if returned. FastAPI input validation can also return
a framework-shaped 422 body; TV5 treats an unrecognized body as a malformed
upstream response.

Evidence: `services/ocr/src/bargelink_ocr/app.py` (`validate`),
`services/ocr/src/bargelink_ocr/schemas.py` (`ValidateRequest`,
`ValidateResponse`, `ExtractedFields`, `FieldError`, `Suggestion`),
`services/ocr/src/bargelink_ocr/validation.py` (`validate_fields`),
`services/ocr/tests/test_api_validate.py`,
`services/ocr/tests/test_review_gating.py`, and
`services/ocr/contract/openapi.json`.

## TV5 integration decisions

- `OcrValidationClient` is an injectable internal NestJS provider exported from
  `IntegrationsModule`; no controller exposes it publicly.
- TV5 validates request fields against the Python schema before sending and
  validates exact response shape and `contract_version: "0.3-proposed"`.
- TV5 preserves the upstream validation errors, suggestions, review flags,
  review reasons, and `can_confirm` value. Unlike extraction responses, a
  validation response with `can_confirm: true` is accepted.
- The adapter sends one JSON request, has no automatic retries, and normalizes
  upstream errors, timeout, network failure, and malformed responses. Error
  messages are static and do not include request values or response bodies.
- The adapter does not persist documents/results, confirm or reject records,
  match shipments, or expose a public endpoint.

## Provisional operational setting

The adapter uses existing `OCR_URL` and `OCR_TIMEOUT_MS` settings. The current
`OCR_TIMEOUT_MS` default is 3000 ms; it is reused for this short validation
request. Extraction continues to use its separate `OCR_EXTRACT_TIMEOUT_MS`.
Operators may need to adjust the validation timeout after deployment
measurements; no performance SLO is asserted here.

## Opt-in real HTTP test

With a compatible Python OCR service listening at `OCR_URL` (default
`http://localhost:8002`), run from `apps/backend`:

```sh
OCR_VALIDATE_INTEGRATION_TEST=1 npm test -- --runInBand integrations/ocr-validation.client.integration.spec.ts
OCR_EXTRACT_INTEGRATION_TEST=1 npm test -- --runInBand integrations/ocr-extraction.client.integration.spec.ts
```

Both tests use synthetic EIR data/documents and do not require PostgreSQL. They
are opt-in; the normal Jest command skips them unless their respective
environment flags are set. The validation test checks the response's boolean
`can_confirm` and expects `true` for the synthetic container included in the
checked-in `services/ocr/fixtures/planned_containers.json`; use the service's
default plan-file configuration when reproducing this assertion.

## Pending cross-team decisions

This internal adapter does not settle formal contract approval, EIR lifecycle
and persistence, retention of uploaded documents, shipment matching, user
identity/authentication, or the rules governing who may confirm an EIR. These
remain with the relevant TV3/TV4/group owners before any public review or
mutation endpoint is designed.
