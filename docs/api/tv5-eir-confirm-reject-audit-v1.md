# TV5 Internal EIR Confirm / Reject and Audit v1

## Purpose and boundary

This document describes the internal F3.6B command service for document-level EIR confirmation, rejection, and audit persistence. It adds no HTTP controller or public history route. It implements the TV5 local MVP baseline in `docs/ba/f3-mvp-contract-v1.md`; it is not production approval and does not change BA requirements.

Mutations are disabled unless `EIR_REVIEW_MUTATIONS_ENABLED=true` and `NODE_ENV` is `development` or `test`. Internal audit readback is a read, not a mutation: it requires `NODE_ENV` `development` or `test` and either `EIR_REVIEW_MUTATIONS_ENABLED=true` or `EIR_BROWSER_READ_ENABLED=true` (the read-only research route, see `tv5-eir-live-read-ui-v1.md`), and otherwise fails closed with `EIR_AUDIT_READ_DISABLED`. Environment validation rejects enabling this flag in production. When enabled, `main.ts` binds the application to loopback. The setting is a local isolation control, not authentication or authorization. No upload token is treated as a user identity.

## Internal command contract

`EirLifecycleService` is exported by `EirPersistenceModule` for internal NestJS use. The command DTOs are TypeScript service inputs; no HTTP route is registered.

### Confirm

`confirm({ documentId, expectedAttemptNumber, expectedSnapshotHash, expectedRevision, pages })`

Each `pages` item contains `pageNumber`, an explicit `editedFields` patch, and optional `eventTimeConfirmed`. The page list must contain every page in the latest extraction exactly once. The service merges only the caller's field patch with the original page fields; it never applies OCR suggestions.

Before any transaction starts, the service validates every page sequentially through `EirReviewValidationService` and the existing `OcrValidationClient`. Every page must return `can_confirm=true` and have no blocking validation error. A supplied event time requires `eventTimeConfirmed=true`. Multiple recognized container IDs in one page or an OCR/validation ambiguity marker fails closed. The `0.3-proposed` contract has no dedicated ambiguity field, so TV3 must define coverage for ambiguity forms that cannot be represented by current page fields/review reasons.

Success returns `documentId`, terminal `status`, `sourceAttemptNumber`, the new `revision`, `occurredAt`, and `actorVerification: "unverified"`. `confirmedFields` is persisted on `PhieuEir` as a versioned document-level JSONB envelope with one entry per page, source attempt, source snapshot hash, candidate fields, and the user's explicit event-time review flag. Original `BanGhiEir.extractedFields` and its confirmation columns are not changed.

### Reject

`reject({ documentId, expectedAttemptNumber, expectedSnapshotHash, expectedRevision, reason })`

The document must still be pending and the supplied reason is trimmed, non-empty, and at most **500 Unicode code points**. This is a documented TV5 technical bound for the internal DTO and database column, not a BA-prescribed value. A successful rejection sets `PhieuEir.status=rejected`, leaves `confirmedAt` and `confirmedFields` null, and appends one audit event.

### Snapshot and revision

`expectedSnapshotHash` is SHA-256 over canonical JSON containing `documentId`, original file `contentSha256`, latest `attemptNumber`, and the complete stored `OcrExtractResponse`. `expectedRevision` is the latest audit revision (`0` before any event). Each successful terminal command appends `revision + 1`. Any changed attempt, OCR snapshot, revision, or terminal status returns an explicit conflict; a terminal command is never treated as an idempotent success.

## Lifecycle and audit representation

Only `pending -> confirmed` and `pending -> rejected` are supported. `confirmed` and `rejected` are terminal. Confirm/reject after a terminal transition, a repeated command, a stale snapshot, and a concurrent conflicting command fail explicitly.

