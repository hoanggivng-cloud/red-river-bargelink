import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  OcrExtractRecord,
  OcrExtractedFields,
} from '../integrations/ocr-extraction.client';
import {
  OcrValidationError,
  OcrValidationClient,
  validateOcrValidationRequest,
  type OcrValidationFields,
  type OcrValidationResponse,
} from '../integrations/ocr-validation.client';
import { eirSnapshotHash } from './eir-review-snapshot';
import { EirPersistenceService } from './eir-persistence.service';
import type { PendingEirReadback } from './eir-persistence.types';

export interface LoadEirReviewInput {
  documentId: string;
}

export interface ValidateEirReviewCandidateInput {
  documentId: string;
  expectedAttemptNumber: number;
  expectedContentSha256: string;
  pageNumber: number;
  editedFields: OcrValidationFields;
  eventTimeConfirmed?: boolean;
}

export interface EirReviewSnapshot {
  documentId: string;
  contentSha256: string;
  latestAttemptNumber: number;
  pageNumbers: number[];
  reviewRevision: number;
  snapshotHash: string;
}

export interface EirReviewHistory {
  snapshot: EirReviewSnapshot;
  attempts: PendingEirReadback[];
}

export interface EirReviewCandidateValidation {
  snapshot: EirReviewSnapshot;
  pageNumber: number;
  originalRecord: OcrExtractRecord;
  editedFields: OcrValidationFields;
  candidateFields: OcrExtractedFields;
  validation: OcrValidationResponse;
}

const INPUT_KEYS = new Set([
  'documentId',
  'expectedAttemptNumber',
  'expectedContentSha256',
  'pageNumber',
  'editedFields',
  'eventTimeConfirmed',
]);
const SHA256_PATTERN = /^[0-9a-f]{64}$/;

function invalidInput(): BadRequestException {
  return new BadRequestException({
    code: 'EIR_REVIEW_INPUT_INVALID',
    message: 'The EIR review candidate input is invalid.',
  });
}

function validateInput(
  value: unknown,
): asserts value is ValidateEirReviewCandidateInput {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !INPUT_KEYS.has(key))
  )
    throw invalidInput();

  const input = value as Record<string, unknown>;
  if (
    typeof input.documentId !== 'string' ||
    input.documentId.length === 0 ||
    !Number.isSafeInteger(input.expectedAttemptNumber) ||
    Number(input.expectedAttemptNumber) < 1 ||
    typeof input.expectedContentSha256 !== 'string' ||
    !SHA256_PATTERN.test(input.expectedContentSha256) ||
    !Number.isSafeInteger(input.pageNumber) ||
    Number(input.pageNumber) < 1 ||
    typeof input.editedFields !== 'object' ||
    input.editedFields === null ||
    Array.isArray(input.editedFields) ||
    ('eventTimeConfirmed' in input &&
      typeof input.eventTimeConfirmed !== 'boolean')
  )
    throw invalidInput();
}

function snapshotOf(
  attempts: PendingEirReadback[],
  reviewRevision: number,
): EirReviewSnapshot {
  const latest = attempts.at(-1);
  if (!latest) throw new NotFoundException('Pending EIR was not found.');
  const snapshotHash = eirSnapshotHash({
    documentId: latest.document.id,
    contentSha256: latest.document.sha256,
    attemptNumber: latest.attemptNumber,
    ocrResponse: latest.ocrResult,
  });
  return {
    documentId: latest.document.id,
    contentSha256: latest.document.sha256,
    latestAttemptNumber: latest.attemptNumber,
    pageNumbers: latest.ocrResult.records.map((record) => record.page),
    reviewRevision,
    snapshotHash,
  };
}

@Injectable()
export class EirReviewValidationService {
  constructor(
    private readonly persistence: EirPersistenceService,
    private readonly ocrValidation: OcrValidationClient,
  ) {}

  async loadPendingHistory(
    input: LoadEirReviewInput,
  ): Promise<EirReviewHistory> {
    const attempts = await this.persistence.readHistory(input.documentId);
    if (!attempts.length)
      throw new NotFoundException({
        code: 'EIR_PENDING_DOCUMENT_NOT_FOUND',
        message: 'Pending EIR document was not found.',
      });
    const revision = await this.persistence.readReviewRevision(
      input.documentId,
    );
    return { snapshot: snapshotOf(attempts, revision), attempts };
  }

  async validateCandidate(
    value: unknown,
  ): Promise<EirReviewCandidateValidation> {
    validateInput(value);
    const input = value;
    const attempts = await this.persistence.readHistory(input.documentId);
    if (!attempts.length)
      throw new NotFoundException({
        code: 'EIR_PENDING_DOCUMENT_NOT_FOUND',
        message: 'Pending EIR document was not found.',
      });

    const currentSnapshot = snapshotOf(
      attempts,
      await this.persistence.readReviewRevision(input.documentId),
    );
    const sourceAttempt = attempts.find(
      (attempt) => attempt.attemptNumber === input.expectedAttemptNumber,
    );
    if (
      !sourceAttempt ||
      currentSnapshot.latestAttemptNumber !== input.expectedAttemptNumber ||
      currentSnapshot.contentSha256 !== input.expectedContentSha256
    )
      throw this.staleSnapshot();

    const originalRecord = sourceAttempt.ocrResult.records.find(
      (record) => record.page === input.pageNumber,
    );
    if (!originalRecord)
      throw new BadRequestException({
        code: 'EIR_REVIEW_PAGE_NOT_FOUND',
        message:
          'The requested page is not present in the selected OCR attempt.',
      });

    const candidateFields: OcrExtractedFields = {
      ...originalRecord.extracted_fields,
      ...input.editedFields,
    };
    let request;
    try {
      request = validateOcrValidationRequest({
        extracted_fields: candidateFields,
        ...(input.eventTimeConfirmed === undefined
          ? {}
          : { event_time_confirmed: input.eventTimeConfirmed }),
      });
    } catch (error) {
      if (error instanceof OcrValidationError) throw invalidInput();
      throw error;
    }

    const validation = await this.ocrValidation.validate(request);
    const latestAttempts = await this.persistence.readHistory(input.documentId);
    const latestRevision = await this.persistence.readReviewRevision(
      input.documentId,
    );
    if (!this.matchesSnapshot(latestAttempts, latestRevision, currentSnapshot))
      throw this.staleSnapshot();

    return {
      snapshot: currentSnapshot,
      pageNumber: input.pageNumber,
      originalRecord,
      editedFields: { ...input.editedFields },
      candidateFields,
      validation,
    };
  }

  private matchesSnapshot(
    attempts: PendingEirReadback[],
    reviewRevision: number,
    expected: EirReviewSnapshot,
  ): boolean {
    if (!attempts.length) return false;
    const actual = snapshotOf(attempts, reviewRevision);
    return (
      actual.documentId === expected.documentId &&
      actual.contentSha256 === expected.contentSha256 &&
      actual.latestAttemptNumber === expected.latestAttemptNumber &&
      actual.pageNumbers.join(',') === expected.pageNumbers.join(',') &&
      actual.snapshotHash === expected.snapshotHash &&
      actual.reviewRevision === expected.reviewRevision
    );
  }

  private staleSnapshot(): ConflictException {
    return new ConflictException({
      code: 'EIR_REVIEW_SNAPSHOT_STALE',
      message: 'The pending EIR changed during review. Reload its OCR history.',
    });
  }
}
