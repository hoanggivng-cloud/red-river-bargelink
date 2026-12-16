import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import { EirPersistenceRepository } from '../eir-persistence/eir-persistence.repository';
import { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import {
  EirUploadAccessGuard,
  EirUploadAdmission,
} from '../eir-upload/eir-upload.admission';
import { EirUploadController } from '../eir-upload/eir-upload.controller';
import { EirUploadService } from '../eir-upload/eir-upload.service';
import {
  EirBrowserReadController,
  EirBrowserReadGuard,
} from './eir-browser-read.controller';
import {
  EirWorkflowAccessGuard,
  EirWorkflowAdmission,
} from './eir-workflow.admission';
import { EirWorkflowController } from './eir-workflow.controller';
import { EirWorkflowService } from './eir-workflow.service';

/**
 * Wires the real research-read controller, guards, workflow service and
 * lifecycle service together; only persistence, OCR and review-validation
 * collaborators are stubbed. This reproduces the research-demo configuration
 * (browser read on, review mutations and upload off), where the detail route
 * used to fail with EIR_REVIEW_MUTATIONS_DISABLED.
 */
const READ = '/api/v1/eirs/research-read/documents';
const ID = '21dc8069-1786-4a8c-85e5-ecf1d839d051';
const uploadedAt = new Date('2026-12-10T00:00:00.000Z');
const syntheticDocument = {
  id: ID,
  originalFilename: 'synthetic-eir.pdf',
  mimeType: 'application/pdf',
  status: 'rejected',
  dataLabel: 'synthetic',
  uploadedAt,
  confirmedAt: null,
  sha256: 'a'.repeat(64),
};

describe('EIR research-read boundary (read allowed, mutations blocked)', () => {
  let app: INestApplication | undefined;
  const persistence = {
    listRecentSyntheticDocuments: jest.fn(),
    readDocumentHistory: jest.fn(),
    createPending: jest.fn(),
  };
  const repository = {
    findDocumentStatus: jest.fn(),
    findReviewAudits: jest.fn(),
    confirmPendingDocument: jest.fn(),
    rejectPendingDocument: jest.fn(),
  };
  const review = {
    loadPendingHistory: jest.fn(),
    validateCandidate: jest.fn(),
  };
  const uploads = { extract: jest.fn() };

  async function start(settings: Record<string, unknown>) {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (env) => validateEnvironment({ ...env, ...settings }),
        }),
      ],
      controllers: [
        EirBrowserReadController,
        EirWorkflowController,
        EirUploadController,
      ],
      providers: [
        EirBrowserReadGuard,
        EirWorkflowAccessGuard,
        EirWorkflowAdmission,
        EirUploadAccessGuard,
        EirUploadAdmission,
        EirWorkflowService,
        EirLifecycleService,
        { provide: EirPersistenceService, useValue: persistence },
        { provide: EirPersistenceRepository, useValue: repository },
        { provide: EirReviewValidationService, useValue: review },
        { provide: EirUploadService, useValue: uploads },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
    return app.getHttpServer() as Parameters<typeof request>[0];
  }

  const researchDemo = {
    NODE_ENV: 'development',
    EIR_BROWSER_READ_ENABLED: 'true',
    EIR_REVIEW_MUTATIONS_ENABLED: 'false',
    EIR_UPLOAD_ENABLED: 'false',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    persistence.listRecentSyntheticDocuments.mockResolvedValue([
      syntheticDocument,
    ]);
    persistence.readDocumentHistory.mockResolvedValue([
      {
        document: syntheticDocument,
        attemptNumber: 1,
        ocrResult: { records: [{ page: 1 }] },
      },
    ]);
    repository.findDocumentStatus.mockResolvedValue('rejected');
    repository.findReviewAudits.mockResolvedValue([
      {
        id: 'b2dc8069-1786-4a8c-85e5-ecf1d839d052',
        eventType: 'rejected',
        occurredAt: new Date('2026-12-10T01:00:00.000Z'),
        sourceAttemptNumber: 1,
        revision: 1,
        resultingStatus: 'rejected',
        reason: 'synthetic test reason',
        actorVerification: 'unverified',
        actorSource: 'local_demo',
      },
    ]);
  });

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('lists synthetic documents with read permission', async () => {
    const server = await start(researchDemo);
    const response = await request(server).get(READ).expect(200);
    expect((response.body as { data: unknown[] }).data).toHaveLength(1);
    expect(persistence.listRecentSyntheticDocuments).toHaveBeenCalledWith(20);
  });

  it('reads document detail and audit history with read permission only', async () => {
    const server = await start(researchDemo);
    const response = await request(server).get(`${READ}/${ID}`).expect(200);
    const body = response.body as {
      document: { id: string; dataLabel: string };
      audit: Array<{ eventType: string; revision: number }>;
    };
    expect(body.document).toMatchObject({ id: ID, dataLabel: 'synthetic' });
    expect(body.audit).toEqual([
      expect.objectContaining({ eventType: 'rejected', revision: 1 }),
    ]);
    expect(repository.findReviewAudits).toHaveBeenCalledWith(ID);
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
    expect(repository.rejectPendingDocument).not.toHaveBeenCalled();
  });

  it('hides list and detail when the browser-read flag is disabled', async () => {
    const server = await start({
      ...researchDemo,
      EIR_BROWSER_READ_ENABLED: 'false',
    });
    await request(server).get(READ).expect(404);
    await request(server).get(`${READ}/${ID}`).expect(404);
    expect(persistence.listRecentSyntheticDocuments).not.toHaveBeenCalled();
    expect(persistence.readDocumentHistory).not.toHaveBeenCalled();
  });

  it('refuses to enable browser read in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://user:password@localhost:5432/test',
        EIR_BROWSER_READ_ENABLED: 'true',
      }),
    ).toThrow(
      'EIR_BROWSER_READ_ENABLED is allowed only in development or test.',
    );
  });

  it('keeps review mutations blocked while browser read is enabled', async () => {
    const server = await start(researchDemo);
    const snapshot = {
      expectedAttemptNumber: 1,
      expectedSnapshotHash: 'b'.repeat(64),
      expectedRevision: 0,
    };
    await request(server)
      .post(`/api/v1/eirs/workflow/${ID}/confirm`)
      .send({ ...snapshot, pages: [] })
      .expect(404);
    await request(server)
      .post(`/api/v1/eirs/workflow/${ID}/reject`)
      .send({ ...snapshot, reason: 'synthetic test reason' })
      .expect(404);
    await request(server)
      .post(`/api/v1/eirs/workflow/${ID}/validate`)
      .send({})
      .expect(404);
    expect(repository.confirmPendingDocument).not.toHaveBeenCalled();
    expect(repository.rejectPendingDocument).not.toHaveBeenCalled();
    expect(review.validateCandidate).not.toHaveBeenCalled();
  });

  it('keeps uploads blocked while browser read is enabled', async () => {
    const server = await start(researchDemo);
    await request(server)
      .post('/api/v1/eirs/workflow')
      .attach('file', Buffer.from('%PDF-1.4 synthetic'), {
        filename: 'synthetic.pdf',
        contentType: 'application/pdf',
      })
      .expect(404);
    await request(server)
      .post('/api/v1/eirs/extract')
      .attach('file', Buffer.from('%PDF-1.4 synthetic'), {
        filename: 'synthetic.pdf',
        contentType: 'application/pdf',
      })
      .expect(404);
    expect(uploads.extract).not.toHaveBeenCalled();
    expect(persistence.createPending).not.toHaveBeenCalled();
  });
});
