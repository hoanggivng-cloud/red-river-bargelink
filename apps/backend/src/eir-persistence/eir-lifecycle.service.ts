import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  GatewayTimeoutException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthContext } from '../auth/auth.types';
import { HttpException } from '@nestjs/common';
import type { OcrExtractedFields } from '../integrations/ocr-extraction.client';
import {
  OcrValidationError,
  validateOcrValidationRequest,
  type OcrValidationFields,
} from '../integrations/ocr-validation.client';
import { EirLifecyclePersistenceError } from './eir-lifecycle.errors';
import {
  EirPersistenceRepository,
  type EirLifecycleWriteInput,
  type EirLifecycleWriteResult,
} from './eir-persistence.repository';
import { EirReviewValidationService } from './eir-review-validation.service';
import type { EirConfirmedDataV1 } from './eir-persistence.types';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[0-9a-f]{64}$/;
const CONTAINER_TOKEN_PATTERN = /\b[A-Z]{4}\s?\d{7}\b/g;
const MULTI_CONTAINER_MARKERS = new Set([
  'MULTIPLE_CONTAINERS',
  'MULTIPLE_CONTAINER',
  'AMBIGUOUS_CONTAINER',
  'CONTAINER_AMBIGUOUS',
  'MULTI_CONTAINER_AMBIGUITY',
]);
export const EIR_REJECTION_REASON_MAX_CODE_POINTS = 500;

export interface EirPageCandidateInput {
  pageNumber: number;
  editedFields: OcrValidationFields;
  eventTimeConfirmed?: boolean;
  multiContainerResolved?: boolean;
}

interface EirSnapshotCommandInput {
  documentId: string;
  expectedAttemptNumber: number;
  expectedSnapshotHash: string;
  expectedRevision: number;
}

export interface ConfirmEirInput extends EirSnapshotCommandInput {
  pages: EirPageCandidateInput[];
}

export interface RejectEirInput extends EirSnapshotCommandInput {
  reason: string;
}

export interface EirLifecycleCommandResult {
  documentId: string;
  status: 'confirmed' | 'rejected';
  sourceAttemptNumber: number;
  revision: number;
  occurredAt: string;
  actorVerification: 'unverified' | 'verified';
}

function invalidInput(): BadRequestException {
  return new BadRequestException({
    code: 'EIR_LIFECYCLE_INPUT_INVALID',
    message: 'The EIR lifecycle command is invalid.',
  });
}

function validateSnapshotInput(
  value: unknown,
): asserts value is EirSnapshotCommandInput {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw invalidInput();
  const input = value as unknown as Record<string, unknown>;
  if (
    typeof input.documentId !== 'string' ||
    !UUID_PATTERN.test(input.documentId) ||
    !Number.isSafeInteger(input.expectedAttemptNumber) ||
    Number(input.expectedAttemptNumber) < 1 ||
    typeof input.expectedSnapshotHash !== 'string' ||
    !SHA256_PATTERN.test(input.expectedSnapshotHash) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    Number(input.expectedRevision) < 0
  )
    throw invalidInput();
}

function validateConfirmInput(
  value: unknown,
): asserts value is ConfirmEirInput {
  validateSnapshotInput(value);
  const input = value as unknown as Record<string, unknown>;
  if (
    Object.keys(input).some(
      (key) =>
        ![
          'documentId',
          'expectedAttemptNumber',
          'expectedSnapshotHash',
          'expectedRevision',
          'pages',
        ].includes(key),
    ) ||
    !Array.isArray(input.pages) ||
    input.pages.length === 0
  )
    throw invalidInput();

  for (const pageValue of input.pages) {
    if (
      typeof pageValue !== 'object' ||
      pageValue === null ||
      Array.isArray(pageValue)
    )
      throw invalidInput();
    const page = pageValue as Record<string, unknown>;
    if (
      Object.keys(page).some(
        (key) =>
          ![
            'pageNumber',
            'editedFields',
            'eventTimeConfirmed',
            'multiContainerResolved',
          ].includes(key),
      ) ||
      !Number.isSafeInteger(page.pageNumber) ||
      Number(page.pageNumber) < 1 ||
      typeof page.editedFields !== 'object' ||
      page.editedFields === null ||
      Array.isArray(page.editedFields) ||
      ('eventTimeConfirmed' in page &&
        typeof page.eventTimeConfirmed !== 'boolean') ||
      ('multiContainerResolved' in page &&
        typeof page.multiContainerResolved !== 'boolean')
    )
      throw invalidInput();
    try {
      validateOcrValidationRequest({ extracted_fields: page.editedFields });
    } catch (error) {
      if (error instanceof OcrValidationError) throw invalidInput();
      throw error;
    }
  }
}

