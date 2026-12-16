import { ConfigModule } from '@nestjs/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import { HttpExceptionFilter } from '../common/http-exception.filter';
import {
  OcrExtractionClient,
  OcrExtractResponse,
} from '../integrations/ocr-extraction.client';
import { EirUploadModule } from './eir-upload.module';
import {
  EIR_UPLOAD_MAX_FILE_BYTES,
  EIR_UPLOAD_TOKEN_HEADER,
} from './eir-upload.constants';
import { setupApp } from '../setup';

const DEV_TOKEN = 'eir-upload-isolated-test-token-32-bytes';
const ROUTE = '/api/v1/eirs/extract';
const ENABLE_REAL_OCR = process.env.EIR_UPLOAD_OCR_INTEGRATION_TEST === '1';
const realOcrIt = ENABLE_REAL_OCR ? it : it.skip;

function httpServer(app: INestApplication): Parameters<typeof request>[0] {
  return app.getHttpServer() as Parameters<typeof request>[0];
}

const EXTRACTION_RESULT: OcrExtractResponse = {
  contract_version: '0.3-proposed',
  file_id: 'cda0479f-c969-4d3b-852e-faf69956a4d1',
  content_sha256: 'a'.repeat(64),
  source_kind: 'pdf_text',
  page_count: 1,
  engine: { name: 'pdfplumber', version: '0.11' },
  timings_ms: { total: 20 },
  synthetic_marker_detected: true,
  records: [
    {
      page: 1,
      status: 'pending',
      extracted_fields: {
        container_number: 'CSQU3054383',
        size_type_code: null,
        teu: null,
        issuer_code: null,
        transaction_type: null,
        node_id: null,
        event_time_utc: null,
        event_time_raw: null,
        vehicle_mode: null,
      },
      confidence_by_field: {},
      validation_errors: [],
      suggestions: [],
      needs_review_fields: ['container_number'],
      review_required: true,
      review_reasons: ['SYNTHETIC_TEST_REVIEW'],
      can_confirm: false,
      masked_image: null,
    },
  ],
};

