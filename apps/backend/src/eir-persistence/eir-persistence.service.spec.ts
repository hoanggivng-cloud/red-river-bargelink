import { HttpException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DataLabel, type PhieuEir } from '../generated/prisma/client';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { EirPersistenceService } from './eir-persistence.service';

const png = Buffer.alloc(45);
png.set(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
png.writeUInt32BE(13, 8);
png.write('IHDR', 12, 'ascii');
png.writeUInt32BE(1, 16);
png.writeUInt32BE(1, 20);
png.write('IEND', 37, 'ascii');
const sha256 = createHash('sha256').update(png).digest('hex');

const response: OcrExtractResponse = {
  contract_version: '0.3-proposed',
  file_id: '31aa1fc6-9d01-4f6a-97da-8c01a09dcf79',
  content_sha256: sha256,
  source_kind: 'image',
  page_count: 2,
  engine: { name: 'synthetic-ocr', version: 'test' },
  timings_ms: { total: 1 },
  synthetic_marker_detected: true,
  records: [1, 2].map((page) => ({
    page,
    status: 'pending',
    extracted_fields: {
      container_number: null,
      size_type_code: null,
      teu: null,
      issuer_code: null,
      transaction_type: null,
      node_id: null,
      event_time_utc: null,
      event_time_raw: null,
      vehicle_mode: null,
    },
    confidence_by_field: { container_number: 0.2 },
    validation_errors: [],
    suggestions: [
      { field: 'container_number', value: 'ABCD', reason: 'synthetic' },
    ],
    needs_review_fields: ['container_number'],
    review_required: true,
    review_reasons: ['LOW_CONFIDENCE'],
    can_confirm: false,
    masked_image: null,
  })),
} as const;

function file(buffer = png): Express.Multer.File {
  return {
    buffer,
    mimetype: 'image/png',
    originalname: 'synthetic-eir.png',
  } as Express.Multer.File;
}

describe('EirPersistenceService', () => {
  const repository: jest.Mocked<
    Pick<
      EirPersistenceRepository,
      | 'createPendingDocument'
      | 'appendPendingAttempt'
      | 'findPendingDocument'
      | 'findAttempts'
    >
  > = {
    createPendingDocument: jest.fn(),
    appendPendingAttempt: jest.fn(),
    findPendingDocument: jest.fn(),
    findAttempts: jest.fn(),
  };
  let service: EirPersistenceService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new EirPersistenceService(
      repository as unknown as EirPersistenceRepository,
    );
  });

  it('binds trusted byte metadata and preserves all OCR pages as pending', async () => {
    const document = {
      id: 'doc-id',
      status: 'pending',
      storageKey: null,
    } as unknown as PhieuEir;
    repository.createPendingDocument.mockResolvedValue({
      document,
      attemptNumber: 1,
      replayed: false,
    });

    const result = await service.createPending({
      file: file(),
      ocrResult: response,
      dataLabel: DataLabel.synthetic,
    });

    const createInput = repository.createPendingDocument.mock.calls[0][0];
    expect(createInput.originalFilename).toBe('synthetic-eir.png');
    expect(createInput.mimeType).toBe('image/png');
    expect(createInput.fileSizeBytes).toBe(BigInt(png.length));
    expect(createInput.sha256).toBe(sha256);
    expect(createInput.dataLabel).toBe(DataLabel.synthetic);
    expect(createInput.envelope.schema).toBe('tv5.eir-extraction-attempt.v1');
    expect(createInput.envelope.ocrResponse).toEqual(response);
    expect(result.ocrResult.records).toHaveLength(2);
    expect(result.ocrResult.records[1].suggestions).toHaveLength(1);
    expect(
      result.ocrResult.records.every((record) => record.can_confirm === false),
    ).toBe(true);
  });

  it('rejects an OCR response whose content hash differs from uploaded bytes', async () => {
    const mismatch = { ...response, content_sha256: 'a'.repeat(64) };
    await expect(
      service.createPending({
        file: file(),
        ocrResult: mismatch,
        dataLabel: DataLabel.synthetic,
      }),
    ).rejects.toThrow('does not match contract');
    expect(repository.createPendingDocument).not.toHaveBeenCalled();
  });

  it('rejects malformed uploads before persistence', async () => {
    await expect(
      service.createPending({
        file: file(Buffer.from('not a png')),
        ocrResult: response,
        dataLabel: DataLabel.synthetic,
      }),
    ).rejects.toBeInstanceOf(HttpException);
    expect(repository.createPendingDocument).not.toHaveBeenCalled();
  });

  it('appends a new attempt without replacing previous attempt identity', async () => {
    repository.findPendingDocument.mockResolvedValue({
      id: 'doc-id',
      status: 'pending',
      sha256,
    } as PhieuEir);
    repository.appendPendingAttempt.mockResolvedValue(3);
    await expect(
      service.appendPendingAttempt('doc-id', response),
    ).resolves.toBe(3);
    expect(repository.appendPendingAttempt).toHaveBeenCalledWith(
      'doc-id',
      expect.objectContaining({ documentId: 'doc-id', attemptNumber: 0 }),
    );
  });

  it('rejects malformed versioned JSONB on readback', async () => {
    repository.findPendingDocument.mockResolvedValue({
      id: 'doc-id',
      status: 'pending',
      sha256,
    } as PhieuEir);
    repository.findAttempts.mockResolvedValue([
      { attemptNumber: 1, extractedFields: { schema: 'unknown.v0' } },
    ] as never);

    await expect(service.readPending('doc-id')).rejects.toThrow(
      'Stored EIR extraction envelope is malformed.',
    );
  });
});