function validateRejectInput(value: unknown): asserts value is RejectEirInput {
  validateSnapshotInput(value);
  const input = value as unknown as Record<string, unknown>;
  if (
    Object.keys(input).some(
      (key) =>
        ![
          'documentId',
          'expectedAttemptNumber',
          'expectedSnapshotHash',
          'expectedRevision',
          'reason',
        ].includes(key),
    ) ||
    typeof input.reason !== 'string'
  )
    throw invalidInput();
  const reason = input.reason.trim();
  const reasonLength = [...reason].length;
  if (reasonLength === 0 || reasonLength > EIR_REJECTION_REASON_MAX_CODE_POINTS)
    throw new BadRequestException({
      code: 'EIR_REJECTION_REASON_INVALID',
      message: `The rejection reason must contain 1 to ${EIR_REJECTION_REASON_MAX_CODE_POINTS} Unicode code points after trimming.`,
    });
  input.reason = reason;
}

function hasMultiContainerAmbiguity(input: {
  fields: OcrExtractedFields;
  reviewReasons: string[];
  validationReasons: string[];
  validationErrorCodes: string[];
}): boolean {
  const containerField = input.fields.container_number;
  const containerTokens =
    typeof containerField === 'string'
      ? (containerField.match(
          new RegExp(CONTAINER_TOKEN_PATTERN.source, 'gi'),
        ) ?? [])
      : [];
  const markers = [
    ...input.reviewReasons,
    ...input.validationReasons,
    ...input.validationErrorCodes,
  ].map((reason) => reason.toUpperCase().replace(/[^A-Z0-9]+/g, '_'));
  return (
    containerTokens.length > 1 ||
    markers.some(
      (marker) =>
        MULTI_CONTAINER_MARKERS.has(marker) ||
        /(?:MULTI.*CONTAINER|AMBIGUOUS.*CONTAINER|CONTAINER.*(?:AMBIGUOUS|MULTI))/.test(
          marker,
        ),
    )
  );
}

function mapPersistenceError(error: unknown): never {
  if (error instanceof HttpException) throw error;
  if (error instanceof EirLifecyclePersistenceError) {
    if (error.code === 'EIR_CONFIRMATION_PAYLOAD_REQUIRED')
      throw new BadRequestException({
        code: error.code,
        message: 'Confirmed business fields are required for confirmation.',
      });
    if (error.code === 'EIR_REJECTION_REASON_INVALID')
      throw new BadRequestException({
        code: error.code,
        message: 'A valid bounded rejection reason is required.',
      });
    if (error.code === 'EIR_DOCUMENT_NOT_FOUND')
      throw new NotFoundException({
        code: error.code,
        message: 'EIR document was not found.',
      });
    if (error.code === 'EIR_DOCUMENT_NOT_PENDING')
      throw new ConflictException({
        code: error.code,
        message: 'Only a pending EIR document can be changed.',
      });
    throw new ConflictException({
      code: error.code,
      message: 'The EIR review snapshot changed; reload before retrying.',
    });
  }
  throw new InternalServerErrorException({
    code: 'EIR_LIFECYCLE_PERSISTENCE_FAILED',
    message: 'The EIR lifecycle operation could not be persisted.',
  });
}

