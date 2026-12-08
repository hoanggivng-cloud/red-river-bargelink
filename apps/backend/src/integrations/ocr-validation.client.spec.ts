import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  OcrValidationClient,
  OcrValidationError,
  validateOcrValidationRequest,
  validateOcrValidationResponse,
} from './ocr-validation.client';

const REQUEST = {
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
  event_time_confirmed: true,
};

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('OcrValidationClient', () => {
  const originalFetch = global.fetch;
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const config = new ConfigService({
    OCR_URL: 'http://ocr.internal:8000/',
    OCR_TIMEOUT_MS: 3_000,
  });
  let transportPost: jest.Mock<Promise<Response>, [string, string, number]>;
  let client: OcrValidationClient;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
    transportPost = jest.fn((url, body, timeoutMs) =>
      fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      }),
    );
    client = new OcrValidationClient(config, { post: transportPost });
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('sends one JSON request and preserves validation metadata including can_confirm true', async () => {
    const payload = {
      contract_version: '0.3-proposed',
      validation_errors: [],
      suggestions: [],
      review_required: false,
      review_reasons: [],
      can_confirm: true,
    };
    fetchMock.mockResolvedValue(response(payload));

    const result = await client.validate(REQUEST);

    expect(transportPost).toHaveBeenCalledWith(
      'http://ocr.internal:8000/v1/validate',
      JSON.stringify(REQUEST),
      3_000,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('http://ocr.internal:8000/v1/validate');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(init?.body).toBe(JSON.stringify(REQUEST));
    expect(result).toEqual(payload);
    expect(result.can_confirm).toBe(true);
  });

  it('validates request schema while allowing omitted nullable fields', () => {
    expect(validateOcrValidationRequest({ extracted_fields: {} })).toEqual({
      extracted_fields: {},
    });
    expect(() =>
      validateOcrValidationRequest({
        extracted_fields: { license_plate: 'SENSITIVE' },
      }),
    ).toThrow(OcrValidationError);
    expect(() =>
      validateOcrValidationRequest({
        extracted_fields: { teu: 4 },
      }),
    ).toThrow(OcrValidationError);
    expect(() =>
      validateOcrValidationRequest({
        extracted_fields: { event_time_utc: '2026-02-30T00:00:00Z' },
      }),
    ).toThrow(OcrValidationError);
    expect(() =>
      validateOcrValidationRequest({
        extracted_fields: {},
        event_time_confirmed: 'true',
      }),
    ).toThrow(OcrValidationError);
  });

  it('preserves errors, suggestions and review gating from the Python example', () => {
    const pythonExample = JSON.parse(
      readFileSync(
        resolve(
          process.cwd(),
          '../../services/ocr/contract/examples/validate-response.valid.json',
        ),
        'utf8',
      ),
    ) as unknown;
    expect(validateOcrValidationResponse(pythonExample)).toMatchObject({
      contract_version: '0.3-proposed',
      can_confirm: true,
      validation_errors: [],
      suggestions: [],
    });

    const details = {
      contract_version: '0.3-proposed',
      validation_errors: [
        {
          field: 'container_number',
          code: 'BAD',
          message: 'Review it',
          blocking: true,
        },
      ],
      suggestions: [
        {
          field: 'container_number',
          value: 'CSQU3054383',
          reason: 'Check digit',
        },
      ],
      review_required: true,
      review_reasons: ['NOT_IN_PLAN'],
      can_confirm: false,
    };
    expect(validateOcrValidationResponse(details)).toEqual(details);
  });

  it('rejects incomplete, extended and unsupported-version responses', () => {
    const valid = {
      contract_version: '0.3-proposed',
      validation_errors: [],
      suggestions: [],
      review_required: false,
      review_reasons: [],
      can_confirm: false,
    };
    expect(() => validateOcrValidationResponse(valid)).not.toThrow();
    expect(() =>
      validateOcrValidationResponse({
        ...valid,
        contract_version: '0.2-proposed',
      }),
    ).toThrow(OcrValidationError);
    expect(() => {
      const missing = { ...valid } as Record<string, unknown>;
      delete missing.can_confirm;
      validateOcrValidationResponse(missing);
    }).toThrow(OcrValidationError);
    expect(() =>
      validateOcrValidationResponse({ ...valid, unexpected: true }),
    ).toThrow(OcrValidationError);
    expect(() =>
      validateOcrValidationResponse({
        ...valid,
        validation_errors: [{ field: 'a', code: 'b', message: 'c' }],
      }),
    ).toThrow(OcrValidationError);
  });

  it.each([
    [400, 'UNSUPPORTED_MEDIA_TYPE', 'OCR_UNSUPPORTED_MEDIA_TYPE'],
    [413, 'FILE_TOO_LARGE', 'OCR_FILE_TOO_LARGE'],
    [413, 'TOO_MANY_PAGES', 'OCR_TOO_MANY_PAGES'],
    [422, 'INVALID_REQUEST', 'OCR_INVALID_REQUEST'],
    [422, 'UNREADABLE_DOCUMENT', 'OCR_UNREADABLE_DOCUMENT'],
    [503, 'OCR_ENGINE_UNAVAILABLE', 'OCR_ENGINE_UNAVAILABLE'],
  ] as const)(
    'normalizes Python HTTP %i %s without exposing its message',
    async (status, code, normalizedCode) => {
      fetchMock.mockResolvedValue(
        response({ code, message: 'private OCR response detail' }, status),
      );
      let caught: unknown;
      try {
        await client.validate(REQUEST);
      } catch (error) {
        caught = error;
      }
      expect(caught).toMatchObject({
        code: normalizedCode,
        upstreamStatus: status,
      });
      expect((caught as Error).message).not.toContain('private OCR');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it('normalizes malformed errors, unexpected HTTP status, timeout and network failures without retry', async () => {
    fetchMock.mockResolvedValue(response({ detail: 'private' }, 422));
    await expect(client.validate(REQUEST)).rejects.toMatchObject({
      code: 'OCR_MALFORMED_RESPONSE',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(response({ private: true }, 500));
    await expect(client.validate(REQUEST)).rejects.toMatchObject({
      code: 'OCR_UPSTREAM_ERROR',
      upstreamStatus: 500,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(
      new DOMException('sensitive timeout', 'TimeoutError'),
    );
    await expect(client.validate(REQUEST)).rejects.toMatchObject({
      code: 'OCR_TIMEOUT',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockReset();
    fetchMock.mockRejectedValue(new TypeError('sensitive network error'));
    await expect(client.validate(REQUEST)).rejects.toMatchObject({
      code: 'OCR_NETWORK_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed success responses without including response content in errors', async () => {
    fetchMock.mockResolvedValue(
      new Response('PRIVATE_EIR_FIELD', { status: 200 }),
    );
    try {
      await client.validate(REQUEST);
      throw new Error('Expected validation call to fail');
    } catch (error) {
      expect(error).toMatchObject({ code: 'OCR_MALFORMED_RESPONSE' });
      expect((error as Error).message).not.toContain('PRIVATE_EIR_FIELD');
    }
  });
});
