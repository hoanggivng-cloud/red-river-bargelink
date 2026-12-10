# TV5 EIR Workflow API v1 — local MVP

## Status and security boundary

This API is an isolated local MVP integration surface. It is not user authentication, authorization, production approval, or a browser-ready API. The development token is an operator-held local guard and must never be embedded in Vite, exposed to browser code, or treated as reviewer identity. Do not place the service behind a proxy, tunnel, shared host, or public listener.

Every route is hidden (`404`) unless `NODE_ENV` is `development` or `test`, `EIR_UPLOAD_ENABLED=true`, and `EIR_REVIEW_MUTATIONS_ENABLED=true`. Requests must arrive over a loopback socket and include the configured `X-EIR-Upload-Token`. The token must be at least 32 bytes. The application already binds to `127.0.0.1` when either EIR gate is enabled. CORS is not the access control. The API is therefore usable by a local integration harness/operator, but the token must not be sent to a browser. Production remains disabled and configuration rejects enabling review mutations or upload there.

Local configuration:

```dotenv
NODE_ENV=development
EIR_UPLOAD_ENABLED=true
EIR_REVIEW_MUTATIONS_ENABLED=true
EIR_UPLOAD_DEV_TOKEN=<operator-generated-random-value-at-least-32-bytes>
```

Keep the token in a local environment file excluded from version control. Start the Backend directly on loopback and use a local HTTP client. The API does not accept or derive user/reviewer identity.

## Routes

All routes are under `/api/v1/eirs/workflow` and require the local guard above.

| Method and path | Behavior | Status |
|---|---|---|
| `POST /` | Multipart upload, OCR extraction, then atomic pending document + first attempt persistence | `201` |
| `GET /:documentId` | Document metadata, ordered original OCR attempts/pages, current pending snapshot, and append-only audit | `200` |
| `POST /:documentId/validate` | Validate one edited page candidate through existing `OcrValidationClient` | `200` |
| `POST /:documentId/confirm` | Revalidate all pages and atomically confirm document + audit | `200` |
| `POST /:documentId/reject` | Reject a pending document and append audit | `200` |

Errors use the existing Backend HTTP exception envelope. Guard responses are `404` when disabled/outside the boundary, `401` for a missing/invalid token, and `503` when the local concurrent-request capacity is exhausted. Existing services map invalid input to `400`, missing documents to `404`, stale/terminal state to `409`, validation-blocked candidates to `422`, OCR timeout to `504`, and OCR upstream failures to `502`/`503`.

### Upload and persist

`POST /api/v1/eirs/workflow` uses `multipart/form-data`:

- Required `file`: one PDF, JPEG, or PNG; maximum 10 MiB; file content is checked by the existing upload service.
- Required `dataLabel`: one of the Prisma `DataLabel` values (`real`, `estimated`, `synthetic`). The caller must choose the source label explicitly.
- Optional `shipmentId`: UUID selected explicitly by the caller; the database validates the foreign key. OCR text is never used to match a shipment.

The Backend extracts once, validates the OCR response against the uploaded bytes, and creates `PhieuEir` plus attempt 1 in one database transaction. It returns `document`, `attemptNumber`, the pending-only `ocrResult`, and a review `snapshot`. `storageKey` remains null; raw bytes exist only in bounded request memory and are not logged or persisted. A database failure does not trigger an OCR retry. Repeated explicit uploads may create distinct documents even when SHA-256 matches; no exactly-once guarantee is claimed.

### Readback

`GET /:documentId` returns:

```json
{
  "document": {
    "id": "<uuid>", "shipmentId": null, "originalFilename": "eir.pdf",
    "mimeType": "application/pdf", "fileSizeBytes": "1234",
    "sha256": "<sha256>", "status": "pending", "dataLabel": "synthetic",
    "uploadedAt": "<UTC ISO-8601>", "confirmedAt": null, "confirmedFields": null
  },
  "attempts": [{ "attemptNumber": 1, "ocrResult": { "contract_version": "0.3-proposed", "records": [] } }],
  "snapshot": { "latestAttemptNumber": 1, "reviewRevision": 0, "snapshotHash": "<sha256>" },
  "audit": []
}
```

