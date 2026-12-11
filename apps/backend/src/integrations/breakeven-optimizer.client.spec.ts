import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BreakEvenInvalidResponseError,
  BreakEvenNetworkError,
  BreakEvenOptimizerClient,
  BreakEvenRequestValidationError,
  BreakEvenTimeoutError,
  F4HttpTransportError,
  type F4TransportRequest,
  type F4TransportResponse,
} from './breakeven-optimizer.client';
import type { F4Request } from './f4-wire';

const FIXTURES = join(__dirname, 'fixtures', 'f4');

function fixture(name: string, kind: 'request' | 'response'): string {
  return readFileSync(join(FIXTURES, `${name}.${kind}.json`), 'utf8');
}

function asRequest(name = 'multimodal'): F4Request {
  return JSON.parse(fixture(name, 'request')) as F4Request;
}

function transportResponse(
  body: string,
  statusCode = 200,
): F4TransportResponse {
  return { statusCode, body };
}

describe('BreakEvenOptimizerClient', () => {
  let post: jest.Mock<Promise<F4TransportResponse>, [F4TransportRequest]>;
  let client: BreakEvenOptimizerClient;

  beforeEach(() => {
    post = jest.fn<Promise<F4TransportResponse>, [F4TransportRequest]>();
    const config = new ConfigService({
      OPTIMIZER_URL: 'http://127.0.0.1:8001',
      OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
      OPTIMIZER_BREAKEVEN_TIMEOUT_MS: 10_000,
    });
    client = new BreakEvenOptimizerClient(config, { post });
  });

  it('serializes the exact synthetic f4.1 request fixture to the internal route', async () => {
    post.mockResolvedValue(
      transportResponse(fixture('multimodal', 'response')),
    );
    await client.calculate(asRequest());

    expect(post).toHaveBeenCalledTimes(1);
    const sent = post.mock.calls[0][0];
    expect(sent.url.href).toBe('http://127.0.0.1:8001/v1/breakeven');
    expect(sent.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(sent.timeoutMs).toBe(10_000);
    expect(JSON.parse(sent.body)).toEqual(asRequest());
  });

  it.each([
    'multimodal',
    'road',
    'indifferent',
    'mixed-lot',
    'insufficient-data',
    'port-infra-discount',
  ])(
    'parses the %s TV1 f4.1 response without losing ratios or VND',
    async (name) => {
      post.mockResolvedValue(transportResponse(fixture(name, 'response')));
      const result = await client.calculate(asRequest(name));
      const expected = JSON.parse(fixture(name, 'response')) as Record<
        string,
        unknown
      >;

      expect(result.contract_version).toBe('f4.1');
      expect(result.request_id).toBe(expected.request_id);
      expect(result.status).toBe(expected.status);
      expect(result.recommendation).toBe(expected.recommendation);
      expect(result.data_status).toBe(expected.data_status);
      expect(result.total_teu).toBe(expected.total_teu);
      expect(result.road_cost_vnd?.toString() ?? null).toBe(
        typeof expected.road_cost_vnd === 'number'
          ? String(expected.road_cost_vnd)
          : null,
      );
      expect(result.breakeven_containers_continuous?.ratio ?? null).toBe(
        (expected.breakeven_containers_continuous as { ratio?: string } | null)
          ?.ratio ?? null,
      );
    },
  );

  it('keeps signed VND integer representation exact at the f4.1 upper bound', async () => {
    const body = fixture('multimodal', 'response')
      .replace('"delta_vnd": 6000000', '"delta_vnd": -1000000000000000')
      .replace(
        '"unit_margin_vnd_per_container": 1800000',
        '"unit_margin_vnd_per_container": 1000000000000000',
      );
    post.mockResolvedValue(transportResponse(body));

    const result = await client.calculate(asRequest());

    expect(result.delta_vnd).toBe(-1_000_000_000_000_000n);
    expect(result.unit_margin_vnd_per_container).toBe(1_000_000_000_000_000n);
    expect(result.breakeven_containers_continuous?.ratio).toBe('50/3');
    expect(result.breakeven_containers_continuous?.ratio_decimal).toBe(
      '16.666667',
    );
  });

  it('rejects an invalid request locally without transport', async () => {
    const invalid = { ...asRequest(), extra: true } as F4Request;
    await expect(client.calculate(invalid)).rejects.toBeInstanceOf(
      BreakEvenRequestValidationError,
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('maps Python contract errors without exposing transport payloads', async () => {
    const request = asRequest();
    const errorBody = fixture('invalid-unit', 'response').replace(
      'f4f4f4f4-0000-4000-8000-000000000006',
      request.request_id,
    );
    post.mockResolvedValue(transportResponse(errorBody, 422));
    await expect(client.calculate(request)).rejects.toMatchObject({
      upstreamStatus: 422,
      error: { contract_version: 'f4.1', code: 'COST_UNIT_MISMATCH' },
    });
  });

  it('rejects malformed JSON and missing response fields deterministically', async () => {
    post.mockResolvedValueOnce(transportResponse('{broken'));
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenInvalidResponseError,
    );

    const missingField = JSON.parse(
      fixture('multimodal', 'response'),
    ) as Record<string, unknown>;
    delete missingField.breakdown;
    post.mockResolvedValueOnce(transportResponse(JSON.stringify(missingField)));
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenInvalidResponseError,
    );
  });

  it('rejects unsupported version and mismatched request correlation', async () => {
    const unsupported = fixture('multimodal', 'response').replace(
      '"f4.1"',
      '"f4.2"',
    );
    post.mockResolvedValueOnce(transportResponse(unsupported));
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenInvalidResponseError,
    );

    const mismatch = fixture('multimodal', 'response').replace(
      'f4f4f4f4-0000-4000-8000-000000000002',
      'f4f4f4f4-0000-4000-8000-000000000004',
    );
    post.mockResolvedValueOnce(transportResponse(mismatch));
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenInvalidResponseError,
    );
  });

  it('preserves f4.1 error envelope for synthetic rejection', async () => {
    post.mockResolvedValue(
      transportResponse(fixture('synthetic-blocked', 'response'), 422),
    );
    await expect(
      client.calculate(asRequest('synthetic-blocked')),
    ).rejects.toMatchObject({
      upstreamStatus: 422,
      error: { code: 'SYNTHETIC_NOT_ALLOWED', status: 'ERROR' },
    });
  });

  it('retries once only when transport confirms no request bytes were sent', async () => {
    post
      .mockRejectedValueOnce(
        new F4HttpTransportError('connection refused', true),
      )
      .mockResolvedValueOnce(
        transportResponse(fixture('multimodal', 'response')),
      );

    await client.calculate(asRequest());

    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0][0].body).toBe(post.mock.calls[1][0].body);
  });

  it('does not retry uncertain network failures or timeouts', async () => {
    post.mockRejectedValueOnce(
      new F4HttpTransportError('connection reset', false),
    );
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenNetworkError,
    );
    expect(post).toHaveBeenCalledTimes(1);

    post.mockReset();
    post.mockRejectedValueOnce(
      new F4HttpTransportError('deadline', false, true),
    );
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenTimeoutError,
    );
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('rejects fractional request amounts locally and malformed upstream error bodies', async () => {
    const invalid = asRequest('fractional-amount');
    await expect(client.calculate(invalid)).rejects.toBeInstanceOf(
      BreakEvenRequestValidationError,
    );
    expect(post).not.toHaveBeenCalled();
    post.mockResolvedValueOnce(transportResponse('{"error":"oops"}', 503));
    await expect(client.calculate(asRequest())).rejects.toBeInstanceOf(
      BreakEvenInvalidResponseError,
    );
  });
});