function mapOcrValidationError(error: OcrValidationError): never {
  if (error.code === 'OCR_TIMEOUT')
    throw new GatewayTimeoutException({
      code: 'EIR_OCR_VALIDATION_TIMEOUT',
      message: 'OCR validation did not complete in time.',
    });
  if (error.code === 'OCR_ENGINE_UNAVAILABLE')
    throw new ServiceUnavailableException({
      code: 'EIR_OCR_VALIDATION_UNAVAILABLE',
      message: 'OCR validation is temporarily unavailable.',
    });
  throw new BadGatewayException({
    code: 'EIR_OCR_VALIDATION_FAILED',
    message: 'OCR validation could not validate the candidate page.',
  });
}

@Injectable()
export class EirLifecycleService {
  constructor(
    private readonly repository: EirPersistenceRepository,
    private readonly reviewValidation: EirReviewValidationService,
    private readonly config: ConfigService,
  ) {}

  async confirm(
    value: unknown,
    context?: AuthContext,
  ): Promise<EirLifecycleCommandResult> {
    validateConfirmInput(value);
    const input = value;
    await this.assertPending(input.documentId);
    const history = await this.loadPendingHistory(input.documentId);
    this.assertSnapshot(input, history.snapshot);

    const pageNumbers = history.snapshot.pageNumbers;
    const suppliedNumbers = input.pages.map((page) => page.pageNumber);
    if (
      new Set(suppliedNumbers).size !== suppliedNumbers.length ||
      suppliedNumbers.length !== pageNumbers.length ||
      pageNumbers.some((number) => !suppliedNumbers.includes(number))
    )
      throw new BadRequestException({
        code: 'EIR_CONFIRMATION_PAGES_INCOMPLETE',
        message: 'A candidate is required for every OCR page exactly once.',
      });

    const latest = history.attempts.at(-1);
    if (!latest) throw new NotFoundException('Pending EIR was not found.');
    const confirmedPages: EirConfirmedDataV1['pages'] = [];
    for (const pageNumber of pageNumbers) {
      const pageInput = input.pages.find(
        (candidate) => candidate.pageNumber === pageNumber,
      );
      if (!pageInput) throw invalidInput();
      let result: Awaited<
        ReturnType<EirReviewValidationService['validateCandidate']>
      >;
      try {
        result = await this.reviewValidation.validateCandidate({
          documentId: input.documentId,
          expectedAttemptNumber: input.expectedAttemptNumber,
          expectedContentSha256: latest.document.sha256,
          pageNumber,
          editedFields: pageInput.editedFields,
          ...(pageInput.eventTimeConfirmed === undefined
            ? {}
            : { eventTimeConfirmed: pageInput.eventTimeConfirmed }),
        });
      } catch (error) {
        if (error instanceof OcrValidationError) mapOcrValidationError(error);
        if (error instanceof NotFoundException)
          await this.mapPendingReadRace(error, input.documentId);
        throw error;
      }
      if (
        hasMultiContainerAmbiguity({
          fields: result.candidateFields,
          reviewReasons:
            pageInput.multiContainerResolved === true
              ? []
              : result.originalRecord.review_reasons,
          validationReasons: result.validation.review_reasons,
          validationErrorCodes: result.validation.validation_errors.map(
            (validationError) => validationError.code,
          ),
        })
      )
        throw new UnprocessableEntityException({
          code: 'EIR_MULTI_CONTAINER_AMBIGUOUS',
          message:
            'The OCR page may contain multiple containers and requires manual resolution.',
        });

      const hasEventTime = Boolean(
        result.candidateFields.event_time_utc ||
        result.candidateFields.event_time_raw,
      );
      if (hasEventTime && pageInput.eventTimeConfirmed !== true)
        throw new UnprocessableEntityException({
          code: 'EIR_EVENT_TIME_REVIEW_REQUIRED',
          message:
            'The event time must be explicitly reviewed before confirmation.',
        });
      const blockingErrors = result.validation.validation_errors.filter(
        (validationError) => validationError.blocking,
      );
      if (!result.validation.can_confirm || blockingErrors.length > 0)
        throw new UnprocessableEntityException({
          code: 'EIR_VALIDATION_BLOCKED',
          message: 'Every OCR page must pass validation before confirmation.',
        });

      confirmedPages.push({
        pageNumber,
        sourceAttemptNumber: input.expectedAttemptNumber,
        fields: result.candidateFields,
        eventTimeConfirmed: pageInput.eventTimeConfirmed === true,
      });
    }

    const confirmedFields: EirConfirmedDataV1 = {
      schema: 'tv5.eir-confirmed-data.v1',
      documentId: input.documentId,
      sourceAttemptNumber: input.expectedAttemptNumber,
      sourceSnapshotHash: input.expectedSnapshotHash,
      pages: confirmedPages,
    };
    const writeInput: EirLifecycleWriteInput = {
      documentId: input.documentId,
      expectedAttemptNumber: input.expectedAttemptNumber,
      expectedSnapshotHash: input.expectedSnapshotHash,
      expectedRevision: input.expectedRevision,
      confirmedFields,
      safeContext: {
        schema: 'tv5.eir-review-audit-context.v1',
        candidatePageCount: confirmedPages.length,
        validatedPageCount: confirmedPages.length,
        contractVersion: '0.3-proposed',
        sourceSnapshotHash: input.expectedSnapshotHash,
      },
    };
    return this.persistTerminal(
      input.documentId,
      input.expectedAttemptNumber,
      'confirmed',
      () =>
        context
          ? this.repository.confirmVerifiedDocument(writeInput, context)
          : this.repository.confirmPendingDocument(writeInput),
      context ? 'verified' : 'unverified',
    );
  }