`attempts` preserve the original, page-scoped OCR records and are ordered by `attemptNumber`. `snapshot` is present only while pending. `fileSizeBytes` is serialized as a decimal string to avoid JSON BigInt loss. Audit responses omit internal `safeContext` and actor ID; local events remain unattributed/unverified.

### Candidate validation

`POST /:documentId/validate` accepts JSON:

```json
{
  "expectedAttemptNumber": 1,
  "expectedContentSha256": "<sha256>",
  "pageNumber": 1,
  "editedFields": { "container_number": "CSQU3054383" },
  "eventTimeConfirmed": true
}
```

`eventTimeConfirmed` is optional and only records the explicit human review signal required by the existing lifecycle service. The response separates the current `snapshot`, `originalRecord`, `editedFields`, merged `candidateFields`, and full OCR `validation` including `validation_errors`, `suggestions`, review metadata and `can_confirm`. Validation never persists or confirms the candidate. Suggestions remain advisory.

### Confirm and reject

Both commands include current snapshot concurrency values and never accept client-supplied actor identity.

`POST /:documentId/confirm`:

```json
{
  "expectedAttemptNumber": 1,
  "expectedSnapshotHash": "<sha256>",
  "expectedRevision": 0,
  "pages": [{ "pageNumber": 1, "editedFields": { "container_number": "CSQU3054383" } }]
}
```

The service revalidates every page before its transaction. All source pages must be represented exactly once; every result must allow confirmation and contain no blocking validation errors. It fails closed for detected multi-container ambiguity and requires explicit event-time review where event time is present. The PostgreSQL transaction rechecks pending status, latest attempt, snapshot and revision, then writes document-level `confirmedFields`, terminal status, timestamp and one audit event atomically. Original OCR attempts are never overwritten.

`POST /:documentId/reject`:

```json
{
  "expectedAttemptNumber": 1,
  "expectedSnapshotHash": "<sha256>",
  "expectedRevision": 0,
  "reason": "Synthetic document is unreadable"
}
```

`reason` must be non-empty after trimming and at most 500 Unicode code points (TV5 technical bound). Only pending documents can transition. Confirmed and rejected are terminal. Stale or competing transitions return conflict; no partial page confirmation or second terminal audit event survives a rollback.

## Integration testing

Run the Backend unit/HTTP tests with `npm test -- --runInBand`. The opt-in PostgreSQL suite is in `src/eir-persistence/eir-persistence.integration.spec.ts` and requires an isolated loopback PostgreSQL/PostGIS database whose name ends in `_test`, with the repository migration chain already applied:

```sh
EIR_PERSISTENCE_TEST_DATABASE_URL='postgresql://<test-user>:<password>@127.0.0.1:<port>/<database>_test?schema=public' \
EIR_PERSISTENCE_TEST_REQUIRED=1 \
npm test -- --runInBand src/eir-persistence/eir-persistence.integration.spec.ts
```

The database suite uses synthetic PNG/OCR fixtures and a validation stub; it verifies real Prisma persistence, ordered multi-page readback, lifecycle, history, conflict and rollback behavior. It does not prove a live Python OCR exchange. Live OCR extraction remains covered by the separate opt-in F3.4 integration test (`EIR_UPLOAD_OCR_INTEGRATION_TEST=1`) when the local Python OCR service and synthetic fixture are available.

## TV6 integration blocker

TV6 must not call these routes from browser code while the only credential is an operator-held development token. No static Vite secret, token forwarding, CORS workaround, or fabricated user identity is acceptable. A browser workflow requires an approved identity/authentication and authorization mechanism plus an actor/audit contract; those production decisions are outside this PR. Until then, use a local test harness or operator-side HTTP client only.
