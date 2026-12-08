import { Module } from '@nestjs/common';
import {
  F5_HTTP_TRANSPORT,
  F5HttpAdapter,
  NodeF5HttpTransport,
} from './f5-http.adapter';
import {
  NodeOcrExtractTransport,
  OCR_EXTRACT_TRANSPORT,
  OcrExtractionClient,
} from './ocr-extraction.client';
import {
  NodeOcrValidateTransport,
  OCR_VALIDATE_TRANSPORT,
  OcrValidationClient,
} from './ocr-validation.client';

@Module({
  providers: [
    F5HttpAdapter,
    NodeF5HttpTransport,
    { provide: F5_HTTP_TRANSPORT, useExisting: NodeF5HttpTransport },
    OcrExtractionClient,
    NodeOcrExtractTransport,
    {
      provide: OCR_EXTRACT_TRANSPORT,
      useExisting: NodeOcrExtractTransport,
    },
    OcrValidationClient,
    NodeOcrValidateTransport,
    {
      provide: OCR_VALIDATE_TRANSPORT,
      useExisting: NodeOcrValidateTransport,
    },
  ],
  exports: [F5HttpAdapter, OcrExtractionClient, OcrValidationClient],
})
export class IntegrationsModule {}
