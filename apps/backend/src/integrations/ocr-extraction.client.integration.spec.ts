import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OcrExtractionClient } from './ocr-extraction.client';

const enabled = process.env.OCR_EXTRACT_INTEGRATION_TEST === '1';
const integrationIt = enabled ? it : it.skip;

describe('OcrExtractionClient real Python HTTP integration', () => {
  integrationIt(
    'extracts a repository synthetic PDF through the configured internal OCR service',
    async () => {
      const client = new OcrExtractionClient(
        new ConfigService({
          OCR_URL: process.env.OCR_URL ?? 'http://localhost:8002',
          OCR_EXTRACT_TIMEOUT_MS: Number(
            process.env.OCR_EXTRACT_TIMEOUT_MS ?? 30_000,
          ),
        }),
        {
          post: (url, body, timeoutMs) =>
            fetch(url, {
              method: 'POST',
              body,
              signal: AbortSignal.timeout(timeoutMs),
            }),
        },
      );
      const fixture = readFileSync(
        resolve(
          process.cwd(),
          '../../services/ocr/tests/fixtures/icd_valid_barge.pdf',
        ),
      );

      const result = await client.extract(fixture);

      expect(result.contract_version).toBe('0.3-proposed');
      expect(result.file_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(result.source_kind).toBe('pdf_text');
      expect(result.synthetic_marker_detected).toBe(true);
      expect(result.records.length).toBe(result.page_count);
      expect(
        result.records.every((record) => record.status === 'pending'),
      ).toBe(true);
      expect(
        result.records.every((record) => record.can_confirm === false),
      ).toBe(true);
    },
    Number(process.env.OCR_EXTRACT_TIMEOUT_MS ?? 30_000) + 5_000,
  );
});
