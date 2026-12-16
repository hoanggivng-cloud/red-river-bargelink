import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';

export function eirSnapshotHash(input: {
  documentId: string;
  contentSha256: string;
  attemptNumber: number;
  ocrResponse: OcrExtractResponse;
}): string {
  const canonical = canonicalize(input);
  if (!canonical) throw new Error('EIR snapshot could not be canonicalized.');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function ocrResponseFromEnvelope(value: unknown): OcrExtractResponse {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    !('ocrResponse' in value) ||
    typeof value.ocrResponse !== 'object' ||
    value.ocrResponse === null ||
    Array.isArray(value.ocrResponse)
  )
    throw new Error('Stored EIR extraction envelope is malformed.');
  return value.ocrResponse as OcrExtractResponse;
}
