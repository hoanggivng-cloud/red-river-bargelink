import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import { HttpExceptionFilter } from '../common/http-exception.filter';
import { setupApp } from '../setup';
import {
  EirWorkflowAccessGuard,
  EirWorkflowAdmission,
} from './eir-workflow.admission';
import { EirWorkflowController } from './eir-workflow.controller';
import { EirWorkflowService } from './eir-workflow.service';

const TOKEN = 'local-eir-workflow-test-token-32-bytes';
const BASE = '/api/v1/eirs/workflow';
const ID = '21dc8069-1786-4a8c-85e5-ecf1d839d051';

function httpServer(app: INestApplication): Parameters<typeof request>[0] {
  return app.getHttpServer() as Parameters<typeof request>[0];
}

describe('EirWorkflowController local HTTP boundary', () => {
  let app: INestApplication;
  const workflow = { uploadAndPersist: jest.fn(), readDocument: jest.fn() };
  const review = { validateCandidate: jest.fn() };
  const lifecycle = { confirm: jest.fn(), reject: jest.fn() };

  async function start(enabled: boolean) {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (env) =>
            validateEnvironment({
              ...env,
              NODE_ENV: 'test',
              EIR_UPLOAD_ENABLED: enabled,
              EIR_REVIEW_MUTATIONS_ENABLED: enabled,
              EIR_UPLOAD_DEV_TOKEN: TOKEN,
            }),
        }),
      ],
      controllers: [EirWorkflowController],
      providers: [
        EirWorkflowAccessGuard,
        EirWorkflowAdmission,
        { provide: EirWorkflowService, useValue: workflow },
        { provide: EirReviewValidationService, useValue: review },
        { provide: EirLifecycleService, useValue: lifecycle },
      ],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  }

  beforeEach(() => jest.resetAllMocks());
  afterEach(async () => app?.close());

  it('hides every route unless both local feature gates are enabled', async () => {
    await start(false);
    await request(httpServer(app)).get(`${BASE}/${ID}`).expect(404);
    await request(httpServer(app)).post(`${BASE}/${ID}/confirm`).expect(404);
    expect(workflow.readDocument).not.toHaveBeenCalled();
  });

  it('requires the operator token and admits a loopback request with the token', async () => {
    await start(true);
    workflow.readDocument.mockResolvedValue({
      document: {
        id: ID,
        shipmentId: null,
        originalFilename: null,
        mimeType: 'image/png',
        fileSizeBytes: 4n,
        sha256: 'a'.repeat(64),
        status: 'pending',
        dataLabel: 'synthetic',
        uploadedAt: new Date('2026-12-10T00:00:00Z'),
        confirmedAt: null,
        confirmedFields: null,
      },
      attempts: [],
      audit: [],
      snapshot: null,
    });
    await request(httpServer(app)).get(`${BASE}/${ID}`).expect(401);
    const response = await request(httpServer(app))
      .get(`${BASE}/${ID}`)
      .set('x-eir-upload-token', TOKEN)
      .expect(200);
    const responseBody = response.body as {
      document: { fileSizeBytes: string };
    };
    expect(responseBody.document.fileSizeBytes).toBe('4');
    expect(workflow.readDocument).toHaveBeenCalledWith(ID);
  });

  it('returns 401 for a wrong token and does not invoke workflow handlers', async () => {
    await start(true);
    await request(httpServer(app))
      .post(`${BASE}/${ID}/reject`)
      .set('x-eir-upload-token', 'wrong')
      .send({ reason: 'synthetic' })
      .expect(401);
    expect(lifecycle.reject).not.toHaveBeenCalled();
  });

  it('validates multipart fields, persists after extraction orchestration, and maps the create response', async () => {
    await start(true);
    const doc = {
      id: ID,
      shipmentId: null,
      originalFilename: 'synthetic.png',
      mimeType: 'image/png',
      fileSizeBytes: 4n,
      sha256: 'a'.repeat(64),
      status: 'pending',
      dataLabel: 'synthetic',
      uploadedAt: new Date('2026-12-10T00:00:00Z'),
      confirmedAt: null,
      confirmedFields: null,
    };
    workflow.uploadAndPersist.mockImplementation(
      ({ file, dataLabel }: { file: Express.Multer.File; dataLabel: string }) =>
        Promise.resolve({
          document: { ...doc, originalFilename: file.originalname, dataLabel },
          attemptNumber: 1,
          ocrResult: { contract_version: '0.3-proposed', records: [] },
          snapshot: { latestAttemptNumber: 1 },
        }),
    );
    const response = await request(httpServer(app))
      .post(BASE)
      .set('x-eir-upload-token', TOKEN)
      .field('dataLabel', 'synthetic')
      .attach('file', Buffer.from('synthetic bytes'), {
        filename: 'synthetic.png',
        contentType: 'image/png',
      })
      .expect(201);
    expect(workflow.uploadAndPersist).toHaveBeenCalledWith(
      expect.objectContaining({ dataLabel: 'synthetic' }),
      undefined,
    );
    const responseBody = response.body as {
      document: { fileSizeBytes: string; status: string };
    };
    expect(responseBody.document.fileSizeBytes).toBe('4');
    expect(responseBody.document.status).toBe('pending');
  });

  it('rejects unknown multipart properties and request body keys', async () => {
    await start(true);
    await request(httpServer(app))
      .post(BASE)
      .set('x-eir-upload-token', TOKEN)
      .field('dataLabel', 'synthetic')
      .field('storageKey', 'fake/path')
      .attach('file', Buffer.from('synthetic bytes'), {
        filename: 'synthetic.png',
        contentType: 'image/png',
      })
      .expect(400);
    await request(httpServer(app))
      .post(`${BASE}/${ID}/validate`)
      .set('x-eir-upload-token', TOKEN)
      .send({ expectedAttemptNumber: 1, clientUserId: 'fake' })
      .expect(400);
    expect(workflow.uploadAndPersist).not.toHaveBeenCalled();
    expect(review.validateCandidate).not.toHaveBeenCalled();
  });

  it('maps page validation and lifecycle command requests to the existing internal services', async () => {
    await start(true);
    review.validateCandidate.mockResolvedValue({
      validation: { can_confirm: true },
    });
    lifecycle.confirm.mockResolvedValue({ status: 'confirmed', revision: 1 });
    lifecycle.reject.mockResolvedValue({ status: 'rejected', revision: 1 });
    await request(httpServer(app))
      .post(`${BASE}/${ID}/validate`)
      .set('x-eir-upload-token', TOKEN)
      .send({
        expectedAttemptNumber: 1,
        expectedContentSha256: 'a'.repeat(64),
        pageNumber: 1,
        editedFields: { container_number: 'CSQU3054383' },
      })
      .expect(200);
    await request(httpServer(app))
      .post(`${BASE}/${ID}/confirm`)
      .set('x-eir-upload-token', TOKEN)
      .send({
        expectedAttemptNumber: 1,
        expectedSnapshotHash: 'b'.repeat(64),
        expectedRevision: 0,
        pages: [
          { pageNumber: 1, editedFields: { container_number: 'CSQU3054383' } },
        ],
      })
      .expect(200);
    await request(httpServer(app))
      .post(`${BASE}/${ID}/reject`)
      .set('x-eir-upload-token', TOKEN)
      .send({
        expectedAttemptNumber: 1,
        expectedSnapshotHash: 'b'.repeat(64),
        expectedRevision: 0,
        reason: 'Synthetic rejection reason',
      })
      .expect(200);
    expect(review.validateCandidate).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: ID }),
    );
    expect(lifecycle.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: ID }),
      undefined,
    );
    expect(lifecycle.reject).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: ID }),
      undefined,
    );
  });
});
