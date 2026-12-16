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
import {
  NodeOcrTravelTimesTransport,
  OCR_TRAVEL_TIMES_TRANSPORT,
  OcrTravelTimesClient,
} from './ocr-travel-times.client';
import {
  BreakEvenOptimizerClient,
  F4_HTTP_TRANSPORT,
  NodeF4HttpTransport,
} from './breakeven-optimizer.client';
import { F5V2OptimizerClient } from './f5-v2-optimizer.client';

@Module({
  providers: [
    F5HttpAdapter,
    NodeF5HttpTransport,
    { provide: F5_HTTP_TRANSPORT, useExisting: NodeF5HttpTransport },
    BreakEvenOptimizerClient,
    F5V2OptimizerClient,
    NodeF4HttpTransport,
    { provide: F4_HTTP_TRANSPORT, useExisting: NodeF4HttpTransport },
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
    OcrTravelTimesClient,
    NodeOcrTravelTimesTransport,
    {
      provide: OCR_TRAVEL_TIMES_TRANSPORT,
      useExisting: NodeOcrTravelTimesTransport,
    },
  ],
  exports: [
    F5HttpAdapter,
    BreakEvenOptimizerClient,
    F5V2OptimizerClient,
    OcrExtractionClient,
    OcrValidationClient,
    OcrTravelTimesClient,
  ],
})
export class IntegrationsModule {}