The additive Prisma migration adds nullable document-level `PhieuEir.confirmedFields` and `EirReviewAudit`. Audit rows store document UUID, event type, database timestamp, source OCR attempt, monotonically increasing per-document revision, resulting status, optional rejection reason, safe context, optional actor ID, actor-verification state, and actor source. The application repository only creates audit events and reads them in revision order; OCR attempts remain separate rows in `BanGhiEir`.

No authenticated actor is available in this local MVP, so events store `actorId=NULL`, `actorVerification=unverified`, and `actorSource=local_demo`. A development token is never promoted to reviewer identity. Audit context contains only schema/version, page counts, and the source snapshot hash; candidate field values and OCR payloads are not copied into audit context or logs.

## Transaction and concurrency behavior

No database transaction is held while Python OCR validation runs. After all pages validate, the repository opens a PostgreSQL `Serializable` transaction, locks the `phieu_eir` row `FOR UPDATE`, then rechecks pending status, latest attempt, canonical snapshot hash, and current audit revision. It atomically writes confirmed fields (for confirmation), terminal document status/timestamp, and one audit event. Rejection uses the same lock/recheck path. Unique `(document_id, revision)` and conditional pending-state update are final consistency boundaries. `P2002`/`P2034` lifecycle conflicts map to a safe conflict response; this transaction does not retry the OCR request.

Any failure during the transaction rolls back status, confirmed payload, timestamp, and audit together. There is no service operation for updating or deleting audit rows.

## Safe errors

The internal service uses stable error codes including `EIR_DOCUMENT_NOT_FOUND`, `EIR_DOCUMENT_NOT_PENDING`, `EIR_REVIEW_SNAPSHOT_STALE`, `EIR_REVIEW_CONFLICT`, `EIR_CONFIRMATION_PAGES_INCOMPLETE`, `EIR_VALIDATION_BLOCKED`, `EIR_EVENT_TIME_REVIEW_REQUIRED`, `EIR_MULTI_CONTAINER_AMBIGUOUS`, `EIR_REJECTION_REASON_INVALID`, `EIR_REVIEW_MUTATIONS_DISABLED`, and `EIR_AUDIT_READ_DISABLED`. OCR timeout/unavailability/protocol errors are mapped to safe generic messages without OCR payloads or upstream bodies.

## Migration and test instructions

The migration `20261210000000_eir_review_confirmation_audit` is additive: it adds a nullable JSONB column, enums, an audit table, constraints, and indexes. It does not rewrite or delete existing EIR rows. Before use, deploy the full chain only to an isolated database whose name ends in `_test`.

Example against an isolated local PostGIS instance (replace values with that test instance's credentials):

```sh
cd apps/backend
export EIR_PERSISTENCE_TEST_DATABASE_URL='postgresql://eir_test:local_test_password@127.0.0.1:55432/bargelink_eir_confirm_test?schema=public'
export EIR_PERSISTENCE_TEST_REQUIRED=1
export DATABASE_URL="$EIR_PERSISTENCE_TEST_DATABASE_URL"
npx prisma migrate deploy
npx prisma validate
npx prisma generate
npm test -- --runTestsByPath src/eir-persistence/eir-persistence.integration.spec.ts --runInBand
```

The integration suite refuses non-loopback databases and names not ending in `_test`; it verifies database identity before creating synthetic records and cleans up only its own document IDs. The PostgreSQL test uses a synthetic OCR fixture and a validation stub so it verifies persistence/transaction behavior independently from Python availability. The existing opt-in F3.1/F3.2 real OCR HTTP tests remain separate.

## Remaining dependencies

- No Frontend confirm/reject or audit-history screen/API is included.
- No production authentication, authorization, ownership, or trustworthy actor identity is implemented.
- F3.7 must define how an authorized reviewer obtains and submits current snapshot/revision data and handles conflicts.
- TV3 must define an explicit multi-container ambiguity signal and confirm `event_time_confirmed` semantics for all supported EIR types.
- Formal cross-team approval, production document storage/retention, and audit retention/access policy remain outside this TV5 local-demo implementation.