  async reject(
    value: unknown,
    context?: AuthContext,
  ): Promise<EirLifecycleCommandResult> {
    validateRejectInput(value);
    const input = value;
    await this.assertPending(input.documentId);
    const history = await this.loadPendingHistory(input.documentId);
    this.assertSnapshot(input, history.snapshot);
    const writeInput: EirLifecycleWriteInput = {
      documentId: input.documentId,
      expectedAttemptNumber: input.expectedAttemptNumber,
      expectedSnapshotHash: input.expectedSnapshotHash,
      expectedRevision: input.expectedRevision,
      reason: input.reason,
      safeContext: {
        schema: 'tv5.eir-review-audit-context.v1',
        reasonProvided: true,
        sourceSnapshotHash: input.expectedSnapshotHash,
      },
    };
    return this.persistTerminal(
      input.documentId,
      input.expectedAttemptNumber,
      'rejected',
      () =>
        context
          ? this.repository.rejectVerifiedDocument(writeInput, context)
          : this.repository.rejectPendingDocument(writeInput),
      context ? 'verified' : 'unverified',
    );
  }

  async readAuditHistory(documentId: string) {
    this.assertAuditReadBoundary();
    if (!UUID_PATTERN.test(documentId)) throw invalidInput();
    const status = await this.repository.findDocumentStatus(documentId);
    if (!status)
      throw new NotFoundException({
        code: 'EIR_DOCUMENT_NOT_FOUND',
        message: 'EIR document was not found.',
      });
    return this.repository.findReviewAudits(documentId);
  }

  private async assertPending(documentId: string): Promise<void> {
    this.assertLocalBoundary();
    const status = await this.repository.findDocumentStatus(documentId);
    if (!status)
      throw new NotFoundException({
        code: 'EIR_DOCUMENT_NOT_FOUND',
        message: 'EIR document was not found.',
      });
    if (status !== 'pending')
      throw new ConflictException({
        code: 'EIR_DOCUMENT_NOT_PENDING',
        message: 'Only a pending EIR document can be changed.',
      });
  }

