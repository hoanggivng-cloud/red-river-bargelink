import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';

export const OCR_EXTRACT_CONTRACT_VERSION = '0.3-proposed' as const;
export const OCR_EXTRACT_TRANSPORT = Symbol('OCR_EXTRACT_TRANSPORT');

export type OcrSourceKind = 'pdf_text' | 'pdf_scan' | 'image';
export type OcrTransactionType =
  'GATE_OUT' | 'GATE_IN' | 'BARGE_LOAD' | 'BARGE_DISCHARGE';

export interface OcrExtractedFields {
  container_number: string | null;
  size_type_code: string | null;
  teu: 1 | 2 | null;
  issuer_code: string | null;
  transaction_type: OcrTransactionType | null;
  node_id: string | null;
  event_time_utc: string | null;
  event_time_raw: string | null;
  vehicle_mode: 'truck' | 'barge' | 'unknown' | null;
}

export interface OcrFieldError {
  field: string;
  code: string;
  message: string;
  blocking: boolean;
}

export interface OcrSuggestion {
  field: string;
  value: string;
  reason: string;
}

export interface OcrExtractRecord {
  page: number;
  status: 'pending';
  extracted_fields: OcrExtractedFields;
  confidence_by_field: Record<string, number>;
  validation_errors: OcrFieldError[];
  suggestions: OcrSuggestion[];
  needs_review_fields: string[];
  review_required: boolean;
  review_reasons: string[];
  can_confirm: false;
  masked_image: string | null;
}

export interface OcrExtractResponse {
  contract_version: typeof OCR_EXTRACT_CONTRACT_VERSION;
  file_id: string;
  content_sha256: string;
  source_kind: OcrSourceKind;
  page_count: number;
  engine: { name: string; version: string };
  timings_ms: Record<string, number>;
  synthetic_marker_detected: boolean;
  records: OcrExtractRecord[];
}

export type OcrExtractionErrorCode =
  | 'OCR_UNSUPPORTED_MEDIA_TYPE'
  | 'OCR_FILE_TOO_LARGE'
  | 'OCR_TOO_MANY_PAGES'
  | 'OCR_UNREADABLE_DOCUMENT'
  | 'OCR_INVALID_REQUEST'
  | 'OCR_ENGINE_UNAVAILABLE'
  | 'OCR_UPSTREAM_ERROR'
  | 'OCR_TIMEOUT'
  | 'OCR_NETWORK_ERROR'
  | 'OCR_MALFORMED_RESPONSE';

export class OcrExtractionError extends Error {
  constructor(
    readonly code: OcrExtractionErrorCode,
    message: string,
    readonly upstreamStatus: number | null = null,
  ) {
    super(message);
    this.name = 'OcrExtractionError';
  }
}

export interface OcrExtractTransport {
  post(url: string, body: FormData, timeoutMs: number): Promise<Response>;
}

