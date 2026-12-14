import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import { EirPersistenceRepository } from '../eir-persistence/eir-persistence.repository';
import { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import { EirUploadService } from '../eir-upload/eir-upload.service';
import { OcrTravelTimesClient } from '../integrations/ocr-travel-times.client';
import { OcrValidationClient } from '../integrations/ocr-validation.client';
import { PrismaService } from '../prisma/prisma.service';
import { EirWorkflowAdmission } from './eir-workflow.admission';
import {
  EirLocalDemoController,
  EirLocalDemoGuard,
} from './eir-local-demo.controller';
import { EirLocalDemoService } from './eir-local-demo.service';
import { EirWorkflowService } from './eir-workflow.service';
import { createHash } from 'node:crypto';

describe('EirLocalDemoController full local-store lifecycle', () => {
  let app: INestApplication | undefined;
  let tempDir: string;

  const pdfBytes = Buffer.from('%PDF-1.4\nsynthetic test\n%%EOF');
  const sha256 = createHash('sha256').update(pdfBytes).digest('hex');

  const uploads = {
    extract: jest.fn().mockResolvedValue({
      contract_version: '0.3-proposed',
      file_id: '11111111-1111-4111-8111-111111111111',
      content_sha256: sha256,
      source_kind: 'pdf_text',
      page_count: 1,
      engine: { name: 'pdfplumber', version: '0.11.0' },
      timings_ms: { total: 12.5 },
      synthetic_marker_detected: true,
      records: [
        {
          page: 1,
          status: 'pending',
          extracted_fields: {
            container_number: 'IBDU1756438',
            size_type_code: '20GP',
            teu: 1,
            issuer_code: 'ICD001',
            transaction_type: 'GATE_OUT',
            node_id: 'ICD001_GATE',
            event_time_utc: '2026-10-12T01:35:00Z',
            event_time_raw: '12/10/2026 08:35',
            vehicle_mode: 'barge',
          },
          confidence_by_field: { container_number: 1.0 },
          validation_errors: [],
          suggestions: [],
          needs_review_fields: ['event_time_utc'],
          review_required: true,
          review_reasons: ['EVENT_TIME_UNCONFIRMED'],
          can_confirm: false,
          masked_image: null,
        },
      ],
    }),
  };

  const ocrValidation = {
    validate: jest
      .fn()
      .mockImplementation((req: { event_time_confirmed?: boolean }) =>
        Promise.resolve({
          contract_version: '0.3-proposed',
          validation_errors: [],
          suggestions: [],
          review_required: req.event_time_confirmed !== true,
          review_reasons:
            req.event_time_confirmed === true ? [] : ['EVENT_TIME_UNCONFIRMED'],
          can_confirm: req.event_time_confirmed === true,
        }),
      ),
  };

  const travelTimes = {
    compute: jest.fn().mockResolvedValue({
      contract_version: '0.3-proposed',
      counts: {
        received: 1,
        confirmed: 1,
        not_confirmed: 0,
        paired: 0,
        excluded: 1,
      },
      pairs: [],
      excluded: [{ record_id: 'r1', reason: 'MISSING_COUNTERPART' }],
      summary: [],
    }),
  };

  async function start(enabled: boolean) {
    const storePath = join(tempDir, 'eir-store.json');
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (env) =>
            validateEnvironment({
              ...env,
              NODE_ENV: 'test',
              EIR_LOCAL_DEMO_ENABLED: String(enabled),
              EIR_LOCAL_STORE_PATH: storePath,
            }),
        }),
      ],
      controllers: [EirLocalDemoController],
      providers: [
        EirWorkflowAdmission,
        EirLocalDemoGuard,
        EirWorkflowService,
        EirLocalDemoService,
        EirPersistenceService,
        EirPersistenceRepository,
        EirReviewValidationService,
        EirLifecycleService,
        { provide: PrismaService, useValue: {} },
        { provide: EirUploadService, useValue: uploads },
        { provide: OcrValidationClient, useValue: ocrValidation },
        { provide: OcrTravelTimesClient, useValue: travelTimes },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    return app.getHttpServer() as Parameters<typeof request>[0];
  }

  beforeEach(() => {
    jest.clearAllMocks();
    tempDir = mkdtempSync(join(tmpdir(), 'eir-demo-test-'));
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
    rmSync(tempDir, { recursive: true, force: true });
  });

  it('returns 404 when EIR_LOCAL_DEMO_ENABLED is false', async () => {
    const server = await start(false);
    await request(server).get('/api/v1/eirs/local-demo/status').expect(404);
    await request(server).get('/api/v1/eirs/local-demo/documents').expect(404);
  });

  it('runs upload -> preview -> validate -> confirm -> travel-times end-to-end on local store', async () => {
    const server = await start(true);
    const statusRes = await request(server)
      .get('/api/v1/eirs/local-demo/status')
      .expect(200);
    expect(statusRes.body).toMatchObject({
      enabled: true,
      storageMode: 'local_file',
    });

    const uploadRes = await request(server)
      .post('/api/v1/eirs/local-demo/documents')
      .field('dataLabel', 'synthetic')
      .attach('file', pdfBytes, {
        filename: 'sample.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const docId = (uploadRes.body as { document: { id: string } }).document.id;
    expect(uploadRes.body).toMatchObject({
      hasPreview: true,
      document: { status: 'pending', dataLabel: 'synthetic' },
    });

    const fileRes = await request(server)
      .get(`/api/v1/eirs/local-demo/documents/${docId}/file`)
      .expect(200);
    expect(Buffer.from(fileRes.body as Uint8Array).equals(pdfBytes)).toBe(true);

    const valRes = await request(server)
      .post(`/api/v1/eirs/local-demo/documents/${docId}/validate`)
      .send({
        pageNumber: 1,
        editedFields: { container_number: 'IBDU1756438' },
        eventTimeConfirmed: true,
      })
      .expect(200);
    expect(
      (valRes.body as { validation: { can_confirm: boolean } }).validation
        .can_confirm,
    ).toBe(true);

    const confirmRes = await request(server)
      .post(`/api/v1/eirs/local-demo/documents/${docId}/confirm`)
      .send({
        pages: [
          {
            pageNumber: 1,
            editedFields: { container_number: 'IBDU1756438' },
            eventTimeConfirmed: true,
          },
        ],
      })
      .expect(200);
    expect(confirmRes.body).toMatchObject({
      document: { id: docId, status: 'confirmed' },
    });

    const travelRes = await request(server)
      .get('/api/v1/eirs/local-demo/travel-times')
      .expect(200);
    expect(travelTimes.compute).toHaveBeenCalledTimes(1);
    expect(
      (travelRes.body as { request: { records: Array<{ status: string }> } })
        .request.records[0]?.status,
    ).toBe('confirmed');
  });
});
