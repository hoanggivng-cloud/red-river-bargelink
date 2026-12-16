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
import { OcrTravelTimesClient } from '../integrations/ocr-travel-times.client';
import { setupApp } from '../setup';
import { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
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
  randomBytes(4).copy(buffer, 41); // distinct bytes per fixture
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
    const travel = jest.fn().mockResolvedValue({ summary: [] });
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
    const postUpload = (user: Login, key: string = randomUUID()) =>
      post(base, user).set('Idempotency-Key', key);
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
        .overrideProvider(OcrTravelTimesClient)
        .useValue({ compute: travel })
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
      await db.eirOriginalDocument.deleteMany({
        where: { eirId: { in: docs } },
      });
      await db.phieuEir.updateMany({
        where: { id: { in: docs } },
        data: { duplicateOfId: null },
      });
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
    async function upload(user = uploader, bytes = syntheticPng()) {
      const response = await postUpload(user)
        .field('dataLabel', 'synthetic')
        .attach('file', bytes, {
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
      await postUpload(reviewer)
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
      await postUpload(uploader)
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
      await postUpload(uploader)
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
      await postUpload(uploader)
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
      await postUpload(uploader)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'failed.png',
          contentType: 'image/png',
        })
        .expect(503);
      expect(await db.phieuEir.count()).toBe(before);
    });
    const pagesFor = () =>
      [1, 2].map((pageNumber) => ({
        pageNumber,
        editedFields: {
          container_number: 'CSQU3054383',
          event_time_utc: '2026-12-10T10:00:00Z',
        },
        eventTimeConfirmed: true,
      }));
    type Uploaded = Detail & {
      uploadOutcome: { replayed: boolean; duplicateOfId: string | null };
      original: { available: boolean; sha256: string; retainUntil: string };
    };
    test('Idempotency-Key is required before extraction', async () => {
      const before = extract.mock.calls.length;
      await post(base, uploader)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'k.png',
          contentType: 'image/png',
        })
        .expect(400)
        .expect((r) =>
          expect((r.body as { code: string }).code).toBe(
            'EIR_IDEMPOTENCY_KEY_REQUIRED',
          ),
        );
      expect(extract.mock.calls.length).toBe(before);
    });
    test('same key and bytes replay one document, also under concurrency', async () => {
      const bytes = syntheticPng(),
        key = 'replay-' + randomUUID();
      const send = () =>
        postUpload(uploader, key)
          .field('dataLabel', 'synthetic')
          .attach('file', bytes, {
            filename: 'r.png',
            contentType: 'image/png',
          });
      // Admission allows two concurrent uploads; both carry the same key.
      const results = await Promise.all([send(), send()]);
      const ids = new Set(
        results.map((r) => (r.body as Uploaded).document?.id),
      );
      docs.push(...[...ids].filter((id): id is string => Boolean(id)));
      expect(ids.size).toBe(1);
      expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
      expect(
        results.filter((r) => (r.body as Uploaded).uploadOutcome.replayed),
      ).toHaveLength(1);
      const again = await send().expect(200);
      expect(again.headers['idempotent-replayed']).toBe('true');
      const sha = createHash('sha256').update(bytes).digest('hex');
      expect(await db.phieuEir.count({ where: { sha256: sha } })).toBe(1);
      expect(
        await db.eirOriginalDocument.count({ where: { sha256: sha } }),
      ).toBe(1);
      // Reusing the key for different bytes is a conflict, not a new document.
      await postUpload(uploader, key)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'other.png',
          contentType: 'image/png',
        })
        .expect(409)
        .expect((r) =>
          expect((r.body as { code: string }).code).toBe(
            'EIR_IDEMPOTENCY_KEY_REUSED',
          ),
        );
    });
    test('identical bytes need acknowledgement and only one can be confirmed', async () => {
      const bytes = syntheticPng();
      const first = await upload(uploader, bytes);
      const blocked = await postUpload(uploader)
        .field('dataLabel', 'synthetic')
        .attach('file', bytes, { filename: 'd.png', contentType: 'image/png' })
        .expect(409);
      expect(blocked.body).toMatchObject({
        code: 'EIR_DUPLICATE_CONTENT',
        duplicates: [{ id: first.document.id, status: 'pending' }],
      });
      const second = (
        await postUpload(both)
          .field('dataLabel', 'synthetic')
          .field('duplicateAcknowledged', 'true')
          .attach('file', bytes, {
            filename: 'd.png',
            contentType: 'image/png',
          })
          .expect(201)
      ).body as Uploaded;
      docs.push(second.document.id);
      expect(second.uploadOutcome.duplicateOfId).toBe(first.document.id);
      await post(base + '/' + first.document.id + '/confirm', reviewer)
        .send({ ...snapshot(first), pages: pagesFor() })
        .expect(200);
      const twin = await post(
        base + '/' + second.document.id + '/confirm',
        reviewer,
      )
        .send({ ...snapshot(second), pages: pagesFor() })
        .expect(409);
      expect((twin.body as { code: string }).code).toBe(
        'EIR_DUPLICATE_ALREADY_CONFIRMED',
      );
      expect(
        await db.eirReviewAudit.count({
          where: { eirId: second.document.id },
        }),
      ).toBe(0);
      await post(base + '/' + second.document.id + '/reject', reviewer)
        .send({ ...snapshot(second), reason: 'Duplicate of confirmed EIR' })
        .expect(200);
    });
    test('rejected content may be uploaded again without acknowledgement', async () => {
      const bytes = syntheticPng();
      const first = await upload(uploader, bytes);
      await post(base + '/' + first.document.id + '/reject', reviewer)
        .send({ ...snapshot(first), reason: 'Unreadable synthetic scan' })
        .expect(200);
      const again = (await upload(uploader, bytes)) as Uploaded;
      expect(again.document.id).not.toBe(first.document.id);
      expect(again.uploadOutcome.duplicateOfId).toBeNull();
    });
    test('original is stored atomically and served only to eir:read sessions with integrity checks', async () => {
      const bytes = syntheticPng();
      const d = (await upload(uploader, bytes)) as Uploaded;
      const sha = createHash('sha256').update(bytes).digest('hex');
      expect(d.original).toMatchObject({ available: true, sha256: sha });
      const retain = new Date(d.original.retainUntil).getTime();
      expect(retain - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
      expect(retain - Date.now()).toBeLessThanOrEqual(7 * 86_400_000);
      const url = base + '/' + d.document.id + '/original';
      const res = await get(url, reviewer)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(Buffer.compare(res.body as Buffer, bytes)).toBe(0);
      expect(res.headers).toMatchObject({
        'content-type': 'image/png',
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store, private',
        'x-eir-original-sha256': sha,
      });
      expect(res.headers['content-disposition']).toBe(
        `inline; filename="eir-${d.document.id}.png"`,
      );
      expect(res.headers['content-security-policy']).toContain('sandbox');
      await get(url, viewer).expect(403);
      await request(server).get(url).expect(401);
      await get(base + '/..%2F..%2Fetc%2Fpasswd/original', reviewer).expect(
        404,
      );
      await get(base + '/' + randomUUID() + '/original', reviewer).expect(404);
      // Tampered bytes fail closed.
      await db.eirOriginalDocument.update({
        where: { eirId: d.document.id },
        data: { content: new Uint8Array(syntheticPng()) },
      });
      await get(url, reviewer).expect(500);
      // Retention: expired bytes are gone; purge keeps metadata and audit.
      await db.eirOriginalDocument.update({
        where: { eirId: d.document.id },
        data: {
          content: new Uint8Array(bytes),
          storedAt: new Date(Date.now() - 8 * 86_400_000),
          retainUntil: new Date(Date.now() - 86_400_000),
        },
      });
      await get(url, reviewer).expect(410);
      const persistence = app.get(EirPersistenceService);
      const dry = await persistence.purgeExpiredOriginals(true);
      expect(dry.count).toBeGreaterThanOrEqual(1);
      expect(
        await db.eirOriginalDocument.count({ where: { eirId: d.document.id } }),
      ).toBe(1);
      const purged = await persistence.purgeExpiredOriginals(false);
      expect(purged.deleted).toBe(dry.count);
      expect(
        await db.eirOriginalDocument.count({ where: { eirId: d.document.id } }),
      ).toBe(0);
      expect(await db.phieuEir.count({ where: { id: d.document.id } })).toBe(1);
      await get(url, reviewer).expect(404);
    });
    test('failed extraction stores no original bytes', async () => {
      const before = await db.eirOriginalDocument.count();
      extract.mockRejectedValueOnce(new ServiceUnavailableException());
      await postUpload(uploader)
        .field('dataLabel', 'synthetic')
        .attach('file', syntheticPng(), {
          filename: 'f.png',
          contentType: 'image/png',
        })
        .expect(503);
      expect(await db.eirOriginalDocument.count()).toBe(before);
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
    test('F10 session statistics use only confirmed session pages, once per SHA-256', async () => {
      const confirmed = await upload();
      const pending = await upload();
      const pages = [1, 2].map((pageNumber) => ({
        pageNumber,
        editedFields: {
          container_number: 'CSQU3054383',
          issuer_code: 'SYN_F10_ORIGIN',
          transaction_type: 'GATE_OUT',
          event_time_utc: '2026-12-10T0' + pageNumber + ':00:00Z',
          vehicle_mode: 'truck',
        },
        eventTimeConfirmed: true,
      }));
      await post(base + '/' + confirmed.document.id + '/confirm', reviewer)
        .send({ ...snapshot(confirmed), pages })
        .expect(200);
      travel.mockClear();
      const stats = '/api/v1/eirs/session/statistics/travel-times';
      await request(server).get(stats).set('Origin', origin).expect(401);
      await get(stats, viewer).expect(403);
      await get(stats + '?minHours=5&maxHours=1', reviewer).expect(400);
      await get(stats + '?minSamples=0', reviewer).expect(400);
      expect(travel).not.toHaveBeenCalled();
      const res = await get(stats + '?minSamples=2', reviewer).expect(200);
      expect(res.headers['cache-control']).toBe('no-store');
      const sent = (travel.mock.calls as unknown[][])[0][0] as {
        records: Array<{
          record_id: string;
          status: string;
          data_status: string;
        }>;
        rules: { min_samples: number };
      };
      const ids = sent.records.map((r) => r.record_id);
      expect(ids).toEqual(
        expect.arrayContaining([
          confirmed.document.id + ':p1',
          confirmed.document.id + ':p2',
        ]),
      );
      expect(ids.some((id) => id.startsWith(pending.document.id))).toBe(false);
      expect(new Set(ids).size).toBe(ids.length);
      expect(
        sent.records.every(
          (r) => r.status === 'confirmed' && r.data_status === 'SYNTHETIC',
        ),
      ).toBe(true);
      expect(sent.rules.min_samples).toBe(2);
      const body = res.body as {
        provenance: { source: string; confirmedOnly: boolean };
        counts: { distinctContent: number; confirmedDocuments: number };
      };
      expect(body.provenance).toMatchObject({
        source: 'postgresql_session_workflow',
        confirmedOnly: true,
      });
      const confirmedRows = await db.phieuEir.findMany({
        where: {
          status: 'confirmed',
          dataLabel: 'synthetic',
          uploaderUserId: { not: null },
        },
        select: { sha256: true },
      });
      expect(body.counts.confirmedDocuments).toBe(confirmedRows.length);
      expect(body.counts.distinctContent).toBe(
        new Set(confirmedRows.map((r) => r.sha256)).size,
      );
    });
  },
);
