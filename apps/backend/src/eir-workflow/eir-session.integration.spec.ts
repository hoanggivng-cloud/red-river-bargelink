import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import request from 'supertest';
import type { Server } from 'node:http';
import { AuthModule } from '../auth/auth.module';
import { AuthService } from '../auth/auth.service';
import { BusinessAuthorizationGuard } from '../auth/business-authorization.guard';
import { testAuthConfig } from '../auth/auth.test-fixture';
import { validateEnvironment } from '../config/environment';
import { PrismaService } from '../prisma/prisma.service';
import { EirWorkflowModule } from './eir-workflow.module';
import {
  OcrExtractionClient,
  type OcrExtractResponse,
} from '../integrations/ocr-extraction.client';
import { OcrValidationClient } from '../integrations/ocr-validation.client';
import { setupApp } from '../setup';
const database = process.env.F14_AUTH_TEST_DATABASE_URL;
if (process.env.F14_AUTH_TEST_REQUIRED === '1' && !database)
  throw new Error('M5.1 disposable DB required');
if (database) {
  const u = new URL(database);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !decodeURIComponent(u.pathname).endsWith('_test') ||
    ['55434', '55439'].includes(u.port)
  )
    throw new Error('Unsafe M5.1 DB');
}
const integration = database ? describe : describe.skip;
jest.setTimeout(30000);
function syntheticPng(): Buffer {
  const buffer = Buffer.alloc(45);
  buffer.set(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(1, 16);
  buffer.writeUInt32BE(1, 20);
  buffer.write('IEND', 37, 'ascii');
  return buffer;
}

function extraction(bytes: Buffer): OcrExtractResponse {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    contract_version: '0.3-proposed',
    file_id: randomUUID(),
    content_sha256: sha256,
    source_kind: 'image',
    page_count: 2,
    engine: { name: 'synthetic-ocr', version: 'test' },
    timings_ms: { total: 1 },
    synthetic_marker_detected: true,
    records: [1, 2].map((page) => ({
      page,
      status: 'pending',
      extracted_fields: {
        container_number: null,
        size_type_code: null,
        teu: null,
        issuer_code: null,
        transaction_type: null,
        node_id: null,
        event_time_utc: null,
        event_time_raw: null,
        vehicle_mode: null,
      },
      confidence_by_field: { container_number: 0.4 },
      validation_errors: [],
      suggestions: [
        { field: 'container_number', value: 'ABCD', reason: 'synthetic' },
      ],
      needs_review_fields: ['container_number'],
      review_required: true,
      review_reasons: ['LOW_CONFIDENCE'],
      can_confirm: false,
      masked_image: null,
    })),
  };
}

