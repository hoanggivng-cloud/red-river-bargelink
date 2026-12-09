# TV5 Controlled EIR Upload and Extraction v1

Status: development/test integration boundary only. It is not an authenticated
production API and does not implement EIR persistence or confirmation.

## Endpoint

`POST /api/v1/eirs/extract`

Request content type: `multipart/form-data`

Required parts:

| Name | Type | Rule |
|---|---|---|
| `file` | binary | One PDF, JPEG, or PNG; maximum 10 MiB |

The file part's declared MIME type must agree with its content signature. PDF
header/EOF and PNG/JPEG structure are checked before extraction. Python OCR
performs full document parsing and rejects unreadable/corrupt documents. The
original filename is neither used as identity nor forwarded to Python.

Required request header: `X-EIR-Upload-Token`, equal to the local
`EIR_UPLOAD_DEV_TOKEN` value. The development token is a local isolation guard,
not a user identity, role, or production authentication system.

Success is HTTP 200 with Python's existing ExtractResponse `0.3-proposed`
shape, including `file_id`, `content_sha256`, extraction metadata and per-record
review metadata. `file_id` is generated server-side by `OcrExtractionClient`.
All returned extraction records must have `status: "pending"` and
`can_confirm: false`; an unexpected confirmable response is rejected.

Common failures:

| Status | Code | Meaning |
|---|---|---|
| 400 | `EIR_FILE_REQUIRED` | No `file` part was supplied |
| 401 | `EIR_UPLOAD_TOKEN_REQUIRED` | Missing or invalid local development token |
| 404 | `Not Found` | Upload integration is disabled |
| 413 | Request Error / `EIR_FILE_TOO_LARGE` | Multipart or validated file exceeds 10 MiB |
| 415 | `EIR_DOCUMENT_UNSUPPORTED` / `EIR_MEDIA_TYPE_MISMATCH` | Unsupported or mismatched file content |
| 422 | `EIR_DOCUMENT_MALFORMED` / OCR unreadable document / page limit | File structure or OCR parsing failed |
| 502 | OCR protocol/upstream error | OCR returned an invalid response |
| 503 | `EIR_UPLOAD_BUSY` / OCR unavailable | Two extraction slots are occupied or OCR is unavailable |
| 504 | `OCR_TIMEOUT` | Extraction exceeded `OCR_EXTRACT_TIMEOUT_MS` |

Errors use the existing global `HttpExceptionFilter` envelope. Upstream bodies,
uploaded bytes and original filenames are not included in logs or error text.

## Isolation and deployment restrictions

- `EIR_UPLOAD_ENABLED` defaults to `false`; the route returns 404 while disabled.
- Enabling it requires explicit `NODE_ENV=development` or `NODE_ENV=test` and an
  `EIR_UPLOAD_DEV_TOKEN` of at least 32 bytes. Production configuration rejects
  the enabled flag during startup.
- When enabled, Nest binds the entire Backend process to `127.0.0.1`. Do not
  expose it through a reverse proxy, tunnel, public port mapping or shared
  development host. CORS is not access control; the token is required even for
  loopback requests.
- Multer uses in-memory storage, accepts one file only, and caps file bytes at
  Python's 10 MiB limit. An admission guard allows at most two concurrent OCR
  uploads and releases the slot when the response finishes or closes.
- The endpoint does not write to PostgreSQL, create EIR records, persist raw
  documents, retry extraction, confirm/reject records or associate shipments.
- Image/PDF scan OCR needs the optional Python OCR model extra. The automated
  real HTTP fixture is a synthetic text PDF and does not exercise that model.

Example local setup (keep the generated token outside source control):

```sh
export NODE_ENV=development
export EIR_UPLOAD_ENABLED=true
export EIR_UPLOAD_DEV_TOKEN="$(openssl rand -hex 32)"
cd apps/backend
npm run start:dev
```

The Backend listens on `127.0.0.1` when the route is enabled. In another local
terminal, with the same token value available:

```sh
curl --fail-with-body \
  -H "X-EIR-Upload-Token: ${EIR_UPLOAD_DEV_TOKEN}" \
  -F "file=@../../services/ocr/tests/fixtures/icd_valid_barge.pdf;type=application/pdf" \
  http://127.0.0.1:3000/api/v1/eirs/extract
```

## Automated tests

Mocked unit/controller tests:

```sh
cd apps/backend
npm test -- --runInBand eir-upload config/environment.spec.ts config/listen-host.spec.ts
```

With Python OCR running locally at `OCR_URL` (default `http://localhost:8002`),
run the opt-in Nest controller → OCR real HTTP test:

```sh
EIR_UPLOAD_OCR_INTEGRATION_TEST=1 npm test -- --runInBand eir-upload/eir-upload.controller.spec.ts
```

For the base OCR text-PDF path, a local service can be started without loading
Paddle models:

```sh
cd services/ocr
python3.11 -m venv .venv
.venv/bin/pip install -e .
BARGELINK_OCR_WARMUP=0 .venv/bin/python -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002
```

## Ownership and pending decisions

The Backend owns the controlled upload boundary and calls the existing Python
adapter through `OcrExtractionClient`. The Python service validates document
parsing and returns suggestions; NestJS preserves those values for a human
review workflow that is not implemented here. At the time of this milestone,
BA OQ-17 was unresolved. This local-only boundary grants no user identity or
production authorization.

**Status clarification (2026-12-10):** `docs/ba/f3-mvp-contract-v1.md` records
OQ-17 as resolved only for the isolated local MVP boundary. This upload API
remains disabled by default and is not approved for public or production use;
production authentication/authorization remains pending.
TV3/TV4/group approval is still required before any authenticated public EIR
workflow, persistence, lifecycle or shipment association is added.