@Injectable()
export class NodeOcrExtractTransport implements OcrExtractTransport {
  post(url: string, body: FormData, timeoutMs: number): Promise<Response> {
    return fetch(url, {
      method: 'POST',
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

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isString);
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

function isNumberRecord(value: unknown): value is Record<string, number> {
  return (
    isObject(value) &&
    Object.values(value).every(
      (item) => typeof item === 'number' && Number.isFinite(item),
    )
  );
}

function isExtractedFields(value: unknown): value is OcrExtractedFields {
  if (
    !isObject(value) ||
    !hasExactKeys(value, [
      'container_number',
      'size_type_code',
      'teu',
      'issuer_code',
      'transaction_type',
      'node_id',
      'event_time_utc',
      'event_time_raw',
      'vehicle_mode',
    ])
  )
    return false;

  const transactions = ['GATE_OUT', 'GATE_IN', 'BARGE_LOAD', 'BARGE_DISCHARGE'];
  const vehicleModes = ['truck', 'barge', 'unknown'];
  return (
    isNullableString(value.container_number) &&
    isNullableString(value.size_type_code) &&
    (value.teu === null || value.teu === 1 || value.teu === 2) &&
    isNullableString(value.issuer_code) &&
    (value.transaction_type === null ||
      (isString(value.transaction_type) &&
        transactions.includes(value.transaction_type))) &&
    isNullableString(value.node_id) &&
    isUtcTimestamp(value.event_time_utc) &&
    isNullableString(value.event_time_raw) &&
    (value.vehicle_mode === null ||
      (isString(value.vehicle_mode) &&
        vehicleModes.includes(value.vehicle_mode)))
  );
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

function isRecord(value: unknown): value is OcrExtractRecord {
  if (
    !isObject(value) ||
    !hasExactKeys(value, [
      'page',
      'status',
      'extracted_fields',
      'confidence_by_field',
      'validation_errors',
      'suggestions',
      'needs_review_fields',
      'review_required',
      'review_reasons',
      'can_confirm',
      'masked_image',
    ])
  )
    return false;
  return (
    Number.isSafeInteger(value.page) &&
    Number(value.page) >= 1 &&
    value.status === 'pending' &&
    isExtractedFields(value.extracted_fields) &&
    isNumberRecord(value.confidence_by_field) &&
    Array.isArray(value.validation_errors) &&
    value.validation_errors.every(isFieldError) &&
    Array.isArray(value.suggestions) &&
    value.suggestions.every(isSuggestion) &&
    isStringArray(value.needs_review_fields) &&
    typeof value.review_required === 'boolean' &&
    isStringArray(value.review_reasons) &&
    value.can_confirm === false &&
    isNullableString(value.masked_image)
  );
}

export function validateOcrExtractResponse(
  value: unknown,
  expectedFileId: string,
  expectedSha256: string,
): OcrExtractResponse {
  const malformed = (): never => {
    throw new OcrExtractionError(
      'OCR_MALFORMED_RESPONSE',
      'OCR service returned a response that does not match contract 0.3-proposed.',
    );
  };
  if (
    !isObject(value) ||
    !hasExactKeys(value, [
      'contract_version',
      'file_id',
      'content_sha256',
      'source_kind',
      'page_count',
      'engine',
      'timings_ms',
      'synthetic_marker_detected',
      'records',
    ]) ||
    value.contract_version !== OCR_EXTRACT_CONTRACT_VERSION ||
    value.file_id !== expectedFileId ||
    value.content_sha256 !== expectedSha256 ||
    !isString(value.content_sha256) ||
    !/^[0-9a-f]{64}$/.test(value.content_sha256) ||
    !['pdf_text', 'pdf_scan', 'image'].includes(String(value.source_kind)) ||
    !Number.isSafeInteger(value.page_count) ||
    Number(value.page_count) < 1 ||
    !isObject(value.engine) ||
    !hasExactKeys(value.engine, ['name', 'version']) ||
    !isString(value.engine.name) ||
    !isString(value.engine.version) ||
    !isNumberRecord(value.timings_ms) ||
    Object.values(value.timings_ms).some((timing) => timing < 0) ||
    typeof value.synthetic_marker_detected !== 'boolean' ||
    !Array.isArray(value.records) ||
    value.records.length !== value.page_count ||
    !value.records.every(isRecord)
  )
    return malformed();

  if (
    value.records.some(
      (record, index) => !isObject(record) || record.page !== index + 1,
    ) ||
    new Set(
      value.records.map((record) =>
        isObject(record) ? record.page : undefined,
      ),
    ).size !== value.records.length
  )
    return malformed();

  return value as unknown as OcrExtractResponse;
}

const OCR_ERROR_MESSAGES: Record<string, string> = {
  UNSUPPORTED_MEDIA_TYPE: 'OCR does not support this document type.',
  FILE_TOO_LARGE: 'The OCR document exceeds the accepted size or image limit.',
  TOO_MANY_PAGES: 'The OCR PDF exceeds the accepted page limit.',
  UNREADABLE_DOCUMENT: 'OCR could not read the document.',
  INVALID_REQUEST: 'The OCR request was rejected as invalid.',
  OCR_ENGINE_UNAVAILABLE: 'The OCR engine is currently unavailable.',
};

function errorCodeFor(status: number, code: unknown): OcrExtractionErrorCode {
  if (status === 400 && code === 'UNSUPPORTED_MEDIA_TYPE')
    return 'OCR_UNSUPPORTED_MEDIA_TYPE';
  if (status === 413 && code === 'FILE_TOO_LARGE') return 'OCR_FILE_TOO_LARGE';
  if (status === 413 && code === 'TOO_MANY_PAGES') return 'OCR_TOO_MANY_PAGES';
  if (status === 422 && code === 'UNREADABLE_DOCUMENT')
    return 'OCR_UNREADABLE_DOCUMENT';
  if (status === 422 && code === 'INVALID_REQUEST')
    return 'OCR_INVALID_REQUEST';
  if (status === 503 && code === 'OCR_ENGINE_UNAVAILABLE')
    return 'OCR_ENGINE_UNAVAILABLE';
  return 'OCR_UPSTREAM_ERROR';
}

@Injectable()
export class OcrExtractionClient {
  constructor(
    private readonly config: ConfigService,
    @Inject(OCR_EXTRACT_TRANSPORT)
    private readonly transport: OcrExtractTransport,
  ) {}

  async extract(documentBytes: Uint8Array): Promise<OcrExtractResponse> {
    const fileId = randomUUID();
    const bytes = Uint8Array.from(documentBytes);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const body = new FormData();
    body.append(
      'file',
      new Blob([bytes], { type: 'application/octet-stream' }),
      'upload.bin',
    );
    body.append('file_id', fileId);

    const baseUrl = this.config
      .getOrThrow<string>('OCR_URL')
      .replace(/\/$/, '');
    const timeoutMs = this.config.getOrThrow<number>('OCR_EXTRACT_TIMEOUT_MS');
    let response: Response;
    try {
      response = await this.transport.post(
        `${baseUrl}/v1/extract`,
        body,
        timeoutMs,
      );
    } catch (error: unknown) {
      const errorName = isObject(error) ? error.name : undefined;
      if (errorName === 'TimeoutError' || errorName === 'AbortError')
        throw new OcrExtractionError(
          'OCR_TIMEOUT',
          'OCR extraction exceeded its configured timeout.',
        );
      throw new OcrExtractionError(
        'OCR_NETWORK_ERROR',
        'OCR service could not be reached.',
      );
    }

    if (!response.ok) {
      if (![400, 413, 422, 503].includes(response.status))
        throw new OcrExtractionError(
          'OCR_UPSTREAM_ERROR',
          'OCR service returned an unexpected HTTP status.',
          response.status,
        );
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new OcrExtractionError(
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
        throw new OcrExtractionError(
          'OCR_MALFORMED_RESPONSE',
          'OCR service returned an error body outside the known contract.',
          response.status,
        );
      throw new OcrExtractionError(
        errorCodeFor(response.status, payload.code),
        OCR_ERROR_MESSAGES[payload.code],
        response.status,
      );
    }

    if (response.status !== 200)
      throw new OcrExtractionError(
        'OCR_MALFORMED_RESPONSE',
        'OCR service returned an unexpected success status.',
        response.status,
      );

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new OcrExtractionError(
        'OCR_MALFORMED_RESPONSE',
        'OCR service returned invalid JSON.',
        response.status,
      );
    }
    return validateOcrExtractResponse(payload, fileId, sha256);
  }
}
