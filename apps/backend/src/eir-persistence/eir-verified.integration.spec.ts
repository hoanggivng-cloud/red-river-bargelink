import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth/auth.service';
import type { AuthContext } from '../auth/auth.types';
import { PasswordHasher } from '../auth/password-hasher';
import { testAuthConfig } from '../auth/auth.test-fixture';
import { validateEnvironment } from '../config/environment';
import { PrismaService } from '../prisma/prisma.service';
import { DataLabel, AuthRole } from '../generated/prisma/client';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';
import type { OcrValidationClient } from '../integrations/ocr-validation.client';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { EirPersistenceService } from './eir-persistence.service';
import { EirReviewValidationService } from './eir-review-validation.service';
import { EirLifecycleService } from './eir-lifecycle.service';
const database = process.env.F14_AUTH_TEST_DATABASE_URL;
if (process.env.F14_AUTH_TEST_REQUIRED === '1' && !database)
  throw new Error('M5 needs disposable PostgreSQL');
if (database) {
  const u = new URL(database);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !decodeURIComponent(u.pathname).endsWith('_test') ||
    ['55434', '55439'].includes(u.port)
  )
    throw new Error('Unsafe M5 test database');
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
  'M5 verified PostgreSQL review (HTTP business gates remain closed)',
  () => {
    let db: PrismaService,
      auth: AuthService,
      repo: EirPersistenceRepository,
      persistence: EirPersistenceService,
      review: EirReviewValidationService,
      lifecycle: EirLifecycleService;
    let uploader: AuthContext, reviewer: AuthContext, viewer: AuthContext;
    const documents: string[] = [],
      users: string[] = [];
    const validation = jest.fn().mockResolvedValue({
      contract_version: '0.3-proposed',
      validation_errors: [],
      suggestions: [],
      review_required: true,
      review_reasons: ['SYNTHETIC_REVIEW'],
      can_confirm: true,
    });
    beforeAll(async () => {
      const settings = validateEnvironment(testAuthConfig(database));
      const config = new ConfigService(settings);
      db = new PrismaService(config);
      auth = new AuthService(db, config, new PasswordHasher());
      repo = new EirPersistenceRepository(db, config, auth);
      persistence = new EirPersistenceService(repo);
      review = new EirReviewValidationService(persistence, {
        validate: validation,
      } as unknown as OcrValidationClient);
      // Service-only isolated fixtures. Real environment validation still forbids
      // AUTH + legacy review flags; no server or browser mutation is opened.
      lifecycle = new EirLifecycleService(
        repo,
        review,
        new ConfigService({
          NODE_ENV: 'test',
          EIR_REVIEW_MUTATIONS_ENABLED: true,
        }),
      );
      const password = randomBytes(24).toString('base64url');
      const passwordHash = await new PasswordHasher().hash(password);
      async function account(roles: AuthRole[]) {
        const user = await db.authUser.create({
          data: {
            usernameNormalized: 'm5-' + randomUUID(),
            displayName: 'Synthetic M5 fixture',
            passwordHash,
            roles,
          },
        });
        users.push(user.id);
        const login = await auth.login(
          user.usernameNormalized,
          password,
          '127.0.0.1',
        );
        return auth.authenticate(login.token);
      }
      uploader = await account(['OCR_UPLOADER', 'EIR_REVIEWER']);
      reviewer = await account(['EIR_REVIEWER']);
      viewer = await account(['VIEWER']);
    });
    afterAll(async () => {
      await db.eirReviewAudit.deleteMany({
        where: { eirId: { in: documents } },
      });
      await db.banGhiEir.deleteMany({ where: { eirId: { in: documents } } });
      await db.phieuEir.deleteMany({ where: { id: { in: documents } } });
      await db.authSession.deleteMany({ where: { userId: { in: users } } });
      await db.authEvent.deleteMany({
        where: {
          OR: [{ actorUserId: { in: users } }, { targetUserId: { in: users } }],
        },
      });
      await db.authUser.deleteMany({ where: { id: { in: users } } });
      await db.$disconnect();
    });
    async function fixture(context: AuthContext | undefined = uploader) {
      const bytes = syntheticPng();
      const pending = await persistence.createPending(
        {
          file: {
            buffer: bytes,
            originalname: 'synthetic.png',
            mimetype: 'image/png',
          } as Express.Multer.File,
          ocrResult: extraction(bytes),
          dataLabel: DataLabel.synthetic,
        },
        context,
      );
      documents.push(pending.document.id);
      const history = await review.loadPendingHistory({
        documentId: pending.document.id,
      });
      return {
        documentId: pending.document.id,
        expectedAttemptNumber: history.snapshot.latestAttemptNumber,
        expectedSnapshotHash: history.snapshot.snapshotHash,
        expectedRevision: history.snapshot.reviewRevision,
      };
    }
    function confirm(command: Awaited<ReturnType<typeof fixture>>) {
      return {
        ...command,
        pages: [1, 2].map((pageNumber) => ({
          pageNumber,
          editedFields: {
            container_number: 'CSQU3054383',
            event_time_utc: '2026-12-10T10:00:00Z',
          },
          eventTimeConfirmed: true,
        })),
      };
    }
    async function unchanged(id: string) {
      expect(
        (await db.phieuEir.findUniqueOrThrow({ where: { id } })).status,
      ).toBe('pending');
      expect(await db.eirReviewAudit.count({ where: { eirId: id } })).toBe(0);
    }
    test('confirm stores exact session actor and uploader FK, synthetic unchanged', async () => {
      const c = await fixture();
      const result = await lifecycle.confirm(confirm(c), reviewer);
      expect(result.actorVerification).toBe('verified');
      const doc = await db.phieuEir.findUniqueOrThrow({
        where: { id: c.documentId },
      });
      expect(doc).toMatchObject({
        status: 'confirmed',
        dataLabel: 'synthetic',
        uploaderUserId: uploader.userId,
      });
      const audits = await repo.findReviewAudits(c.documentId);
      expect(audits).toHaveLength(1);
      expect(audits[0]).toMatchObject({
        actorId: reviewer.userId,
        reviewerUserId: reviewer.userId,
        actorVerification: 'verified',
        actorSource: 'session',
        revision: 1,
        sourceAttemptNumber: 1,
        resultingStatus: 'confirmed',
      });
      expect(audits[0].occurredAt).toBeInstanceOf(Date);
      expect(audits[0].occurredAt).toEqual(doc.confirmedAt);
    });
    test('reject persists reason with verified actor', async () => {
      const c = await fixture();
      await lifecycle.reject({ ...c, reason: 'Synthetic mismatch' }, reviewer);
      expect((await repo.findReviewAudits(c.documentId))[0]).toMatchObject({
        eventType: 'rejected',
        reason: 'Synthetic mismatch',
        actorId: reviewer.userId,
      });
    });
    test('self review denied even with both roles', async () => {
      const c = await fixture();
      await expect(
        lifecycle.reject({ ...c, reason: 'no' }, uploader),
      ).rejects.toMatchObject({ status: 403 });
      await unchanged(c.documentId);
    });
    test('unknown uploader legacy document cannot become verified', async () => {
      const c = await fixture();
      await db.phieuEir.update({
        where: { id: c.documentId },
        data: { uploaderUserId: null },
      });
      await expect(
        lifecycle.reject({ ...c, reason: 'no' }, reviewer),
      ).rejects.toMatchObject({ status: 403 });
      await unchanged(c.documentId);
    });
    test('legacy unverified path cannot review session-uploaded document', async () => {
      const c = await fixture();
      await expect(
        lifecycle.reject({ ...c, reason: 'no' }),
      ).rejects.toMatchObject({ status: 403 });
      await unchanged(c.documentId);
    });
    test('wrong role rejected without mutation', async () => {
      const c = await fixture();
      await expect(
        lifecycle.reject({ ...c, reason: 'no' }, viewer),
      ).rejects.toMatchObject({ status: 403 });
      await unchanged(c.documentId);
    });
    test('actor and permission fields in context do not override database authority', async () => {
      const c = await fixture();
      const forged = {
        ...viewer,
        permissions: reviewer.permissions,
        actor: reviewer.actor,
      };
      await expect(
        lifecycle.reject({ ...c, reason: 'no' }, forged),
      ).rejects.toMatchObject({ status: 403 });
      await unchanged(c.documentId);
    });
    test('forged context user ID denied', async () => {
      const c = await fixture();
      await expect(
        lifecycle.reject(
          { ...c, reason: 'no' },
          { ...reviewer, userId: uploader.userId },
        ),
      ).rejects.toMatchObject({ status: 401 });
      await unchanged(c.documentId);
    });
    test('revoked session denied inside transaction', async () => {
      const c = await fixture();
      const session = await db.authSession.findUniqueOrThrow({
        where: { id: reviewer.sessionId },
      });
      await db.authSession.update({
        where: { id: reviewer.sessionId },
        data: { revokedAt: new Date() },
      });
      try {
        await expect(
          lifecycle.reject({ ...c, reason: 'no' }, reviewer),
        ).rejects.toMatchObject({ status: 401 });
        await unchanged(c.documentId);
      } finally {
        await db.authSession.update({
          where: { id: reviewer.sessionId },
          data: { revokedAt: session.revokedAt },
        });
      }
    });
    test.each([
      'expectedSnapshotHash',
      'expectedRevision',
      'expectedAttemptNumber',
    ] as const)('stale %s fails without audit', async (field) => {
      const c = await fixture();
      const bad = {
        ...c,
        [field]:
          field === 'expectedSnapshotHash' ? 'f'.repeat(64) : c[field] + 1,
      };
      await expect(
        lifecycle.reject({ ...bad, reason: 'no' }, reviewer),
      ).rejects.toMatchObject({ status: 409 });
      await unchanged(c.documentId);
    });
    test('missing snapshot and browser actor rejected', async () => {
      const c = await fixture();
      const { expectedSnapshotHash: _, ...missing } = c;
      void _;
      await expect(
        lifecycle.reject({ ...missing, reason: 'no' }, reviewer),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        lifecycle.reject(
          { ...c, reason: 'no', actorId: uploader.userId },
          reviewer,
        ),
      ).rejects.toMatchObject({ status: 400 });
      await unchanged(c.documentId);
    });
    test('duplicate terminal reviews return 409 and one event', async () => {
      const c = await fixture();
      await lifecycle.reject({ ...c, reason: 'no' }, reviewer);
      await expect(
        lifecycle.reject({ ...c, reason: 'again' }, reviewer),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        lifecycle.confirm(confirm(c), reviewer),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        await db.eirReviewAudit.count({ where: { eirId: c.documentId } }),
      ).toBe(1);
    });
    test('concurrent confirm/reject has exactly one success and one audit', async () => {
      const c = await fixture();
      const results = await Promise.allSettled([
        lifecycle.confirm(confirm(c), reviewer),
        lifecycle.reject({ ...c, reason: 'no' }, reviewer),
      ]);
      expect(results.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
      expect(
        (results.find((x) => x.status === 'rejected') as PromiseRejectedResult)
          .reason,
      ).toMatchObject({ status: 409 });
      const audits = await repo.findReviewAudits(c.documentId);
      expect(audits).toHaveLength(1);
      expect(
        (await db.phieuEir.findUniqueOrThrow({ where: { id: c.documentId } }))
          .status,
      ).toBe(audits[0].resultingStatus);
    });
    test('audit insertion failure rolls back document and auth activity', async () => {
      const c = await fixture();
      await db.$executeRawUnsafe(
        `CREATE FUNCTION m5_reject_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.phieu_eir_id = '${c.documentId}'::uuid THEN RAISE EXCEPTION 'synthetic audit failure'; END IF; RETURN NEW; END $$`,
      );
      await db.$executeRawUnsafe(
        'CREATE TRIGGER m5_reject_audit BEFORE INSERT ON eir_review_audit FOR EACH ROW EXECUTE FUNCTION m5_reject_audit()',
      );
      const before = await db.authSession.findUniqueOrThrow({
        where: { id: reviewer.sessionId },
      });
      try {
        await expect(
          lifecycle.reject({ ...c, reason: 'no' }, reviewer),
        ).rejects.toMatchObject({ status: 500 });
        await unchanged(c.documentId);
        expect(
          (
            await db.authSession.findUniqueOrThrow({
              where: { id: reviewer.sessionId },
            })
          ).lastSeenAt,
        ).toEqual(before.lastSeenAt);
      } finally {
        await db.$executeRawUnsafe(
          'DROP TRIGGER m5_reject_audit ON eir_review_audit',
        );
        await db.$executeRawUnsafe('DROP FUNCTION m5_reject_audit()');
      }
    });
    test('local JSON storage cannot persist verified identity', async () => {
      const c = await fixture();
      const blocked = new EirPersistenceRepository(
        db,
        new ConfigService({
          AUTH_ENABLED: true,
          NODE_ENV: 'test',
          DATABASE_URL: database,
          EIR_LOCAL_STORE_PATH: '/private/tmp/eir-local-demo/store.json',
        }),
        auth,
      );
      await expect(
        blocked.rejectVerifiedDocument(
          { ...c, reason: 'no', safeContext: {} },
          reviewer,
        ),
      ).rejects.toMatchObject({ status: 403 });
      await unchanged(c.documentId);
    });
    test('legacy unverified review remains compatible without backfill', async () => {
      const c = await fixture();
      await db.phieuEir.update({
        where: { id: c.documentId },
        data: { uploaderUserId: null },
      });
      await lifecycle.reject({ ...c, reason: 'legacy' }, undefined);
      expect((await repo.findReviewAudits(c.documentId))[0]).toMatchObject({
        actorId: null,
        reviewerUserId: null,
        actorVerification: 'unverified',
        actorSource: 'local_demo',
      });
    });
    test('real provenance is denied without creating a document', async () => {
      const bytes = syntheticPng(),
        before = await db.phieuEir.count();
      await expect(
        persistence.createPending(
          {
            file: {
              buffer: bytes,
              originalname: 'synthetic.png',
              mimetype: 'image/png',
            } as Express.Multer.File,
            ocrResult: extraction(bytes),
            dataLabel: DataLabel.real,
          },
          uploader,
        ),
      ).rejects.toMatchObject({ status: 403 });
      expect(await db.phieuEir.count()).toBe(before);
    });
    test('explicit verified review requires context; missing document is 404', async () => {
      const c = await fixture();
      expect(() =>
        repo.rejectVerifiedDocument(
          { ...c, reason: 'no', safeContext: {} },
          undefined as unknown as AuthContext,
        ),
      ).toThrow();
      await expect(
        lifecycle.reject(
          { ...c, documentId: randomUUID(), reason: 'no' },
          reviewer,
        ),
      ).rejects.toMatchObject({ status: 404 });
      await unchanged(c.documentId);
    });
    test('database rejects verified event without immutable reviewer FK', async () => {
      const c = await fixture();
      await expect(
        db.eirReviewAudit.create({
          data: {
            eirId: c.documentId,
            eventType: 'rejected',
            sourceAttemptNumber: 1,
            revision: 1,
            resultingStatus: 'rejected',
            safeContext: {},
            actorId: reviewer.userId,
            actorVerification: 'verified',
            actorSource: 'session',
          },
        }),
      ).rejects.toThrow();
      await unchanged(c.documentId);
    });
  },
);
