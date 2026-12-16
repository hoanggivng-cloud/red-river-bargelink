import { DataLabel } from '../generated/prisma/client';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';
import type { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import type { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
import type { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import type { PendingEirReadback } from '../eir-persistence/eir-persistence.types';
import type { EirUploadService } from '../eir-upload/eir-upload.service';
import { EirWorkflowService } from './eir-workflow.service';

describe('EirWorkflowService', () => {
  const file = {
    buffer: Buffer.from('synthetic bytes'),
    originalname: 'synthetic-eir.pdf',
    mimetype: 'application/pdf',
  } as Express.Multer.File;
  const document = {
    id: '21dc8069-1786-4a8c-85e5-ecf1d839d051',
    status: 'pending',
    fileSizeBytes: BigInt(file.buffer.length),
  } as unknown as PendingEirReadback['document'];
  const ocr = {
    records: [],
    file_id: 'synthetic',
  } as unknown as OcrExtractResponse;
  const snapshot = { latestAttemptNumber: 1, reviewRevision: 0 } as never;
  const uploads = { extract: jest.fn() };
  const persistence = {
    createPending: jest.fn(),
    readDocumentHistory: jest.fn(),
  };
  const review = { loadPendingHistory: jest.fn() };
  const lifecycle = { readAuditHistory: jest.fn() };
  let service: EirWorkflowService;

  beforeEach(() => {
    jest.resetAllMocks();
    uploads.extract.mockResolvedValue(ocr);
    persistence.createPending.mockResolvedValue({ document, attemptNumber: 1 });
    review.loadPendingHistory.mockResolvedValue({ snapshot });
    service = new EirWorkflowService(
      uploads as unknown as EirUploadService,
      persistence as unknown as EirPersistenceService,
      review as unknown as EirReviewValidationService,
      lifecycle as unknown as EirLifecycleService,
    );
  });

  it('extracts first, then persists one pending document and returns its snapshot', async () => {
    const result = await service.uploadAndPersist({
      file,
      dataLabel: DataLabel.synthetic,
      shipmentId: 'shipment-uuid',
    });

    expect(uploads.extract).toHaveBeenCalledWith(file);
    expect(persistence.createPending).toHaveBeenCalledWith(
      {
        file,
        ocrResult: ocr,
        dataLabel: DataLabel.synthetic,
        shipmentId: 'shipment-uuid',
      },
      undefined,
      undefined,
    );
    expect(review.loadPendingHistory).toHaveBeenCalledWith({
      documentId: document.id,
    });
    expect(result).toEqual({
      document,
      attemptNumber: 1,
      ocrResult: ocr,
      snapshot,
      replayed: false,
    });
  });

  it('does not call OCR for an invalid data label', async () => {
    await expect(
      service.uploadAndPersist({ file, dataLabel: 'untrusted' }),
    ).rejects.toMatchObject({ response: { code: 'EIR_DATA_LABEL_INVALID' } });
    expect(uploads.extract).not.toHaveBeenCalled();
    expect(persistence.createPending).not.toHaveBeenCalled();
  });

  it('reads terminal documents and their full OCR history without creating a review snapshot', async () => {
    const terminalDocument = { ...document, status: 'confirmed' };
    const attempts = [
      { document: terminalDocument, attemptNumber: 1, ocrResult: ocr },
    ];
    persistence.readDocumentHistory.mockResolvedValue(attempts);
    lifecycle.readAuditHistory.mockResolvedValue([]);

    const result = await service.readDocument(document.id);

    expect(result).toEqual({
      document: terminalDocument,
      attempts,
      audit: [],
      snapshot: null,
    });
    expect(review.loadPendingHistory).not.toHaveBeenCalled();
  });
});
