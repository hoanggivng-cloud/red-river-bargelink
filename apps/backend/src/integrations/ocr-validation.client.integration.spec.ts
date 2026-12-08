import { ConfigService } from '@nestjs/config';
import { OcrValidationClient } from './ocr-validation.client';

const enabled = process.env.OCR_VALIDATE_INTEGRATION_TEST === '1';
const integrationIt = enabled ? it : it.skip;

describe('OcrValidationClient real Python HTTP integration', () => {
  integrationIt(
    'validates synthetic EIR fields through the configured internal OCR service',
    async () => {
      const timeoutMs = Number(process.env.OCR_TIMEOUT_MS ?? 3_000);
      const client = new OcrValidationClient(
        new ConfigService({
          OCR_URL: process.env.OCR_URL ?? 'http://localhost:8002',
          OCR_TIMEOUT_MS: timeoutMs,
        }),
        {
          post: (url, body, timeout) =>
            fetch(url, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body,
              signal: AbortSignal.timeout(timeout),
            }),
        },
      );

      const result = await client.validate({
        extracted_fields: {
          container_number: 'CSQU3054383',
          size_type_code: '22G1',
          teu: 1,
          issuer_code: 'ICD001',
          transaction_type: 'GATE_OUT',
          event_time_utc: '2026-10-12T01:35:00Z',
          event_time_raw: '12/10/2026 08:35',
          vehicle_mode: 'barge',
        },
        event_time_confirmed: true,
      });

      expect(result.contract_version).toBe('0.3-proposed');
      expect(Array.isArray(result.validation_errors)).toBe(true);
      expect(Array.isArray(result.suggestions)).toBe(true);
      expect(typeof result.review_required).toBe('boolean');
      expect(result.review_required).toBe(false);
      expect(result.review_reasons).toEqual([]);
      expect(result.can_confirm).toBe(true);
    },
    Number(process.env.OCR_TIMEOUT_MS ?? 3_000) + 5_000,
  );
});