  /**
   * Reading audit history is not a review mutation. It is allowed only in
   * development/test, and only when either the local review workflow or the
   * read-only research browser capability is enabled. The HTTP routes keep
   * their own guards (workflow token, loopback client).
   */
  private assertAuditReadBoundary(): void {
    if (
      !['development', 'test'].includes(
        this.config.get<string>('NODE_ENV', ''),
      ) ||
      !(
        this.config.get<boolean>('EIR_BROWSER_READ_ENABLED', false) === true ||
        this.config.get<boolean>('EIR_REVIEW_MUTATIONS_ENABLED', false) ===
          true ||
        this.config.get<boolean>('EIR_LOCAL_DEMO_ENABLED', false) === true ||
        this.config.get<boolean>('EIR_SESSION_WORKFLOW_ENABLED', false) === true
      )
    )
      throw new NotFoundException({
        code: 'EIR_AUDIT_READ_DISABLED',
        message: 'EIR audit history is not readable in this environment.',
      });
  }

  private assertLocalBoundary(): void {
    if (
      !(
        this.config.get<boolean>('EIR_REVIEW_MUTATIONS_ENABLED', false) ===
          true ||
        this.config.get<boolean>('EIR_LOCAL_DEMO_ENABLED', false) === true ||
        this.config.get<boolean>('EIR_SESSION_WORKFLOW_ENABLED', false) === true
      ) ||
      !['development', 'test'].includes(this.config.get<string>('NODE_ENV', ''))
    )
      throw new NotFoundException({
        code: 'EIR_REVIEW_MUTATIONS_DISABLED',
        message:
          'Internal EIR review mutations are disabled in this environment.',
      });
  }

  private async loadPendingHistory(documentId: string) {
    try {
      return await this.reviewValidation.loadPendingHistory({ documentId });
    } catch (error) {
      if (error instanceof NotFoundException)
        await this.mapPendingReadRace(error, documentId);
      throw error;
    }
  }

  private async mapPendingReadRace(
    originalError: NotFoundException,
    documentId: string,
  ): Promise<never> {
    const status = await this.repository.findDocumentStatus(documentId);
    if (status && status !== 'pending')
      throw new ConflictException({
        code: 'EIR_DOCUMENT_NOT_PENDING',
        message: 'Only a pending EIR document can be changed.',
      });
    throw originalError;
  }

  private assertSnapshot(
    input: EirSnapshotCommandInput,
    snapshot: {
      latestAttemptNumber: number;
      snapshotHash: string;
      reviewRevision: number;
    },
  ): void {
    if (
      input.expectedAttemptNumber !== snapshot.latestAttemptNumber ||
      input.expectedSnapshotHash !== snapshot.snapshotHash ||
      input.expectedRevision !== snapshot.reviewRevision
    )
      throw new ConflictException({
        code: 'EIR_REVIEW_SNAPSHOT_STALE',
        message: 'The EIR review snapshot changed; reload before retrying.',
      });
  }

  private async persistTerminal(
    documentId: string,
    attemptNumber: number,
    status: 'confirmed' | 'rejected',
    write: () => Promise<EirLifecycleWriteResult>,
    verification: 'verified' | 'unverified' = 'unverified',
  ): Promise<EirLifecycleCommandResult> {
    try {
      return this.result(
        documentId,
        attemptNumber,
        status,
        await write(),
        verification,
      );
    } catch (error) {
      mapPersistenceError(error);
    }
  }

  private result(
    documentId: string,
    attemptNumber: number,
    status: 'confirmed' | 'rejected',
    write: EirLifecycleWriteResult,
    verification: 'verified' | 'unverified',
  ): EirLifecycleCommandResult {
    return {
      documentId,
      status,
      sourceAttemptNumber: attemptNumber,
      revision: write.revision,
      occurredAt: write.occurredAt.toISOString(),
      actorVerification: verification,
    };
  }
}
