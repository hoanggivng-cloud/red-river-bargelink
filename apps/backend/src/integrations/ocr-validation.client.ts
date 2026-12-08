import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OCR_EXTRACT_CONTRACT_VERSION,
  OcrExtractedFields,
  OcrFieldError,
  OcrSuggestion,
} from './ocr-extraction.client';

export const OCR_VALIDATE_TRANSPORT = Symbol('OCR_VALIDATE_TRANSPORT');

export type OcrValidationFields = Partial<OcrExtractedFields>;

export interface OcrValidationRequest {
  extracted_fields: OcrValidationFields;
  event_time_confirmed?: boolean;
}

export interface OcrValidationResponse {
  contract_version: typeof OCR_EXTRACT_CONTRACT_VERSION;
  validation_errors: OcrFieldError[];
  suggestions: OcrSuggestion[];
  review_required: boolean;
  review_reasons: string[];
  can_confirm: boolean;
}

export type OcrValidationErrorCode =
  | 'OCR_UNSUPPORTED_MEDIA_TYPE'
  | 'OCR_FILE_TOO_LARGE'
  | 'OCR_TOO_MANY_PAGES'
  | 'OCR_INVALID_REQUEST'
  | 'OCR_UNREADABLE_DOCUMENT'
  | 'OCR_ENGINE_UNAVAILABLE'
  | 'OCR_UPSTREAM_ERROR'
  | 'OCR_TIMEOUT'
  | 'OCR_NETWORK_ERROR'
  | 'OCR_MALFORMED_RESPONSE';

export class OcrValidationError extends Error {
  constructor(
    readonly code: OcrValidationErrorCode,
    message: string,
    readonly upstreamStatus: number | null = null,
  ) {
    super(message);
    this.name = 'OcrValidationError';
  }
}

export interface OcrValidateTransport {
  post(url: string, body: string, timeoutMs: number): Promise<Response>;
}

@Injectable()
export class NodeOcrValidateTransport implements OcrValidateTransport {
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

function hasExactKeys(value: JsonObject, keys: readonly string[]): boolean {
  const actual = Object.keys(value).sort();
  const expected = [...keys].sort();
  return (
    actual.length === expected.length &&
    actual.every((key, index) => key === expected[index])
  );
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNullableString(value: unknown): value is string | null {
  return value === null || isString(value);
}

function isUtcTimestamp(value: unknown): value is string | null {
  if (value === null) return true;
  if (
    !isString(value) ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value) ||
    Number(value.slice(0, 4)) < 1
  )
    return false;
  const parsed = new Date(value);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().replace('.000Z', 'Z') === value
  );
}

const FIELD_NAMES = [
  'container_number',
  'size_type_code',
  'teu',
  'issuer_code',
  'transaction_type',
  'node_id',
  'event_time_utc',
  'event_time_raw',
  'vehicle_mode',
] as const;

function isExtractedFields(value: unknown): value is OcrValidationFields {
  if (
    !isObject(value) ||
    Object.keys(value).some(
      (key) => !FIELD_NAMES.includes(key as (typeof FIELD_NAMES)[number]),
    )
  )
    return false;

  const nullableStrings = [
    'container_number',
    'size_type_code',
    'issuer_code',
    'node_id',
    'event_time_raw',
  ] as const;
  if (
    nullableStrings.some((key) => key in value && !isNullableString(value[key]))
  )
    return false;

  const transactions = ['GATE_OUT', 'GATE_IN', 'BARGE_LOAD', 'BARGE_DISCHARGE'];
  const vehicleModes = ['truck', 'barge', 'unknown'];
  return (
    (!('teu' in value) ||
      value.teu === null ||
      value.teu === 1 ||
      value.teu === 2) &&
    (!('transaction_type' in value) ||
      value.transaction_type === null ||
      (isString(value.transaction_type) &&
        transactions.includes(value.transaction_type))) &&
    (!('vehicle_mode' in value) ||
      value.vehicle_mode === null ||
      (isString(value.vehicle_mode) &&
        vehicleModes.includes(value.vehicle_mode))) &&
    (!('event_time_utc' in value) || isUtcTimestamp(value.event_time_utc))
  );
}

export function validateOcrValidationRequest(
  value: unknown,
): OcrValidationRequest {
  if (
    !isObject(value) ||
    Object.keys(value).some(
      (key) => !['extracted_fields', 'event_time_confirmed'].includes(key),
    ) ||
    !('extracted_fields' in value) ||
    !isExtractedFields(value.extracted_fields) ||
    ('event_time_confirmed' in value &&
      typeof value.event_time_confirmed !== 'boolean')
  )
    throw new OcrValidationError(
      'OCR_INVALID_REQUEST',
      'OCR validation request does not match contract 0.3-proposed.',
    );

  return {
    extracted_fields: value.extracted_fields,
    ...(typeof value.event_time_confirmed === 'boolean'
      ? { event_time_confirmed: value.event_time_confirmed }
      : {}),
  };
}

function isFieldError(value: unknown): value is OcrFieldError {
  return (
    isObject(value) &&
    hasExactKeys(value, ['field', 'code', 'message', 'blocking']) &&
    isString(value.field) &&
    isString(value.code) &&
    isString(value.message) &&
    typeof value.blocking === 'boolean'
  );
}

