import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OCR_EXTRACT_CONTRACT_VERSION,
  type OcrTransactionType,
} from './ocr-extraction.client';

export const OCR_TRAVEL_TIMES_TRANSPORT = Symbol('OCR_TRAVEL_TIMES_TRANSPORT');

export type OcrTravelRecordStatus = 'pending' | 'confirmed' | 'rejected';
export type OcrTravelDataStatus = 'SYNTHETIC' | 'CANDIDATE' | 'VERIFIED';
export type OcrTravelSeason = 'DRY' | 'FLOOD';
export type OcrTravelLegMode = 'BARGE' | 'TRUCK' | 'UNKNOWN';

export interface OcrTravelRecord {
  record_id: string;
  status: OcrTravelRecordStatus;
  container_number: string;
  issuer_code: string;
  transaction_type: OcrTransactionType;
  event_time_utc: string;
  vehicle_mode: 'truck' | 'barge' | 'unknown';
  data_status: OcrTravelDataStatus;
  season?: OcrTravelSeason | null;
}

export interface OcrTravelRules {
  min_hours?: number;
  max_hours?: number;
  min_samples?: number;
}

export interface OcrTravelTimeRequest {
  records: OcrTravelRecord[];
  rules?: OcrTravelRules;
}

export interface OcrTravelCounts {
  received: number;
  confirmed: number;
  not_confirmed: number;
  paired: number;
  excluded: number;
}

export interface OcrTravelPair {
  container_number: string;
  origin_record_id: string;
  dest_record_id: string;
  origin_node: string;
  dest_node: string;
  mode: OcrTravelLegMode;
  depart_utc: string;
  arrive_utc: string;
  travel_hours: number;
  season: OcrTravelSeason | null;
  data_status: OcrTravelDataStatus;
}

export interface OcrExcludedRecord {
  record_id: string;
  reason: string;
}

export interface OcrTravelSummaryRow {
  origin_node: string;
  dest_node: string;
  mode: OcrTravelLegMode;
  season: OcrTravelSeason | null;
  data_status: OcrTravelDataStatus;
  n: number;
  insufficient_data: boolean;
  min_hours: number | null;
  mode_hours: number | null;
  max_hours: number | null;
  median_hours: number | null;
  p95_hours: number | null;
  histogram: number[] | null;
  histogram_edges: number[] | null;
}

export interface OcrTravelTimeResponse {
  contract_version: typeof OCR_EXTRACT_CONTRACT_VERSION;
  counts: OcrTravelCounts;
  pairs: OcrTravelPair[];
  excluded: OcrExcludedRecord[];
  summary: OcrTravelSummaryRow[];
}

export type OcrTravelTimesErrorCode =
  | 'OCR_INVALID_REQUEST'
  | 'OCR_UPSTREAM_ERROR'
  | 'OCR_TIMEOUT'
  | 'OCR_NETWORK_ERROR'
  | 'OCR_MALFORMED_RESPONSE';

export class OcrTravelTimesError extends Error {
  constructor(
    readonly code: OcrTravelTimesErrorCode,
    message: string,
    readonly upstreamStatus: number | null = null,
  ) {
    super(message);
    this.name = 'OcrTravelTimesError';
  }
}

export interface OcrTravelTimesTransport {
  post(url: string, body: string, timeoutMs: number): Promise<Response>;
}

@Injectable()
export class NodeOcrTravelTimesTransport implements OcrTravelTimesTransport {
  post(url: string, body: string, timeoutMs: number): Promise<Response> {
    return fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  }
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

export function validateOcrTravelTimeResponse(
  value: unknown,
): OcrTravelTimeResponse {
  if (
    !isObject(value) ||
    value.contract_version !== OCR_EXTRACT_CONTRACT_VERSION ||
    !isObject(value.counts) ||
    !isFiniteNumber(value.counts.received) ||
    !isFiniteNumber(value.counts.confirmed) ||
    !isFiniteNumber(value.counts.not_confirmed) ||
    !isFiniteNumber(value.counts.paired) ||
    !isFiniteNumber(value.counts.excluded) ||
    !Array.isArray(value.pairs) ||
    !Array.isArray(value.excluded) ||
    !Array.isArray(value.summary)
  ) {
    throw new OcrTravelTimesError(
      'OCR_MALFORMED_RESPONSE',
      'OCR travel-times response does not match contract 0.3-proposed.',
    );
  }

  for (const row of value.summary) {
    if (
      !isObject(row) ||
      typeof row.origin_node !== 'string' ||
      typeof row.dest_node !== 'string' ||
      typeof row.mode !== 'string' ||
      !isFiniteNumber(row.n) ||
      typeof row.insufficient_data !== 'boolean' ||
      !isNullableNumber(row.min_hours) ||
      !isNullableNumber(row.median_hours) ||
      !isNullableNumber(row.p95_hours) ||
      !isNullableNumber(row.max_hours)
    ) {
      throw new OcrTravelTimesError(
        'OCR_MALFORMED_RESPONSE',
        'OCR travel-times summary row is malformed.',
      );
    }
  }

  return value as unknown as OcrTravelTimeResponse;
}

@Injectable()
export class OcrTravelTimesClient {
  constructor(
    private readonly config: ConfigService,
    @Inject(OCR_TRAVEL_TIMES_TRANSPORT)
    private readonly transport: OcrTravelTimesTransport,
  ) {}

  async compute(request: OcrTravelTimeRequest): Promise<OcrTravelTimeResponse> {
    const baseUrl = this.config
      .getOrThrow<string>('OCR_URL')
      .replace(/\/$/, '');
    const timeoutMs = Math.max(
      this.config.getOrThrow<number>('OCR_TIMEOUT_MS'),
      10_000,
    );
    let response: Response;
    try {
      response = await this.transport.post(
        `${baseUrl}/v1/travel-times`,
        JSON.stringify(request),
        timeoutMs,
      );
    } catch (error: unknown) {
      const errorName = isObject(error) ? error.name : undefined;
      if (errorName === 'TimeoutError' || errorName === 'AbortError')
        throw new OcrTravelTimesError(
          'OCR_TIMEOUT',
          'OCR travel-times computation exceeded its timeout.',
        );
      throw new OcrTravelTimesError(
        'OCR_NETWORK_ERROR',
        'OCR service could not be reached.',
      );
    }

    if (!response.ok) {
      let code: string | undefined;
      let message = 'OCR service rejected the travel-times request.';
      try {
        const payload = (await response.json()) as unknown;
        if (isObject(payload)) {
          if (typeof payload.code === 'string') code = payload.code;
          if (typeof payload.message === 'string') message = payload.message;
        }
      } catch {
        // fall through to generic upstream error
      }
      if (response.status === 422 || code === 'INVALID_REQUEST')
        throw new OcrTravelTimesError(
          'OCR_INVALID_REQUEST',
          message,
          response.status,
        );
      throw new OcrTravelTimesError(
        'OCR_UPSTREAM_ERROR',
        message,
        response.status,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new OcrTravelTimesError(
        'OCR_MALFORMED_RESPONSE',
        'OCR service returned invalid JSON for travel-times.',
        response.status,
      );
    }
    return validateOcrTravelTimeResponse(payload);
  }
}
