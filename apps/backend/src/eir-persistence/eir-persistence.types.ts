import type { DataLabel, PhieuEir } from '../generated/prisma/client';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';

export interface PersistPendingEirInput {
  file: Express.Multer.File;
  ocrResult: OcrExtractResponse;
  dataLabel: DataLabel;
  shipmentId?: string;
}

export interface PendingEirReadback {
  document: PhieuEir;
  attemptNumber: number;
  ocrResult: OcrExtractResponse;
}

export interface EirAttemptEnvelopeV1 {
  schema: 'tv5.eir-extraction-attempt.v1';
  documentId: string;
  attemptNumber: number;
  contentSha256: string;
  ocrResponse: OcrExtractResponse;
}

export interface EirConfirmedPageV1 {
  pageNumber: number;
  sourceAttemptNumber: number;
  fields: OcrExtractResponse['records'][number]['extracted_fields'];
  eventTimeConfirmed: boolean;
}

export interface EirConfirmedDataV1 {
  schema: 'tv5.eir-confirmed-data.v1';
  documentId: string;
  sourceAttemptNumber: number;
  sourceSnapshotHash: string;
  pages: EirConfirmedPageV1[];
}
