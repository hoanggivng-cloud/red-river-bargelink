# TV5 Internal EIR Review and Validation Foundation v1

## Purpose and scope

This module provides an internal NestJS entry point for reading pending EIR extraction history and validating an edited page-level candidate through the existing `OcrValidationClient`. It adds no HTTP controller, database write, reviewer identity, confirmation, or rejection behavior.

## Internal service contract

`EirReviewValidationService.loadPendingHistory({ documentId })` returns the persisted pending document's complete attempt history in attempt order. Each attempt retains its original validated OCR response and all page-level evidence.

`EirReviewValidationService.validateCandidate(input)` accepts:

```ts
{
  documentId: string;
  expectedAttemptNumber: number;
  expectedContentSha256: string;
  pageNumber: number;
  editedFields: Partial<OcrExtractedFields>;
  eventTimeConfirmed?: boolean;
}
```

The attempt number and SHA-256 identify the latest OCR snapshot shown to the caller. The page number selects one page while preserving its provenance. Candidate fields are formed by applying only the supplied field patch to that page's original `extracted_fields`. If present, `eventTimeConfirmed` is passed as `event_time_confirmed`; it is never inferred.

The result keeps `originalRecord`, `editedFields`, `candidateFields`, the selected snapshot, and the Python validation response in separate properties. Validation errors, suggestions, `review_required`, `review_reasons`, and `can_confirm` are passed through. `can_confirm: true` is validation output only and does not change EIR state.

## Stale snapshot handling

The service requires the expected attempt and hash to match the latest pending attempt before calling OCR. It reads history again after validation and rejects the result with `EIR_REVIEW_SNAPSHOT_STALE` if the document is no longer pending, a newer attempt exists, or the current snapshot differs. It does not retry the Python request. This is optimistic protection for an internal validation request; it is not persisted draft revision control and does not establish user/session ownership.

## Persistence decision

Review drafts are intentionally not persisted in this milestone. `BanGhiEir.extractedFields` stores the immutable, versioned F3.5 OCR attempt envelope. `confirmedFields` is reserved for confirmed business data. Reusing either field for edited candidates would overwrite OCR evidence or assign draft data confirmed-data semantics. The current Prisma schema has no separate review-draft model, candidate JSON, validation-result snapshot, or revision token. No migration is added.

Before persisting drafts, TV4/TV5 must agree on the draft lifecycle and contract. The schema decision must provide a distinct representation linked to the document, source attempt and page, with edited candidate, validation response, optimistic revision, and any retention/audit needs. Reviewer identity/authorization remains blocked on OQ-17 and is not invented here.

## Safety boundaries

- No public route is registered.
- No authentication or reviewer identity is asserted.
- The service only reads EIR persistence and calls the existing validation adapter.
- Original extraction attempts are never modified.
- No EIR status, `confirmedFields`, `confirmedAt`, or `confirmedBy` value is written.
- No OCR suggestion is applied automatically.
- No shipment matching or business approval is performed.
- The OCR client remains responsible for strict Python request/response contract validation and normalized upstream errors.

## Test coverage

Unit tests cover page selection, candidate patch validation, preservation of source evidence and validation metadata, `can_confirm` passthrough, missing documents, and stale snapshots before/after an OCR call. The opt-in PostgreSQL persistence suite adds database-backed checks that candidate validation leaves the stored attempt unchanged and detects a concurrent appended attempt. Enable it only with the repository's isolated `_test` PostgreSQL/PostGIS database variables documented in `tv5-eir-persistence-history-v1.md`.

## BA status and F3.6B decisions

BA `FR-F3-06` remains `DRAFT; TBD_CONTRACT`. The BA describes edited-field revalidation before a user confirmation/rejection operation and preserving the distinction between extracted and confirmed values, but does not approve the public endpoint, draft lifecycle, reviewer identity, persistence, or authorization contract. OQ-17 remains `PENDING_APPROVAL`. Confirmation/rejection, production access, persistent review drafts, audit/retention, and shipment matching are outside this internal foundation.