describe('EirUploadController HTTP', () => {
  let app: INestApplication;
  let extraction: {
    extract: jest.Mock<Promise<OcrExtractResponse>, [Uint8Array]>;
  };

  async function createApp(
    enabled: boolean,
    useRealOcr = false,
  ): Promise<INestApplication> {
    const settings = {
      NODE_ENV: 'test',
      EIR_UPLOAD_ENABLED: enabled,
      EIR_UPLOAD_DEV_TOKEN: DEV_TOKEN,
    };
    const builder = Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (env) => validateEnvironment({ ...env, ...settings }),
        }),
        EirUploadModule,
      ],
    });
    if (!useRealOcr) {
      extraction = {
        extract: jest
          .fn<Promise<OcrExtractResponse>, [Uint8Array]>()
          .mockResolvedValue(EXTRACTION_RESULT),
      };
      builder.overrideProvider(OcrExtractionClient).useValue(extraction);
    }
    const module = await builder.compile();
    const httpApp = module.createNestApplication();
    setupApp(httpApp);
    httpApp.useGlobalFilters(new HttpExceptionFilter());
    await httpApp.init();
    return httpApp;
  }

  afterEach(async () => {
    await app?.close();
  });

  it('hides the route while the integration is disabled', async () => {
    app = await createApp(false);
    const pdf = Buffer.from('%PDF-1.4\nsynthetic eir\n%%EOF\n');
    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', pdf, {
        filename: 'eir.pdf',
        contentType: 'application/pdf',
      })
      .expect(404);
    expect(extraction.extract).not.toHaveBeenCalled();
  });

  it('requires the dev token and returns the pending extraction response', async () => {
    app = await createApp(true);
    const pdf = Buffer.from('%PDF-1.4\nsynthetic eir\n%%EOF\n');
    await request(httpServer(app))
      .post(ROUTE)
      .attach('file', pdf, {
        filename: 'eir.pdf',
        contentType: 'application/pdf',
      })
      .expect(401);

    const response = await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', pdf, {
        filename: 'private-customer-name.pdf',
        contentType: 'application/pdf',
      })
      .expect(200);

    expect(response.body as unknown as OcrExtractResponse).toEqual(
      EXTRACTION_RESULT,
    );
    expect(extraction.extract).toHaveBeenCalledTimes(1);
    expect(Buffer.from(extraction.extract.mock.calls[0][0])).toEqual(pdf);
  });

  it('rejects unsupported and malformed content before calling OCR', async () => {
    app = await createApp(true);
    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .expect(400);
    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', Buffer.from('not a document'), {
        filename: 'wrong.pdf',
        contentType: 'application/pdf',
      })
      .expect(415);
    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', Buffer.from('%PDF-1.4 truncated'), {
        filename: 'truncated.pdf',
        contentType: 'application/pdf',
      })
      .expect(422);
    expect(extraction.extract).not.toHaveBeenCalled();
  });

  it('enforces the multipart file byte limit before OCR', async () => {
    app = await createApp(true);
    const oversized = Buffer.alloc(EIR_UPLOAD_MAX_FILE_BYTES + 1, 0x41);
    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', oversized, {
        filename: 'oversized.pdf',
        contentType: 'application/pdf',
      })
      .expect(413);
    expect(extraction.extract).not.toHaveBeenCalled();
  });

  it('caps in-flight OCR uploads and releases capacity after responses finish', async () => {
    app = await createApp(true);
    let finishExtraction!: (value: typeof EXTRACTION_RESULT) => void;
    const delayed = new Promise<typeof EXTRACTION_RESULT>((resolve) => {
      finishExtraction = resolve;
    });
    extraction.extract.mockReturnValue(delayed);
    const pdf = Buffer.from('%PDF-1.4\nsynthetic eir\n%%EOF\n');
    const startUpload = () =>
      request(httpServer(app))
        .post(ROUTE)
        .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
        .attach('file', pdf, {
          filename: 'eir.pdf',
          contentType: 'application/pdf',
        })
        .then((response) => response);

    const first = startUpload();
    const second = startUpload();
    for (
      let attempt = 0;
      attempt < 100 && extraction.extract.mock.calls.length < 2;
      attempt += 1
    )
      await new Promise((resolve) => setTimeout(resolve, 10));
    expect(extraction.extract).toHaveBeenCalledTimes(2);

    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', pdf, {
        filename: 'eir.pdf',
        contentType: 'application/pdf',
      })
      .expect(503);

    finishExtraction(EXTRACTION_RESULT);
    expect((await first).status).toBe(200);
    expect((await second).status).toBe(200);

    await request(httpServer(app))
      .post(ROUTE)
      .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
      .attach('file', pdf, {
        filename: 'eir.pdf',
        contentType: 'application/pdf',
      })
      .expect(200);
  });

  realOcrIt(
    'uploads the repository synthetic PDF through NestJS to Python OCR',
    async () => {
      app = await createApp(true, true);
      const pdf = readFileSync(
        resolve(
          process.cwd(),
          '../../services/ocr/tests/fixtures/icd_valid_barge.pdf',
        ),
      );
      const response = await request(httpServer(app))
        .post(ROUTE)
        .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
        .attach('file', pdf, {
          filename: 'synthetic-eir.pdf',
          contentType: 'application/pdf',
        })
        .expect(200);
      const body = response.body as unknown as OcrExtractResponse;
      expect(body.contract_version).toBe('0.3-proposed');
      expect(body.file_id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(body.records.length).toBeGreaterThan(0);
      expect(
        body.records.every(
          (record) =>
            record.status === 'pending' && record.can_confirm === false,
        ),
      ).toBe(true);

      await request(httpServer(app))
        .post(ROUTE)
        .set(EIR_UPLOAD_TOKEN_HEADER, DEV_TOKEN)
        .attach(
          'file',
          Buffer.from('%PDF-1.4\nnot a valid PDF object structure\n%%EOF\n'),
          { filename: 'synthetic-corrupt.pdf', contentType: 'application/pdf' },
        )
        .expect(422);
    },
    Number(process.env.OCR_EXTRACT_TIMEOUT_MS ?? 30_000) + 10_000,
  );
});
