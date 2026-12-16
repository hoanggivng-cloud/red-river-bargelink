import { ConfigModule } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import {
  EirBrowserReadController,
  EirBrowserReadGuard,
} from './eir-browser-read.controller';
import { EirWorkflowService } from './eir-workflow.service';

const BASE = '/api/v1/eirs/research-read/documents';
const ID = '21dc8069-1786-4a8c-85e5-ecf1d839d051';

describe('EirBrowserReadController', () => {
  let app: INestApplication;
  const workflow = {
    listRecentSyntheticDocuments: jest.fn(),
    readDocument: jest.fn(),
  };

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
              EIR_BROWSER_READ_ENABLED: enabled,
            }),
        }),
      ],
      controllers: [EirBrowserReadController],
      providers: [
        EirBrowserReadGuard,
        { provide: EirWorkflowService, useValue: workflow },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  }

  beforeEach(() => jest.resetAllMocks());
  afterEach(async () => app?.close());

  it('hides the read-only routes unless explicitly enabled', async () => {
    await start(false);
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get(BASE)
      .expect(404);
    expect(workflow.listRecentSyntheticDocuments).not.toHaveBeenCalled();
  });

  it('returns only bounded synthetic history and OCR details without a mutation token', async () => {
    await start(true);
    workflow.listRecentSyntheticDocuments.mockResolvedValue([
      {
        id: ID,
        originalFilename: 'demo.pdf',
        mimeType: 'application/pdf',
        status: 'pending',
        dataLabel: 'synthetic',
        uploadedAt: new Date('2026-12-10T00:00:00.000Z'),
        sha256: 'a'.repeat(64),
      },
    ]);
    workflow.readDocument.mockResolvedValue({
      document: {
        id: ID,
        originalFilename: 'demo.pdf',
        mimeType: 'application/pdf',
        status: 'pending',
        dataLabel: 'synthetic',
        uploadedAt: new Date('2026-12-10T00:00:00.000Z'),
        confirmedAt: null,
        sha256: 'a'.repeat(64),
      },
      attempts: [{ attemptNumber: 1, ocrResult: { records: [{ page: 1 }] } }],
      audit: [
        {
          eventType: 'rejected',
          occurredAt: new Date('2026-12-15T08:00:00Z'),
          revision: 1,
          resultingStatus: 'rejected',
          reason: 'Synthetic fixture',
          sourceAttemptNumber: 3,
          actorVerification: 'verified',
          actorSource: 'session',
          actorId: ID,
          reviewerUserId: ID,
        },
      ],
    });

    const server = app.getHttpServer() as Parameters<typeof request>[0];
    const history = await request(server).get(BASE).expect(200);
    expect(history.headers['cache-control']).toBe('no-store');
    const historyBody = history.body as {
      data: Array<{ id: string; dataLabel: string }>;
    };
    expect(historyBody.data[0].dataLabel).toBe('synthetic');
    expect(workflow.listRecentSyntheticDocuments).toHaveBeenCalledWith(20);
    const detail = await request(server).get(`${BASE}/${ID}`).expect(200);
    expect(detail.headers['cache-control']).toBe('no-store');
    const detailBody = detail.body as {
      document: { dataLabel: string };
      audit: Array<Record<string, unknown>>;
      attempts: Array<{ ocrResult: { records: unknown[] } }>;
    };
    expect(detailBody.attempts[0].ocrResult.records).toHaveLength(1);
    expect(detailBody.document.dataLabel).toBe('synthetic');
    expect(detailBody.audit[0]).toMatchObject({
      sourceAttemptNumber: 3,
      actorVerification: 'verified',
      actorSource: 'session',
    });
    expect(detailBody.audit[0]).not.toHaveProperty('actorId');
    expect(detailBody.audit[0]).not.toHaveProperty('reviewerUserId');
    expect(workflow.readDocument).toHaveBeenCalledWith(ID);
  });

  it('does not expose a non-synthetic document', async () => {
    await start(true);
    workflow.readDocument.mockResolvedValue({
      document: { dataLabel: 'real' },
      attempts: [],
      audit: [],
    });
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get(`${BASE}/${ID}`)
      .expect(404);
  });
});
