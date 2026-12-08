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
  ],
  exports: [F5HttpAdapter, OcrExtractionClient],
})
export class IntegrationsModule {}