integration(
  'M5.1 actual NestJS HTTP authorization and PostgreSQL persistence',
  () => {
    let app: INestApplication,
      server: Server,
      db: PrismaService,
      auth: AuthService,
      config: ConfigService;
    const origin = 'http://127.0.0.1:5199',
      base = '/api/v1/eirs/session/documents',
      password = randomBytes(24).toString('base64url');
    const users: Array<{ id: string; name: string }> = [],
      docs: string[] = [];
    const extract = jest
      .fn()
      .mockImplementation((bytes: Uint8Array) =>
        Promise.resolve(extraction(Buffer.from(bytes))),
      );
    const validate = jest.fn().mockResolvedValue({
      contract_version: '0.3-proposed',
      validation_errors: [],
      suggestions: [],
      review_required: true,
      review_reasons: ['SYNTHETIC_REVIEW'],
      can_confirm: true,
    });
    type Login = { cookie: string; csrf: string };
    let uploader: Login, reviewer: Login, both: Login, viewer: Login;
    async function login(index: number): Promise<Login> {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-F14-Client', 'browser-v1')
        .send({ username: users[index].name, password })
        .expect(200);
      return {
        cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(
          ';',
        )[0],
        csrf: (res.body as { csrfToken: string }).csrfToken,
      };
    }
    const post = (path: string, user: Login) =>
      request(server)
        .post(path)
        .set('Origin', origin)
        .set('Cookie', user.cookie)
        .set('X-CSRF-Token', user.csrf);
    const get = (path: string, user: Login) =>
      request(server).get(path).set('Cookie', user.cookie);
    beforeAll(async () => {
      const settings = validateEnvironment({
        ...testAuthConfig(database),
        EIR_SESSION_WORKFLOW_ENABLED: 'true',
      });
      const module = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            ignoreEnvVars: true,
            load: [() => settings],
          }),
          AuthModule,
          EirWorkflowModule,
        ],
        providers: [
          { provide: APP_GUARD, useExisting: BusinessAuthorizationGuard },
        ],
      })
        .overrideProvider(OcrExtractionClient)
        .useValue({ extract })
        .overrideProvider(OcrValidationClient)
        .useValue({ validate })
        .compile();
      app = module.createNestApplication();
      setupApp(app);
      await app.init();
      server = app.getHttpServer() as Server;
      db = app.get(PrismaService);
      auth = app.get(AuthService);
      config = app.get(ConfigService);
      for (const roles of [
        ['OCR_UPLOADER'],
        ['EIR_REVIEWER'],
        ['OCR_UPLOADER', 'EIR_REVIEWER'],
        ['VIEWER'],
      ] as const) {
        const name = 'm51-' + randomUUID();
        const user = await auth.bootstrapUser({
          username: name,
          displayName: 'Synthetic M5.1 fixture',
          password,
          roles: [...roles],
        });
        users.push({ id: user.id, name });
      }
      uploader = await login(0);
      reviewer = await login(1);
      both = await login(2);
      viewer = await login(3);
    });
    afterAll(async () => {
      await db.eirReviewAudit.deleteMany({ where: { eirId: { in: docs } } });
      await db.banGhiEir.deleteMany({ where: { eirId: { in: docs } } });
      await db.phieuEir.deleteMany({ where: { id: { in: docs } } });
      const ids = users.map((u) => u.id);
      await db.authEvent.deleteMany({
        where: {
          OR: [{ actorUserId: { in: ids } }, { targetUserId: { in: ids } }],
        },
      });
      await db.authSession.deleteMany({ where: { userId: { in: ids } } });
      await db.authUser.deleteMany({ where: { id: { in: ids } } });
      await app.close();
    });
    type Detail = {
      document: { id: string };
      snapshot: {
        latestAttemptNumber: number;
        snapshotHash: string;
        reviewRevision: number;
      };
      audit: Array<{ actorVerification: string; actorSource: string }>;
    };
    async function upload(user = uploader) {
      const response = await post(base, user)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'synthetic.png',
          contentType: 'image/png',
        })
        .expect(201);
      const detail = response.body as Detail;
      docs.push(detail.document.id);
      return detail;
    }
    function snapshot(d: Detail) {
      return {
        expectedAttemptNumber: d.snapshot.latestAttemptNumber,
        expectedSnapshotHash: d.snapshot.snapshotHash,
        expectedRevision: d.snapshot.reviewRevision,
      };
    }
    test('uploader session persists trusted user and reviewer commits verified confirm', async () => {
      const d = await upload();
      expect(
        (await db.phieuEir.findUniqueOrThrow({ where: { id: d.document.id } }))
          .uploaderUserId,
      ).toBe(users[0].id);
      const pages = [1, 2].map((pageNumber) => ({
        pageNumber,
        editedFields: {
          container_number: 'CSQU3054383',
          event_time_utc: '2026-12-10T10:00:00Z',
        },
        eventTimeConfirmed: true,
      }));
      await post(base + '/' + d.document.id + '/confirm', reviewer)
        .send({ ...snapshot(d), pages })
        .expect(200);
      const event = await db.eirReviewAudit.findFirstOrThrow({
        where: { eirId: d.document.id },
      });
      expect(event).toMatchObject({
        actorId: users[1].id,
        reviewerUserId: users[1].id,
        actorVerification: 'verified',
        actorSource: 'session',
        eventType: 'confirmed',
      });
      const detail = await get(base + '/' + d.document.id, reviewer).expect(
        200,
      );
      expect((detail.body as Detail).audit[0]).toMatchObject({
        actorVerification: 'verified',
        actorSource: 'session',
      });
      expect(JSON.stringify(detail.body)).not.toContain('reviewerUserId');
    });
    test('reviewer cannot upload; uploader cannot review', async () => {
      const before = await db.phieuEir.count();
      await post(base, reviewer)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), 'synthetic.png')
        .expect(403);
      expect(await db.phieuEir.count()).toBe(before);
      const d = await upload();
      await post(base + '/' + d.document.id + '/reject', uploader)
        .send({ ...snapshot(d), reason: 'no' })
        .expect(403);
    });
    test('self-review denied with both roles; no audit/status change', async () => {
      const d = await upload(both);
      await post(base + '/' + d.document.id + '/reject', both)
        .send({ ...snapshot(d), reason: 'no' })
        .expect(403);
      expect(
        await db.eirReviewAudit.count({ where: { eirId: d.document.id } }),
      ).toBe(0);
      expect(
        (await db.phieuEir.findUniqueOrThrow({ where: { id: d.document.id } }))
          .status,
      ).toBe('pending');
    });
    test('anonymous and viewer denied', async () => {
      await request(server)
        .post(base)
        .set('Origin', origin)
        .send({})
        .expect(401);
      await get(base, viewer).expect(403);
    });
    test.each([undefined, 'null', 'http://evil.example'])(
      'Origin %s denied before extraction',
      async (originValue) => {
        const before = extract.mock.calls.length;
        let req = request(server)
          .post(base)
          .set('Cookie', uploader.cookie)
          .set('X-CSRF-Token', uploader.csrf);
        if (originValue) req = req.set('Origin', originValue);
        await req.send({}).expect(403);
        expect(extract.mock.calls.length).toBe(before);
      },
    );
    test.each([undefined, 'invalid'])('CSRF %s denied', async (csrf) => {
      let req = request(server)
        .post(base)
        .set('Origin', origin)
        .set('Cookie', uploader.cookie);
      if (csrf) req = req.set('X-CSRF-Token', csrf);
      await req.send({}).expect(403);
    });
    test('revoked session denied', async () => {
      const session = await login(0);
      await db.authSession.updateMany({
        where: { userId: users[0].id },
        data: { revokedAt: new Date() },
      });
      await get(base, session).expect(401);
      uploader = await login(0);
    });
    test('concurrent reject/confirm and duplicate review preserve one audit', async () => {
      const d = await upload();
      const reason = { ...snapshot(d), reason: 'Synthetic rejection' };
      const pages = [1, 2].map((pageNumber) => ({
        pageNumber,
        editedFields: { container_number: 'CSQU3054383' },
        eventTimeConfirmed: true,
      }));
      const results = await Promise.all([
        post(base + '/' + d.document.id + '/reject', reviewer).send(reason),
        post(base + '/' + d.document.id + '/confirm', reviewer).send({
          ...snapshot(d),
          pages,
        }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      await post(base + '/' + d.document.id + '/reject', reviewer)
        .send(reason)
        .expect(409);
      expect(
        await db.eirReviewAudit.count({ where: { eirId: d.document.id } }),
      ).toBe(1);
    });
    test('missing snapshot/forged actor/stale snapshot rejected', async () => {
      const d = await upload();
      await post(base + '/' + d.document.id + '/reject', reviewer)
        .send({ reason: 'no' })
        .expect(400);
      await post(base + '/' + d.document.id + '/reject', reviewer)
        .send({ ...snapshot(d), reason: 'no', actorId: users[0].id })
        .expect(400);
      await post(base + '/' + d.document.id + '/reject', reviewer)
        .send({
          ...snapshot(d),
          expectedSnapshotHash: 'f'.repeat(64),
          reason: 'no',
        })
        .expect(409);
    });
    test('real labels and unmarked OCR rejected without persistence', async () => {
      const before = await db.phieuEir.count();
      await post(base, uploader)
        .field('dataLabel', 'real')
        .attach('file', syntheticPng(), {
          filename: 'bad.png',
          contentType: 'image/png',
        })
        .expect(400);
      extract.mockImplementationOnce((bytes: Uint8Array) =>
        Promise.resolve({
          ...extraction(Buffer.from(bytes)),
          synthetic_marker_detected: false,
        }),
      );
      await post(base, uploader)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'bad.png',
          contentType: 'image/png',
        })
        .expect(422);
      expect(await db.phieuEir.count()).toBe(before);
    });
    test('shipment binding is explicitly unsupported and cannot claim operational provenance', async () => {
      const before = await db.phieuEir.count();
      await post(base, uploader)
        .field('dataLabel', 'synthetic')
        .field('shipmentId', randomUUID())
        .attach('file', syntheticPng(), {
          filename: 'synthetic.png',
          contentType: 'image/png',
        })
        .expect(400);
      expect(await db.phieuEir.count()).toBe(before);
    });
    test('OCR failure creates no document or successful review', async () => {
      const before = await db.phieuEir.count();
      extract.mockRejectedValueOnce(new ServiceUnavailableException());
      await post(base, uploader)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'failed.png',
          contentType: 'image/png',
        })
        .expect(503);
      expect(await db.phieuEir.count()).toBe(before);
    });
    test('disabled session gate and legacy local-demo remain inaccessible', async () => {
      config.set('EIR_SESSION_WORKFLOW_ENABLED', false);
      try {
        await get(base, uploader).expect(404);
      } finally {
        config.set('EIR_SESSION_WORKFLOW_ENABLED', true);
      }
      await request(server)
        .get('/api/v1/eirs/local-demo/documents')
        .expect(404);
      await request(server)
        .post('/api/v1/eirs/local-demo/documents')
        .set('Origin', origin)
        .expect(404);
    });
  },
);
