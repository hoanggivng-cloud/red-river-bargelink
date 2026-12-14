import { setupApp } from '../setup';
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

function payload(response: request.Response): {
  document: { id: string; status: string };
  snapshot: {
    latestAttemptNumber: number;
    snapshotHash: string;
    reviewRevision: number;
  };
  audit: unknown[];
  data: unknown[];
} {
  return response.body as ReturnType<typeof payload>;
}
function browserRequest(server: Parameters<typeof request>[0]) {
  return {
    get: (url: string) =>
      request(server).get(url).set('Origin', 'http://127.0.0.1:5173'),
    post: (url: string) =>
      request(server).post(url).set('Origin', 'http://127.0.0.1:5173'),
  };
}
function tokens(snapshot: {
  latestAttemptNumber: number;
  snapshotHash: string;
  reviewRevision: number;
}) {
  return {
    sourceAttemptNumber: snapshot.latestAttemptNumber,
    expectedSnapshotHash: snapshot.snapshotHash,
    expectedRevision: snapshot.reviewRevision,
  };
}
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

  async function start(
    enabled: boolean,
    originEnvironment: Record<string, unknown> = {},
  ) {
    const storePath = join(tempDir, 'eir-local-demo', 'eir-store.json');
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (env) =>
            validateEnvironment({
              ...env,
              NODE_ENV: 'test',
              FRONTEND_ORIGIN: 'http://127.0.0.1:5173',
              ...originEnvironment,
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
    setupApp(app);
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
    await browserRequest(server)
      .get('/api/v1/eirs/local-demo/status')
      .expect(404);
    await browserRequest(server)
      .get('/api/v1/eirs/local-demo/documents')
      .expect(404);
  });

  it('runs upload -> preview -> validate -> confirm -> travel-times end-to-end on local store', async () => {
    const server = await start(true);
    const statusRes = await browserRequest(server)
      .get('/api/v1/eirs/local-demo/status')
      .expect(200);
    expect(statusRes.body).toMatchObject({
      enabled: true,
      storageMode: 'local_file',
    });

    const uploadRes = await browserRequest(server)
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

    const fileRes = await browserRequest(server)
      .get(`/api/v1/eirs/local-demo/documents/${docId}/file`)
      .expect(200);
    expect(Buffer.from(fileRes.body as Uint8Array).equals(pdfBytes)).toBe(true);

    const valRes = await browserRequest(server)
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

    const confirmRes = await browserRequest(server)
      .post(`/api/v1/eirs/local-demo/documents/${docId}/confirm`)
      .send({
        ...tokens(payload(uploadRes).snapshot),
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

    const travelRes = await browserRequest(server)
      .get('/api/v1/eirs/local-demo/travel-times')
      .expect(200);
    expect(travelTimes.compute).toHaveBeenCalledTimes(1);
    expect(
      (travelRes.body as { request: { records: Array<{ status: string }> } })
        .request.records[0]?.status,
    ).toBe('confirmed');
  });
  async function uploadTest(server: Parameters<typeof request>[0]) {
    return browserRequest(server)
      .post('/api/v1/eirs/local-demo/documents')
      .field('dataLabel', 'synthetic')
      .attach('file', pdfBytes, {
        filename: 'synthetic.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
  }
  const pages = [
    {
      pageNumber: 1,
      editedFields: { container_number: 'IBDU1756438' },
      eventTimeConfirmed: true,
    },
  ];
  it('requires complete snapshot for both review actions', async () => {
    const server = await start(true),
      up = await uploadTest(server),
      base = `/api/v1/eirs/local-demo/documents/${payload(up).document.id}`;
    for (const action of ['confirm', 'reject'])
      for (const key of [
        'sourceAttemptNumber',
        'expectedRevision',
        'expectedSnapshotHash',
      ]) {
        const requestBody: Record<string, unknown> = {
          ...tokens(payload(up).snapshot),
          pages,
          reason: 'test',
        };
        delete requestBody[key];
        await browserRequest(server)
          .post(`${base}/${action}`)
          .send(requestBody)
          .expect(400);
      }
    const read = await browserRequest(server).get(base).expect(200);
    expect(payload(read).audit).toEqual([]);
  });
  it('rejects stale attempt, stale revision and modified hash without terminal changes', async () => {
    const server = await start(true),
      up = await uploadTest(server),
      base = `/api/v1/eirs/local-demo/documents/${payload(up).document.id}`;
    for (const action of ['confirm', 'reject'])
      for (const patch of [
        { sourceAttemptNumber: 2 },
        { expectedRevision: 1 },
        { expectedSnapshotHash: 'f'.repeat(64) },
      ]) {
        await browserRequest(server)
          .post(`${base}/${action}`)
          .send({
            ...tokens(payload(up).snapshot),
            ...patch,
            pages,
            reason: 'test',
          })
          .expect(409);
      }
    const read = await browserRequest(server).get(base).expect(200);
    expect(payload(read).audit).toEqual([]);
    expect(payload(read).document.status).toBe('pending');
  });
  it('persists confirm/reject audit, ignores forged actor and returns 409 for duplicates', async () => {
    const server = await start(true);
    for (const action of ['confirm', 'reject']) {
      const up = await uploadTest(server),
        base = `/api/v1/eirs/local-demo/documents/${payload(up).document.id}`,
        body = {
          ...tokens(payload(up).snapshot),
          pages,
          reason: 'synthetic rejection',
          actorId: 'forged',
          actorVerification: 'verified',
          actorSource: 'session',
        };
      const result = await browserRequest(server)
        .post(`${base}/${action}`)
        .send(body)
        .expect(200);
      expect(payload(result).audit).toHaveLength(1);
      expect(payload(result).audit[0]).toMatchObject({
        eventType: action === 'confirm' ? 'confirmed' : 'rejected',
        actorVerification: 'unverified',
        actorSource: 'local_demo',
        revision: 1,
        sourceAttemptNumber: 1,
      });
      await browserRequest(server)
        .post(`${base}/${action}`)
        .send(body)
        .expect(409);
      const read = await browserRequest(server).get(base).expect(200);
      expect(payload(read).audit).toHaveLength(1);
    }
  });
  it('serializes same-document HTTP confirm/reject and retains different-document reviews', async () => {
    const server = await start(true),
      up = await uploadTest(server),
      base = `/api/v1/eirs/local-demo/documents/${payload(up).document.id}`;
    const results = await Promise.all(
      ['confirm', 'reject'].map((action) =>
        browserRequest(server)
          .post(`${base}/${action}`)
          .send({ ...tokens(payload(up).snapshot), pages, reason: 'race' }),
      ),
    );
    expect(results.map((x) => x.status).sort()).toEqual([200, 409]);
    const docs = await Promise.all([uploadTest(server), uploadTest(server)]);
    const reviews = await Promise.all(
      docs.map((d) =>
        browserRequest(server)
          .post(
            `/api/v1/eirs/local-demo/documents/${payload(d).document.id}/reject`,
          )
          .send({ ...tokens(payload(d).snapshot), reason: 'different doc' }),
      ),
    );
    expect(reviews.map((x) => x.status)).toEqual([200, 200]);
    for (const d of docs) {
      const read = await browserRequest(server)
        .get(`/api/v1/eirs/local-demo/documents/${payload(d).document.id}`)
        .expect(200);
      expect(payload(read).audit).toHaveLength(1);
    }
  });
  it('rejects forged provenance, absent or foreign Origin before writing', async () => {
    const server = await start(true);
    for (const label of ['real', 'estimated', 'VERIFIED'])
      await browserRequest(server)
        .post('/api/v1/eirs/local-demo/documents')
        .field('dataLabel', label)
        .attach('file', pdfBytes, {
          filename: 'test.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);
    await request(server)
      .post('/api/v1/eirs/local-demo/seed-travel-pair')
      .expect(403);
    await request(server)
      .post('/api/v1/eirs/local-demo/seed-travel-pair')
      .set('Origin', 'https://evil.example')
      .expect(403);
    expect(uploads.extract).not.toHaveBeenCalled();
  });
  it('does not create false audit on failed OCR and recovers on next request', async () => {
    const server = await start(true);
    uploads.extract.mockRejectedValueOnce(new Error('synthetic OCR failure'));
    await browserRequest(server)
      .post('/api/v1/eirs/local-demo/documents')
      .attach('file', pdfBytes, {
        filename: 'test.pdf',
        contentType: 'application/pdf',
      })
      .expect(500);
    const list = await browserRequest(server)
      .get('/api/v1/eirs/local-demo/documents')
      .expect(200);
    expect(payload(list).data).toEqual([]);
    const up = await uploadTest(server);
    expect(payload(up).audit).toEqual([]);
    await browserRequest(server)
      .post(
        '/api/v1/eirs/local-demo/documents/00000000-0000-4000-8000-000000000001/reject',
      )
      .send({ ...tokens(payload(up).snapshot), reason: 'absent' })
      .expect(404);
  });
  it('shares normalized multi-origin CORS config but keeps EIR mutations loopback-only', async () => {
    const server = await start(true, {
      FRONTEND_ORIGINS:
        ' http://localhost:5173,http://127.0.0.1:5173,http://[::1]:5173,http://192.168.1.20:5173,https://staging.example.com,http://localhost:5173 ',
      FRONTEND_ORIGIN: 'http://legacy.example.com',
    });
    for (const origin of [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://[::1]:5173',
    ]) {
      await request(server)
        .options('/api/v1/eirs/local-demo/documents')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .expect(204)
        .expect('Access-Control-Allow-Origin', origin);
      // localhost browser -> 127.0.0.1 API can legitimately have cross-site Fetch Metadata.
      await request(server)
        .post('/api/v1/eirs/local-demo/documents')
        .set('Origin', origin)
        .set('Sec-Fetch-Site', 'cross-site')
        .field('dataLabel', 'synthetic')
        .attach('file', pdfBytes, {
          filename: 'synthetic.pdf',
          contentType: 'application/pdf',
        })
        .expect(201)
        .expect('Access-Control-Allow-Origin', origin);
    }
    const count = uploads.extract.mock.calls.length;
    for (const origin of [
      undefined,
      'null',
      'http://127.0.0.1:5174',
      'https://evil.example',
      'http://legacy.example.com',
      'http://192.168.1.20:5173',
      'https://staging.example.com',
    ]) {
      const req = request(server).post('/api/v1/eirs/local-demo/documents');
      if (origin !== undefined) req.set('Origin', origin);
      await req
        .field('dataLabel', 'synthetic')
        .attach('file', pdfBytes, {
          filename: 'synthetic.pdf',
          contentType: 'application/pdf',
        })
        .expect(403);
    }
    expect(uploads.extract.mock.calls.length).toBe(count);
  });
  it('keeps reads available without Origin but requires Origin for mutations', async () => {
    const server = await start(true);
    await request(server).get('/api/v1/eirs/local-demo/status').expect(200);
    await request(server).post('/api/v1/eirs/local-demo/documents').expect(403);
  });
});