function isSuggestion(value: unknown): value is OcrSuggestion {
  return (
    isObject(value) &&
    hasExactKeys(value, ['field', 'value', 'reason']) &&
    isString(value.field) &&
    isString(value.value) &&
    isString(value.reason)
  );
}

export function validateOcrValidationResponse(
  value: unknown,
): OcrValidationResponse {
  if (
    !isObject(value) ||
    !hasExactKeys(value, [
      'contract_version',
      'validation_errors',
      'suggestions',
      'review_required',
      'review_reasons',
      'can_confirm',
    ]) ||
    value.contract_version !== OCR_EXTRACT_CONTRACT_VERSION ||
    !Array.isArray(value.validation_errors) ||
    !value.validation_errors.every(isFieldError) ||
    !Array.isArray(value.suggestions) ||
    !value.suggestions.every(isSuggestion) ||
    typeof value.review_required !== 'boolean' ||
    !Array.isArray(value.review_reasons) ||
    !value.review_reasons.every(isString) ||
    typeof value.can_confirm !== 'boolean'
  )
    throw new OcrValidationError(
      'OCR_MALFORMED_RESPONSE',
      'OCR service returned a response that does not match contract 0.3-proposed.',
    );

  return value as unknown as OcrValidationResponse;
}

const OCR_ERROR_MESSAGES: Record<string, string> = {
  UNSUPPORTED_MEDIA_TYPE: 'OCR does not support this request content type.',
  FILE_TOO_LARGE: 'The OCR request exceeds the accepted size limit.',
  TOO_MANY_PAGES: 'The OCR request exceeds the accepted page limit.',
  INVALID_REQUEST: 'The OCR validation request was rejected as invalid.',
  UNREADABLE_DOCUMENT: 'OCR could not read the supplied data.',
  OCR_ENGINE_UNAVAILABLE: 'The OCR engine is currently unavailable.',
};

function errorCodeFor(status: number, code: unknown): OcrValidationErrorCode {
  if (status === 400 && code === 'UNSUPPORTED_MEDIA_TYPE')
    return 'OCR_UNSUPPORTED_MEDIA_TYPE';
  if (status === 413 && code === 'FILE_TOO_LARGE') return 'OCR_FILE_TOO_LARGE';
  if (status === 413 && code === 'TOO_MANY_PAGES') return 'OCR_TOO_MANY_PAGES';
  if (status === 422 && code === 'INVALID_REQUEST')
    return 'OCR_INVALID_REQUEST';
  if (status === 422 && code === 'UNREADABLE_DOCUMENT')
    return 'OCR_UNREADABLE_DOCUMENT';
  if (status === 503 && code === 'OCR_ENGINE_UNAVAILABLE')
    return 'OCR_ENGINE_UNAVAILABLE';
  return 'OCR_UPSTREAM_ERROR';
}

@Injectable()
export class OcrValidationClient {
  constructor(
    private readonly config: ConfigService,
    @Inject(OCR_VALIDATE_TRANSPORT)
    private readonly transport: OcrValidateTransport,
  ) {}

  async validate(value: unknown): Promise<OcrValidationResponse> {
    const request = validateOcrValidationRequest(value);
    const baseUrl = this.config
      .getOrThrow<string>('OCR_URL')
      .replace(/\/$/, '');
    const timeoutMs = this.config.getOrThrow<number>('OCR_TIMEOUT_MS');
    let response: Response;
    try {
      response = await this.transport.post(
        `${baseUrl}/v1/validate`,
        JSON.stringify(request),
        timeoutMs,
      );
    } catch (error: unknown) {
      const errorName = isObject(error) ? error.name : undefined;
      if (errorName === 'TimeoutError' || errorName === 'AbortError')
        throw new OcrValidationError(
          'OCR_TIMEOUT',
          'OCR validation exceeded its configured timeout.',
        );
      throw new OcrValidationError(
        'OCR_NETWORK_ERROR',
        'OCR service could not be reached.',
      );
    }

    if (!response.ok) {
      if (![400, 413, 422, 503].includes(response.status))
        throw new OcrValidationError(
          'OCR_UPSTREAM_ERROR',
          'OCR service returned an unexpected HTTP status.',
          response.status,
        );
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new OcrValidationError(
          'OCR_MALFORMED_RESPONSE',
          'OCR service returned an unreadable error response.',
          response.status,
        );
      }
      if (
        !isObject(payload) ||
        !hasExactKeys(payload, ['code', 'message']) ||
        !isString(payload.code) ||
        !isString(payload.message) ||
        !Object.hasOwn(OCR_ERROR_MESSAGES, payload.code)
      )
        throw new OcrValidationError(
          'OCR_MALFORMED_RESPONSE',
          'OCR service returned an error body outside the known contract.',
          response.status,
        );
      throw new OcrValidationError(
        errorCodeFor(response.status, payload.code),
        OCR_ERROR_MESSAGES[payload.code],
        response.status,
      );
    }

    if (response.status !== 200)
      throw new OcrValidationError(
        'OCR_MALFORMED_RESPONSE',
        'OCR service returned an unexpected success status.',
        response.status,
      );

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new OcrValidationError(
        'OCR_MALFORMED_RESPONSE',
        'OCR service returned invalid JSON.',
        response.status,
      );
    }
    return validateOcrValidationResponse(payload);
  }
}
