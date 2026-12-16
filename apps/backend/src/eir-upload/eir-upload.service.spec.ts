import {
  BadGatewayException,
  GatewayTimeoutException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  OcrExtractionClient,
  OcrExtractionError,
} from '../integrations/ocr-extraction.client';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EIR_UPLOAD_MAX_FILE_BYTES } from './eir-upload.constants';
import { EirUploadService } from './eir-upload.service';

const PDF = Buffer.from('%PDF-1.4\nsynthetic eir fixture\n%%EOF\n');
const RESULT = {
  contract_version: '0.3-proposed' as const,
  file_id: 'cda0479f-c969-4d3b-852e-faf69956a4d1',
  content_sha256: 'a'.repeat(64),
  source_kind: 'pdf_text' as const,
  page_count: 1,
  engine: { name: 'pdfplumber', version: '0.11' },
  timings_ms: { total: 20 },
  synthetic_marker_detected: true,
  records: [
    {
      page: 1,
      status: 'pending' as const,
      extracted_fields: {
        container_number: 'CSQU3054383',
        size_type_code: null,
        teu: null,
        issuer_code: null,
        transaction_type: null,
        node_id: null,
        event_time_utc: null,
        event_time_raw: null,
        vehicle_mode: null,
      },
      confidence_by_field: {},
      validation_errors: [],
      suggestions: [],
      needs_review_fields: ['container_number'],
      review_required: true,
      review_reasons: ['SYNTHETIC_TEST_REVIEW'],
      can_confirm: false as const,
      masked_image: null,
    },
  ],
};

function uploadedFile(
  buffer: Buffer,
  mimetype = 'application/pdf',
): Express.Multer.File {
  return { buffer, mimetype } as Express.Multer.File;
}

describe('EirUploadService', () => {
  let extract: jest.Mock;
  let service: EirUploadService;

  beforeEach(() => {
    extract = jest.fn().mockResolvedValue(RESULT);
    service = new EirUploadService({
      extract,
    } as unknown as OcrExtractionClient);
  });

  it('validates actual PDF content and preserves the pending extraction result', async () => {
    const file = uploadedFile(PDF);
    await expect(service.extract(file)).resolves.toEqual(RESULT);
    expect(extract).toHaveBeenCalledTimes(1);
    expect(extract).toHaveBeenCalledWith(PDF);
  });

  it('accepts supported JPEG and PNG content signatures for OCR parsing', async () => {
    const jpeg = readFileSync(
      resolve(
        process.cwd(),
        '../../services/ocr/tests/fixtures/port_image_jpg.jpg',
      ),
    );
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jKz8AAAAASUVORK5CYII=',
      'base64',
    );

    await expect(
      service.extract(uploadedFile(jpeg, 'image/jpeg')),
    ).resolves.toEqual(RESULT);
    await expect(
      service.extract(uploadedFile(png, 'image/png')),
    ).resolves.toEqual(RESULT);
    expect(extract).toHaveBeenCalledTimes(2);
  });

  it('rejects unsupported content, mismatched MIME and truncated PDF before calling OCR', async () => {
    await expect(
      service.extract(uploadedFile(Buffer.from('not an EIR'))),
    ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    await expect(
      service.extract(uploadedFile(PDF, 'image/png')),
    ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    await expect(
      service.extract(uploadedFile(Buffer.from('%PDF-1.4 truncated'))),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(extract).not.toHaveBeenCalled();
  });

  it('rejects files above the service byte limit', async () => {
    const oversized = Buffer.alloc(EIR_UPLOAD_MAX_FILE_BYTES + 1, 0x41);
    await expect(
      service.extract(uploadedFile(oversized)),
    ).rejects.toBeInstanceOf(PayloadTooLargeException);
    expect(extract).not.toHaveBeenCalled();
  });

  it.each([
    ['OCR_UNREADABLE_DOCUMENT', UnprocessableEntityException],
    ['OCR_ENGINE_UNAVAILABLE', ServiceUnavailableException],
    ['OCR_MALFORMED_RESPONSE', BadGatewayException],
    ['OCR_TIMEOUT', GatewayTimeoutException],
  ] as const)(
    'maps OCR failure %s to a safe HTTP error',
    async (code, expectedException) => {
      extract.mockRejectedValue(
        new OcrExtractionError(
          code,
          'private OCR detail containing uploaded data',
        ),
      );
      let caught: unknown;
      try {
        await service.extract(uploadedFile(PDF));
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(expectedException);
      expect((caught as Error).message).not.toContain('private OCR detail');
    },
  );

  it('refuses any upstream record outside pending-only extraction', async () => {
    extract.mockResolvedValue({
      ...RESULT,
      records: [{ ...RESULT.records[0], can_confirm: true }],
    });
    await expect(service.extract(uploadedFile(PDF))).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });
});
