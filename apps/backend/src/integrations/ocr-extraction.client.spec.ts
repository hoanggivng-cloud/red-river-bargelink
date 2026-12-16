import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  OCR_EXTRACT_CONTRACT_VERSION,
  OcrExtractionClient,
  OcrExtractionError,
  validateOcrExtractResponse,
} from './ocr-extraction.client';

const DOCUMENT = Buffer.from('%PDF-synthetic EIR fixture');
const SHA256 = createHash('sha256').update(DOCUMENT).digest('hex');

function validResponse(fileId: string, sha256 = SHA256) {
  return {
    contract_version: OCR_EXTRACT_CONTRACT_VERSION,
    file_id: fileId,
    content_sha256: sha256,
    source_kind: 'pdf_text',
    page_count: 1,
    engine: { name: 'pdfplumber', version: '0.11' },
    timings_ms: { total: 41.5 },
    synthetic_marker_detected: true,
    records: [
      {
        page: 1,
        status: 'pending',
        extracted_fields: {
          container_number: 'CSQU3054383',
          size_type_code: '22G1',
          teu: 1,
          issuer_code: 'ICD001',
          transaction_type: 'GATE_OUT',
          node_id: 'ICD001_GATE',
          event_time_utc: '2026-10-12T01:35:00Z',
          event_time_raw: '12/10/2026 08:35',
          vehicle_mode: 'barge',
        },
        confidence_by_field: { container_number: 1 },
        validation_errors: [],
        suggestions: [],
        needs_review_fields: ['event_time_utc'],
        review_required: false,
        review_reasons: ['EVENT_TIME_UNCONFIRMED'],
        can_confirm: false,
        masked_image: null,
      },
    ],
  };
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('OcrExtractionClient', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  let transportPost: jest.Mock<Promise<Response>, [string, FormData, number]>;
  const config = new ConfigService({
    OCR_URL: 'http://ocr.internal:8000/',
    OCR_EXTRACT_TIMEOUT_MS: 30_000,
  });
  let client: OcrExtractionClient;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
    transportPost = jest.fn((url, body, timeoutMs) =>
      fetch(url, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(timeoutMs),
      }),
    );
    client = new OcrExtractionClient(config, {
      post: transportPost,
    });
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('sends one multipart request with a server-generated file_id and preserves pending review metadata', async () => {
    fetchMock.mockImplementation((_url, init) => {
      const body = init?.body as FormData;
      const fileId = body.get('file_id');
      if (typeof fileId !== 'string')
        throw new Error('Missing multipart file_id');
      return Promise.resolve(response(validResponse(fileId)));
    });

    const result = await client.extract(DOCUMENT);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(transportPost).toHaveBeenCalledWith(
      'http://ocr.internal:8000/v1/extract',
      expect.any(FormData),
      30_000,
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://ocr.internal:8000/v1/extract');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toBeUndefined();
    expect((init?.body as FormData).get('file_id')).toMatch(/^[0-9a-f-]{36}$/);
    expect((init?.body as FormData).get('file')).toBeInstanceOf(Blob);
    expect(result.contract_version).toBe('0.3-proposed');
    expect(result.records[0]).toMatchObject({
      status: 'pending',
      can_confirm: false,
      review_required: false,
      review_reasons: ['EVENT_TIME_UNCONFIRMED'],
      needs_review_fields: ['event_time_utc'],
    });
  });

  it('rejects missing or extra response fields and an unsupported contract version', () => {
    const valid = validResponse('server-file-id');
    expect(() =>
      validateOcrExtractResponse(valid, 'server-file-id', SHA256),
    ).not.toThrow();

    const missingReview = structuredClone(valid);
    Reflect.deleteProperty(missingReview.records[0], 'review_reasons');
    expect(() =>
      validateOcrExtractResponse(missingReview, 'server-file-id', SHA256),
    ).toThrow(OcrExtractionError);

    const extraField = { ...valid, unexpected: true };
    expect(() =>
      validateOcrExtractResponse(extraField, 'server-file-id', SHA256),
    ).toThrow(OcrExtractionError);

    const wrongVersion = { ...valid, contract_version: '0.2-proposed' };
    expect(() =>
      validateOcrExtractResponse(wrongVersion, 'server-file-id', SHA256),
    ).toThrow(OcrExtractionError);
  });

  it('accepts the checked-in Python 0.3-proposed ExtractResponse example', () => {
    const pythonExample = JSON.parse(
      readFileSync(
        resolve(
          process.cwd(),
          '../../services/ocr/contract/examples/extract-response.pdf-text-valid.json',
        ),
        'utf8',
      ),
    ) as unknown;

    expect(
      validateOcrExtractResponse(pythonExample, 'file-0001', 'a'.repeat(64))
        .records[0].review_reasons,
    ).toEqual(['EVENT_TIME_UNCONFIRMED']);
  });

  it('rejects mismatched file identity/hash, invalid timestamps, and confirmable OCR output', () => {
    const valid = validResponse('server-file-id');
    expect(() =>
      validateOcrExtractResponse(valid, 'different-id', SHA256),
    ).toThrow(OcrExtractionError);
    expect(() =>
      validateOcrExtractResponse(valid, 'server-file-id', 'b'.repeat(64)),
    ).toThrow(OcrExtractionError);

    const badDate = structuredClone(valid);
    badDate.records[0].extracted_fields.event_time_utc = '2026-13-01T00:00:00Z';
    expect(() =>
      validateOcrExtractResponse(badDate, 'server-file-id', SHA256),
    ).toThrow(OcrExtractionError);

    const autoConfirmed = structuredClone(valid);
    Reflect.set(autoConfirmed.records[0], 'can_confirm', true);
    expect(() =>
      validateOcrExtractResponse(autoConfirmed, 'server-file-id', SHA256),
    ).toThrow(OcrExtractionError);
  });

  it.each([
    [400, 'UNSUPPORTED_MEDIA_TYPE', 'OCR_UNSUPPORTED_MEDIA_TYPE'],
    [413, 'FILE_TOO_LARGE', 'OCR_FILE_TOO_LARGE'],
    [413, 'TOO_MANY_PAGES', 'OCR_TOO_MANY_PAGES'],
    [422, 'UNREADABLE_DOCUMENT', 'OCR_UNREADABLE_DOCUMENT'],
    [422, 'INVALID_REQUEST', 'OCR_INVALID_REQUEST'],
    [503, 'OCR_ENGINE_UNAVAILABLE', 'OCR_ENGINE_UNAVAILABLE'],
  ] as const)(
    'normalizes Python HTTP %i %s without exposing its message',
    async (status, code, normalizedCode) => {
      fetchMock.mockResolvedValue(
        response({ code, message: 'private upstream detail' }, status),
      );
      let captured: unknown;
      try {
        await client.extract(DOCUMENT);
      } catch (error) {
        captured = error;
      }
      expect(captured).toMatchObject({
        code: normalizedCode,
        upstreamStatus: status,
      });
      expect((captured as Error).message).not.toContain('private upstream');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('normalizes malformed error bodies, timeout and network failures and never retries', async () => {
    fetchMock.mockResolvedValue(
      response({ error: 'not the OCR error shape' }, 503),
    );
    await expect(client.extract(DOCUMENT)).rejects.toMatchObject({
      code: 'OCR_MALFORMED_RESPONSE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(response({ message: 'private' }, 500));
    await expect(client.extract(DOCUMENT)).rejects.toMatchObject({
      code: 'OCR_UPSTREAM_ERROR',
      upstreamStatus: 500,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    await expect(client.extract(DOCUMENT)).rejects.toMatchObject({
      code: 'OCR_TIMEOUT',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new TypeError('network unavailable'));
    await expect(client.extract(DOCUMENT)).rejects.toMatchObject({
      code: 'OCR_NETWORK_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('normalizes invalid success JSON without including response content in the error', async () => {
    fetchMock.mockResolvedValue(
      new Response('RAW_SYNTHETIC_EIR_SECRET', { status: 200 }),
    );
    await expect(client.extract(DOCUMENT)).rejects.toMatchObject({
      code: 'OCR_MALFORMED_RESPONSE',
    });
    try {
      await client.extract(DOCUMENT);
    } catch (error) {
      expect((error as Error).message).not.toContain('RAW_SYNTHETIC');
    }
  });
});
