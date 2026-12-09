# TV5 EIR Pending Persistence and Extraction History v1

## Purpose and scope

This internal foundation persists server-validated EIR upload metadata and the matching pending OCR extraction result. It adds no HTTP route and does not change the F3.4 upload endpoint behavior. Human review, confirmation, rejection, production upload access, raw-file storage and retention policy remain out of scope.

## Prisma mapping

- `PhieuEir` maps to `phieu_eir`; its UUID `id` is the document identity.
- `BanGhiEir` maps to `ban_ghi_eir`; each row is one immutable extraction attempt.
- `BanGhiEir.extractedFields` maps to JSONB `du_lieu_trich_xuat` and stores the versioned envelope below. `confidenceByField` and `validationErrors` retain their existing meanings and are left null because those values vary per OCR page and are preserved in the envelope.
- Existing optional `PhieuEir.shipmentId` foreign key remains optional and is only set by trusted internal callers.

## `storageKey` and document metadata

`PhieuEir.storageKey` means the key of a real persisted raw-file object. Metadata-only records use SQL `NULL`; no placeholder path is generated. The existing unique index `phieu_eir_storage_key_key` remains, and PostgreSQL allows multiple null values in that unique index. Existing non-null values are untouched by the additive migration.

The service derives byte length, MIME type (after F3.4 content validation), filename metadata and lowercase SHA-256 from the server-side upload buffer. It checks the OCR `content_sha256` against the computed hash before writing. Bytes are never sent to Prisma. SHA-256 is not unique and does not deduplicate documents.

## Pending OCR representation

Each `extractedFields` JSONB value has this internal envelope:

```json
{
  "schema": "tv5.eir-extraction-attempt.v1",
  "documentId": "<PhieuEir UUID>",
  "attemptNumber": 1,
  "contentSha256": "<lowercase SHA-256>",
  "ocrResponse": { "contract_version": "0.3-proposed", "records": [] }
}
```

The full validated Python response is retained under `ocrResponse`, including every page in order, extracted fields, per-field confidence, validation errors, suggestions, review flags/reasons, source page, engine/provider version, timings, and masked-image value. Write validation uses the strict F3.1 response validator and checks the input hash. Readback validates the envelope identity, hash, version and OCR response again. No page flattening or OCR-response rewriting occurs.

The document and attempt are always created pending. The existing `confirmedFields`, `confirmedAt` and `confirmedBy` columns remain null. OCR suggestions and shipment text are not applied or approved. The JSON records must have `status: pending` and `can_confirm: false` per the extraction contract.

## Attempt history and transactions

`createPending` creates the document and attempt 1 in one Prisma transaction. `appendPendingAttempt(documentId, result)` appends `MAX(attemptNumber)+1` for that document and never updates older rows. Appends use PostgreSQL Serializable transactions and bounded retries for Prisma serialization/unique conflicts; OCR is not called or retried by this service. The database unique constraint `ban_ghi_eir_phieu_lan_thu_key` is the final attempt identity boundary.

Concurrent append operations receive distinct numbers or fail after bounded database retries. Explicit repeated uploads with identical bytes create distinct document UUIDs. Request idempotency, content duplicate detection, and attempt identity are separate concerns; no exactly-once semantics or business duplicate policy is implemented.

## Internal service entry point

`EirPersistenceService.createPending` accepts a validated in-process `Express.Multer.File`, an `OcrExtractResponse`, an internal `DataLabel`, and optional shipment UUID. `appendPendingAttempt`, `readPending`, and `readHistory` are injectable internal application methods exported by `EirPersistenceModule`; there is no controller. A missing shipment foreign key fails the transaction and is surfaced as a safe `EIR_SHIPMENT_NOT_FOUND` error.

F3.4 does not call persistence. Its upload remains disabled by default and restricted to the existing development/test guard. No database write or raw-file persistence was added to that route.

## Migration and rollback

Migration `20261209000000_eir_metadata_storage_key_nullable` alters only `phieu_eir.storage_key` to drop `NOT NULL`. It does not drop the existing unique index, rewrite rows, or add a global SHA constraint. After the migration, rollback to a non-nullable column is safe only after every null-key metadata row has been handled according to a separately approved storage policy; do not fabricate keys as a rollback shortcut.

## PostgreSQL integration tests

Set `EIR_PERSISTENCE_TEST_DATABASE_URL` to an isolated loopback PostgreSQL/PostGIS database whose name ends in `_test`. The suite refuses any other host/name and cleans only UUIDs created by the test. Apply migrations first:

```sh
cd apps/backend
DATABASE_URL="$EIR_PERSISTENCE_TEST_DATABASE_URL" npx prisma migrate deploy
DATABASE_URL="$EIR_PERSISTENCE_TEST_DATABASE_URL" npx prisma generate
EIR_PERSISTENCE_TEST_REQUIRED=1 EIR_PERSISTENCE_TEST_DATABASE_URL="$EIR_PERSISTENCE_TEST_DATABASE_URL" npm test -- --runInBand eir-persistence.integration.spec.ts
```

The suite verifies the connected database name/user/loopback address and PostGIS extension, deployed column/index, migration SQL against an isolated temporary probe containing an existing non-null key, pending readback and all-page preservation, concurrent append, repeated hashes, FK and attempt-write rollback, and missing-document readback. CI enables `EIR_PERSISTENCE_TEST_REQUIRED=1` in its isolated PostGIS job so a missing test URL fails instead of skipping. That job applies the complete migration chain to a fresh database and separately applies the pre-F3.5 migration chain, seeds a synthetic legacy EIR with a non-null key, applies F3.5, and verifies the key/data and uniqueness behavior. Without the opt-in database URL the local PostgreSQL suite is skipped and is not considered verification.

## Remaining decisions for F3.6

- Human review, correction, confirmation and rejection lifecycle.
- Authentication, authorization and production access boundaries (including BA OQ-17).
- Raw document storage, retention, deletion and access audit policy.
- Shipment matching/approval rules.
- Business duplicate detection and request idempotency policy.
- Whether the provisional internal JSON envelope should become a cross-team contract.
