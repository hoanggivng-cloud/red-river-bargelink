import { ConflictException, NotFoundException } from '@nestjs/common';
import type {
  OcrExtractRecord,
  OcrExtractResponse,
} from '../integrations/ocr-extraction.client';
import type {
  OcrValidationClient,
  OcrValidationResponse,
} from '../integrations/ocr-validation.client';
import type { EirPersistenceService } from './eir-persistence.service';
import type { PendingEirReadback } from './eir-persistence.types';
import { EirReviewValidationService } from './eir-review-validation.service';

const sha256 = 'a'.repeat(64);
const originalRecord: OcrExtractRecord = {
  page: 1,
  status: 'pending',
  extracted_fields: {
    container_number: 'ABCU1234560',
    size_type_code: '22G1',
    teu: 1,
    issuer_code: 'ABC',
    transaction_type: 'GATE_IN',
    node_id: 'PORT001',
    event_time_utc: null,
    event_time_raw: 'unknown',
    vehicle_mode: 'truck',
  },
  confidence_by_field: { container_number: 0.6 },
  validation_errors: [],
  suggestions: [
    { field: 'container_number', value: 'ABCU1234560', reason: 'OCR' },
  ],
  needs_review_fields: ['container_number'],
  review_required: true,
  review_reasons: ['LOW_CONFIDENCE'],
  can_confirm: false,
  masked_image: null,
};

function readback(attemptNumber = 3): PendingEirReadback {
  const ocrResult: OcrExtractResponse = {
    contract_version: '0.3-proposed',
    file_id: '31aa1fc6-9d01-4f6a-97da-8c01a09dcf79',
    content_sha256: sha256,
    source_kind: 'pdf_scan',
    page_count: 2,
    engine: { name: 'synthetic-ocr', version: 'test' },
    timings_ms: { total: 1 },
    synthetic_marker_detected: true,
    records: [
      originalRecord,
      {
        ...originalRecord,
        page: 2,
        extracted_fields: { ...originalRecord.extracted_fields },
      },
    ],
  };
  return {
    document: {
      id: 'document-1',
      sha256,
      status: 'pending',
      confirmedAt: null,
    } as PendingEirReadback['document'],
    attemptNumber,
    ocrResult,
  };
}

const validation: OcrValidationResponse = {
  contract_version: '0.3-proposed',
  validation_errors: [
    {
      field: 'event_time_utc',
      code: 'TIME_REVIEW',
      message: 'The edited time requires review.',
      blocking: false,
    },
  ],
  suggestions: [
    {
      field: 'event_time_utc',
      value: '2026-12-10T10:00:00Z',
      reason: 'candidate',
    },
  ],
  review_required: false,
  review_reasons: [],
  can_confirm: true,
};

describe('EirReviewValidationService', () => {
  const persistence = {
    readHistory: jest.fn<Promise<PendingEirReadback[]>, [string]>(),
    readReviewRevision: jest.fn<Promise<number>, [string]>(),
  };
  const ocrValidation = {
    validate: jest.fn<Promise<OcrValidationResponse>, [unknown]>(),
  };
  let service: EirReviewValidationService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new EirReviewValidationService(
      persistence as unknown as EirPersistenceService,
      ocrValidation as unknown as OcrValidationClient,
    );
    persistence.readHistory.mockResolvedValue([readback()]);
    persistence.readReviewRevision.mockResolvedValue(0);
    ocrValidation.validate.mockResolvedValue(validation);
  });

  it('loads pending history without flattening page-level evidence', async () => {
    const result = await service.loadPendingHistory({
      documentId: 'document-1',
    });
    expect(result.snapshot).toMatchObject({
      documentId: 'document-1',
      contentSha256: sha256,
      latestAttemptNumber: 3,
      pageNumbers: [1, 2],
      reviewRevision: 0,
    });
    expect(result.snapshot.snapshotHash).toMatch(/^[0-9a-f]{64}$/);
    expect(
      result.attempts[0].ocrResult.records.map((record) => record.page),
    ).toEqual([1, 2]);
    expect(result.attempts[0].ocrResult.records[1].extracted_fields).toEqual(
      originalRecord.extracted_fields,
    );
  });

  it('validates edited page fields and preserves source evidence and can_confirm', async () => {
    const result = await service.validateCandidate({
      documentId: 'document-1',
      expectedAttemptNumber: 3,
      expectedContentSha256: sha256,
      pageNumber: 2,
      editedFields: { event_time_raw: '2026-12-10 17:00' },
      eventTimeConfirmed: true,
    });

    expect(ocrValidation.validate).toHaveBeenCalledWith({
      extracted_fields: {
        ...originalRecord.extracted_fields,
        event_time_raw: '2026-12-10 17:00',
      },
      event_time_confirmed: true,
    });
    expect(result.originalRecord.extracted_fields.event_time_raw).toBe(
      'unknown',
    );
    expect(result.editedFields).toEqual({ event_time_raw: '2026-12-10 17:00' });
    expect(result.validation).toEqual(validation);
    expect(result.validation.validation_errors).toEqual(
      validation.validation_errors,
    );
    expect(result.validation.suggestions).toEqual(validation.suggestions);
    expect(result.validation.review_required).toBe(false);
    expect(result.validation.review_reasons).toEqual([]);
    expect(result.validation.can_confirm).toBe(true);
    expect(persistence.readHistory).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed candidate fields before calling OCR', async () => {
    await expect(
      service.validateCandidate({
        documentId: 'document-1',
        expectedAttemptNumber: 3,
        expectedContentSha256: sha256,
        pageNumber: 1,
        editedFields: { container_number: 4 },
      }),
    ).rejects.toMatchObject({ response: { code: 'EIR_REVIEW_INPUT_INVALID' } });
    expect(ocrValidation.validate).not.toHaveBeenCalled();
  });

  it('rejects a stale attempt snapshot without calling OCR', async () => {
    await expect(
      service.validateCandidate({
        documentId: 'document-1',
        expectedAttemptNumber: 2,
        expectedContentSha256: sha256,
        pageNumber: 1,
        editedFields: {},
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(ocrValidation.validate).not.toHaveBeenCalled();
  });

  it('discards validation when a new extraction attempt arrives during the request', async () => {
    ocrValidation.validate.mockImplementationOnce(() => {
      persistence.readHistory.mockResolvedValue([readback(3), readback(4)]);
      return Promise.resolve(validation);
    });

    await expect(
      service.validateCandidate({
        documentId: 'document-1',
        expectedAttemptNumber: 3,
        expectedContentSha256: sha256,
        pageNumber: 1,
        editedFields: { container_number: 'ABCU1234560' },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('reports a pending document that is missing or no longer pending', async () => {
    persistence.readHistory.mockResolvedValue([]);
    await expect(
      service.loadPendingHistory({ documentId: 'document-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
