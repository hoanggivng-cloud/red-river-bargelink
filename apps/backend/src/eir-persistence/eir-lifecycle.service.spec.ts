import {
  GatewayTimeoutException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { OcrExtractRecord } from '../integrations/ocr-extraction.client';
import {
  OcrValidationError,
  type OcrValidationResponse,
} from '../integrations/ocr-validation.client';
import type {
  EirLifecycleWriteInput,
  EirLifecycleWriteResult,
  EirPersistenceRepository,
} from './eir-persistence.repository';
import type {
  EirReviewCandidateValidation,
  EirReviewValidationService,
  ValidateEirReviewCandidateInput,
} from './eir-review-validation.service';
import { EirLifecycleService } from './eir-lifecycle.service';

const documentId = '44dc8069-1786-4a8c-85e5-ecf1d839d051';
const sha256 = 'a'.repeat(64);
const snapshotHash = 'b'.repeat(64);
const container = 'CSQU3054383';

function record(page: number): OcrExtractRecord {
  return {
    page,
    status: 'pending',
    extracted_fields: {
      container_number: null,
      size_type_code: '22G1',
      teu: 1,
      issuer_code: 'ABC',
      transaction_type: 'GATE_IN',
      node_id: 'PORT001',
      event_time_utc: '2026-12-10T10:00:00Z',
      event_time_raw: '2026-12-10 10:00',
      vehicle_mode: 'truck',
    },
    confidence_by_field: { container_number: 0.4 },
    validation_errors: [],
    suggestions: [
      { field: 'container_number', value: container, reason: 'synthetic' },
    ],
    needs_review_fields: ['container_number'],
    review_required: true,
    review_reasons: ['LOW_CONFIDENCE'],
    can_confirm: false,
    masked_image: null,
  };
}

function candidate(pageNumber: number, canConfirm = true) {
  const ocrRecord = record(pageNumber);
  const candidateFields = {
    ...ocrRecord.extracted_fields,
    container_number: container,
  };
  const validation: OcrValidationResponse = {
    contract_version: '0.3-proposed',
    validation_errors: [],
    suggestions: [
      { field: 'container_number', value: 'ABCU1234560', reason: 'ignored' },
    ],
    review_required: true,
    review_reasons: ['REVIEWED'],
    can_confirm: canConfirm,
  };
  return {
    snapshot: {
      documentId,
      contentSha256: sha256,
      latestAttemptNumber: 2,
      pageNumbers: [1, 2],
      reviewRevision: 0,
      snapshotHash,
    },
    pageNumber,
    originalRecord: ocrRecord,
    editedFields: { container_number: container },
    candidateFields,
    validation,
  };
}

describe('EirLifecycleService', () => {
  const repository = {
    findDocumentStatus: jest.fn<
      Promise<'pending' | 'confirmed' | 'rejected' | null>,
      [string]
    >(),
    findReviewAudits: jest.fn<Promise<unknown[]>, [string]>(),
    confirmPendingDocument: jest.fn<
      Promise<EirLifecycleWriteResult>,
      [EirLifecycleWriteInput]
    >(),
    rejectPendingDocument: jest.fn<
      Promise<EirLifecycleWriteResult>,
      [EirLifecycleWriteInput]
    >(),
  };
  const review = {
    loadPendingHistory: jest.fn(),
    validateCandidate: jest.fn<
      Promise<EirReviewCandidateValidation>,
      [ValidateEirReviewCandidateInput]
    >(),
  };
  let service: EirLifecycleService;

  const confirmInput = {
    documentId,
    expectedAttemptNumber: 2,
    expectedSnapshotHash: snapshotHash,
    expectedRevision: 0,
    pages: [1, 2].map((pageNumber) => ({
      pageNumber,
      editedFields: { container_number: container },
      eventTimeConfirmed: true,
    })),
  };
  const history = {
    snapshot: {
      documentId,
      contentSha256: sha256,
      latestAttemptNumber: 2,
      pageNumbers: [1, 2],
      reviewRevision: 0,
      snapshotHash,
    },
    attempts: [
      {
        document: { id: documentId, sha256 },
        attemptNumber: 2,
        ocrResult: { records: [record(1), record(2)] },
      },
    ],
  };

  beforeEach(() => {
    jest.resetAllMocks();
    service = new EirLifecycleService(
      repository as unknown as EirPersistenceRepository,
      review as unknown as EirReviewValidationService,
      {
        get: (key: string, fallback?: unknown) =>
          key === 'EIR_REVIEW_MUTATIONS_ENABLED'
            ? true
            : key === 'NODE_ENV'
              ? 'test'
              : fallback,
      } as never,
    );
    repository.findDocumentStatus.mockResolvedValue('pending');
    repository.findReviewAudits.mockResolvedValue([]);
    repository.confirmPendingDocument.mockResolvedValue({
      revision: 1,
      occurredAt: new Date('2026-12-10T10:00:00.000Z'),
    });
    repository.rejectPendingDocument.mockResolvedValue({
      revision: 1,
      occurredAt: new Date('2026-12-10T10:00:00.000Z'),
    });
    review.loadPendingHistory.mockResolvedValue(history);
    review.validateCandidate.mockImplementation(({ pageNumber }) =>
      Promise.resolve(candidate(pageNumber)),
    );
  });

  it('validates every page and persists document-level confirmed data separately', async () => {
    const result = await service.confirm(confirmInput);

    expect(result).toMatchObject({
      documentId,
      status: 'confirmed',
      sourceAttemptNumber: 2,
      revision: 1,
      actorVerification: 'unverified',
    });
    expect(review.validateCandidate).toHaveBeenCalledTimes(2);
    const writeInput = repository.confirmPendingDocument.mock.calls[0]?.[0];
    expect(writeInput?.expectedAttemptNumber).toBe(2);
    expect(writeInput?.expectedSnapshotHash).toBe(snapshotHash);
    expect(writeInput?.expectedRevision).toBe(0);
    expect(writeInput?.confirmedFields?.schema).toBe(
      'tv5.eir-confirmed-data.v1',
    );
    expect(writeInput?.confirmedFields?.pages).toHaveLength(2);
    expect(
      writeInput?.confirmedFields?.pages.map((page) => page.pageNumber),
    ).toEqual([1, 2]);
    expect(writeInput?.confirmedFields?.pages[0].fields.container_number).toBe(
      container,
    );
    expect(writeInput?.safeContext).toMatchObject({ validatedPageCount: 2 });
  });

  it('requires exactly one candidate for every page', async () => {
    await expect(
      service.confirm({
        ...confirmInput,
        pages: confirmInput.pages.slice(0, 1),
      }),
    ).rejects.toMatchObject({
      response: { code: 'EIR_CONFIRMATION_PAGES_INCOMPLETE' },
    });
    expect(review.validateCandidate).not.toHaveBeenCalled();
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('blocks a page when OCR says it cannot be confirmed', async () => {
    review.validateCandidate.mockImplementationOnce(({ pageNumber }) =>
      Promise.resolve(candidate(pageNumber, false)),
    );
    await expect(service.confirm(confirmInput)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('blocks unresolved multi-container ambiguity and never applies suggestions', async () => {
    review.validateCandidate.mockImplementationOnce(({ pageNumber }) =>
      Promise.resolve({
        ...candidate(pageNumber),
        candidateFields: {
          ...candidate(pageNumber).candidateFields,
          container_number: `${container}, ABCU1234560`,
        },
      }),
    );
    await expect(service.confirm(confirmInput)).rejects.toMatchObject({
      response: { code: 'EIR_MULTI_CONTAINER_AMBIGUOUS' },
    });
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('requires explicit event-time review when the candidate contains a time', async () => {
    const noReview = {
      ...confirmInput,
      pages: confirmInput.pages.map((page) => ({
        ...page,
        eventTimeConfirmed: false,
      })),
    };
    await expect(service.confirm(noReview)).rejects.toMatchObject({
      response: { code: 'EIR_EVENT_TIME_REVIEW_REQUIRED' },
    });
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('rejects a validation response with blocking errors', async () => {
    review.validateCandidate.mockImplementationOnce(({ pageNumber }) =>
      Promise.resolve({
        ...candidate(pageNumber),
        validation: {
          ...candidate(pageNumber).validation,
          validation_errors: [
            {
              field: 'container_number',
              code: 'INVALID_CONTAINER',
              message: 'Invalid synthetic container.',
              blocking: true,
            },
          ],
        },
      }),
    );
    await expect(service.confirm(confirmInput)).rejects.toMatchObject({
      response: { code: 'EIR_VALIDATION_BLOCKED' },
    });
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('maps OCR validation timeouts to a safe failure without persisting', async () => {
    review.validateCandidate.mockRejectedValueOnce(
      new OcrValidationError('OCR_TIMEOUT', 'private upstream detail'),
    );
    await expect(service.confirm(confirmInput)).rejects.toBeInstanceOf(
      GatewayTimeoutException,
    );
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('rejects stale snapshots and terminal documents', async () => {
    await expect(
      service.confirm({ ...confirmInput, expectedRevision: 1 }),
    ).rejects.toBeInstanceOf(ConflictException);
    repository.findDocumentStatus.mockResolvedValueOnce('rejected');
    await expect(service.confirm(confirmInput)).rejects.toMatchObject({
      response: { code: 'EIR_DOCUMENT_NOT_PENDING' },
    });
  });

  it('fails closed when the local review-mutation gate is disabled', async () => {
    const disabledService = new EirLifecycleService(
      repository as unknown as EirPersistenceRepository,
      review as unknown as EirReviewValidationService,
      {
        get: (key: string) =>
          key === 'EIR_REVIEW_MUTATIONS_ENABLED' ? false : 'production',
      } as never,
    );
    await expect(disabledService.confirm(confirmInput)).rejects.toMatchObject({
      response: { code: 'EIR_REVIEW_MUTATIONS_DISABLED' },
    });
    expect(repository.findDocumentStatus).not.toHaveBeenCalled();
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
  });

  it('reads audit events in repository order without exposing a public route', async () => {
    repository.findDocumentStatus.mockResolvedValueOnce('confirmed');
    repository.findReviewAudits.mockResolvedValueOnce([
      { revision: 1, eventType: 'confirmed' },
    ]);
    await expect(service.readAuditHistory(documentId)).resolves.toEqual([
      { revision: 1, eventType: 'confirmed' },
    ]);
  });

  describe('audit read boundary (separate from review mutations)', () => {
    function serviceWith(settings: Record<string, unknown>) {
      return new EirLifecycleService(
        repository as unknown as EirPersistenceRepository,
        review as unknown as EirReviewValidationService,
        {
          get: (key: string, fallback?: unknown) =>
            key in settings ? settings[key] : fallback,
        } as never,
      );
    }

    it('reads audit history with only the browser-read capability enabled', async () => {
      repository.findDocumentStatus.mockResolvedValueOnce('rejected');
      repository.findReviewAudits.mockResolvedValueOnce([
        { revision: 1, eventType: 'rejected' },
      ]);
      const readOnly = serviceWith({
        NODE_ENV: 'development',
        EIR_BROWSER_READ_ENABLED: true,
        EIR_REVIEW_MUTATIONS_ENABLED: false,
      });
      await expect(readOnly.readAuditHistory(documentId)).resolves.toEqual([
        { revision: 1, eventType: 'rejected' },
      ]);
    });

    it('fails closed when neither read nor review capability is enabled', async () => {
      const disabled = serviceWith({
        NODE_ENV: 'development',
        EIR_BROWSER_READ_ENABLED: false,
        EIR_REVIEW_MUTATIONS_ENABLED: false,
      });
      await expect(disabled.readAuditHistory(documentId)).rejects.toMatchObject(
        { response: { code: 'EIR_AUDIT_READ_DISABLED' } },
      );
      expect(repository.findDocumentStatus).not.toHaveBeenCalled();
      expect(repository.findReviewAudits).not.toHaveBeenCalled();
    });

    it('fails closed outside development/test even if a flag is set', async () => {
      const production = serviceWith({
        NODE_ENV: 'production',
        EIR_BROWSER_READ_ENABLED: true,
        EIR_REVIEW_MUTATIONS_ENABLED: true,
      });
      await expect(
        production.readAuditHistory(documentId),
      ).rejects.toMatchObject({
        response: { code: 'EIR_AUDIT_READ_DISABLED' },
      });
      expect(repository.findReviewAudits).not.toHaveBeenCalled();
    });

    it('keeps confirm and reject blocked when only browser read is enabled', async () => {
      const readOnly = serviceWith({
        NODE_ENV: 'development',
        EIR_BROWSER_READ_ENABLED: true,
        EIR_REVIEW_MUTATIONS_ENABLED: false,
      });
      await expect(readOnly.confirm(confirmInput)).rejects.toMatchObject({
        response: { code: 'EIR_REVIEW_MUTATIONS_DISABLED' },
      });
      await expect(
        readOnly.reject({
          documentId,
          expectedAttemptNumber: 2,
          expectedSnapshotHash: snapshotHash,
          expectedRevision: 0,
          reason: 'synthetic test reason',
        }),
      ).rejects.toMatchObject({
        response: { code: 'EIR_REVIEW_MUTATIONS_DISABLED' },
      });
      expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
      expect(repository.rejectPendingDocument).not.toHaveBeenCalled();
    });
  });

  it('trims and persists an explicit bounded rejection reason', async () => {
    const result = await service.reject({
      documentId,
      expectedAttemptNumber: 2,
      expectedSnapshotHash: snapshotHash,
      expectedRevision: 0,
      reason: '  Synthetic correction required.  ',
    });
    expect(result.status).toBe('rejected');
    const writeInput = repository.rejectPendingDocument.mock.calls[0]?.[0];
    expect(writeInput?.reason).toBe('Synthetic correction required.');
    expect(writeInput?.safeContext).toMatchObject({ reasonProvided: true });
  });

  it('rejects empty and overlong rejection reasons', async () => {
    const base = {
      documentId,
      expectedAttemptNumber: 2,
      expectedSnapshotHash: snapshotHash,
      expectedRevision: 0,
    };
    await expect(
      service.reject({ ...base, reason: '  ' }),
    ).rejects.toMatchObject({
      response: { code: 'EIR_REJECTION_REASON_INVALID' },
    });
    await expect(
      service.reject({ ...base, reason: 'x'.repeat(501) }),
    ).rejects.toMatchObject({
      response: { code: 'EIR_REJECTION_REASON_INVALID' },
    });
    expect(repository.rejectPendingDocument).not.toHaveBeenCalled();
  });
});
