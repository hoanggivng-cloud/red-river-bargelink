import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { DataLabel } from '../generated/prisma/client';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';
import type { OcrValidationClient } from '../integrations/ocr-validation.client';
import { PrismaService } from '../prisma/prisma.service';
import { EirReviewValidationService } from './eir-review-validation.service';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { EirPersistenceService } from './eir-persistence.service';
import type { OcrValidationResponse } from '../integrations/ocr-validation.client';

const databaseUrl = process.env.EIR_PERSISTENCE_TEST_DATABASE_URL;
const enabled = databaseUrl !== undefined;
const required = process.env.EIR_PERSISTENCE_TEST_REQUIRED === '1';
if (required && !databaseUrl)
  throw new Error(
    'EIR_PERSISTENCE_TEST_REQUIRED=1 requires EIR_PERSISTENCE_TEST_DATABASE_URL.',
  );
if (databaseUrl) {
  const target = new URL(databaseUrl);
  const databaseName = decodeURIComponent(target.pathname.slice(1));
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
    !databaseName.endsWith('_test')
  )
    throw new Error(
      'EIR_PERSISTENCE_TEST_DATABASE_URL must target a loopback database ending in _test.',
    );
}

const describePostgres = enabled ? describe : describe.skip;
const testDatabaseUrl =
  databaseUrl ?? 'postgresql://127.0.0.1:1/disabled_eir_persistence_test';
const migrationPath = join(
  process.cwd(),
  'prisma/migrations/20261209000000_eir_metadata_storage_key_nullable/migration.sql',
);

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

describePostgres('EIR persistence PostgreSQL integration', () => {
  let prisma: PrismaService;
  let service: EirPersistenceService;
  let reviewService: EirReviewValidationService;
  const validateCandidate = jest.fn<
    Promise<OcrValidationResponse>,
    [unknown]
  >();
  const ownedDocumentIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaService(
      new ConfigService({ DATABASE_URL: testDatabaseUrl }),
    );
    const identity = await prisma.$queryRaw<
      Array<{ name: string; username: string }>
    >`
      SELECT current_database() AS name, current_user AS username
    `;
    const configuredDatabase = new URL(testDatabaseUrl);
    if (
      !identity[0]?.name.endsWith('_test') ||
      identity[0].username !==
        decodeURIComponent(configuredDatabase.username) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(configuredDatabase.hostname)
    )
      throw new Error(
        'Refusing EIR integration tests against a non-test database.',
      );
    service = new EirPersistenceService(new EirPersistenceRepository(prisma));
    reviewService = new EirReviewValidationService(service, {
      validate: validateCandidate,
    } as unknown as OcrValidationClient);
  });

  afterAll(async () => {
    try {
      if (ownedDocumentIds.length) {
        await prisma.banGhiEir.deleteMany({
          where: { eirId: { in: ownedDocumentIds } },
        });
        await prisma.phieuEir.deleteMany({
          where: { id: { in: ownedDocumentIds } },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it('makes storage_key nullable while retaining existing values and uniqueness', async () => {
    const migrationSql = await readFile(migrationPath, 'utf8');
    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `CREATE TEMP TABLE "phieu_eir" ("storage_key" VARCHAR(500) NOT NULL) ON COMMIT DROP`,
      );
      await tx.$executeRawUnsafe(
        `CREATE UNIQUE INDEX "phieu_eir_storage_key_key" ON "phieu_eir" ("storage_key")`,
      );
      await tx.$executeRawUnsafe(
        `INSERT INTO "phieu_eir" ("storage_key") VALUES ('existing/object.pdf')`,
      );
      await tx.$executeRawUnsafe(migrationSql);
      await tx.$executeRawUnsafe(
        `INSERT INTO "phieu_eir" ("storage_key") VALUES (NULL), (NULL)`,
      );
      const retained = await tx.$queryRaw<
        Array<{ storage_key: string }>
      >`SELECT "storage_key" FROM "phieu_eir" WHERE "storage_key" IS NOT NULL`;
      expect(retained).toEqual([{ storage_key: 'existing/object.pdf' }]);
      await tx.$executeRawUnsafe('SAVEPOINT unique_probe');
      await expect(
        tx.$executeRawUnsafe(
          `INSERT INTO "phieu_eir" ("storage_key") VALUES ('existing/object.pdf')`,
        ),
      ).rejects.toThrow();
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT unique_probe');
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT unique_probe');
    });

    const column = await prisma.$queryRaw<Array<{ is_nullable: string }>>`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'phieu_eir' AND column_name = 'storage_key'
    `;
    expect(column[0]?.is_nullable).toBe('YES');
    const index = await prisma.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef FROM pg_indexes WHERE schemaname = current_schema() AND tablename = 'phieu_eir' AND indexname = 'phieu_eir_storage_key_key'
    `;
    expect(index[0]?.indexdef).toContain('UNIQUE');
  });

  it('persists pending multi-page extraction, appends concurrent attempts, and reads history in order', async () => {
    const bytes = syntheticPng();
    const ocrResult = extraction(bytes);
    const created = await service.createPending({
      file: {
        buffer: bytes,
        originalname: 'synthetic-eir.png',
        mimetype: 'image/png',
      } as Express.Multer.File,
      ocrResult,
      dataLabel: DataLabel.synthetic,
    });
    const documentId = created.document.id;
    ownedDocumentIds.push(documentId);
    expect(created.document.sha256).toBe(
      createHash('sha256').update(bytes).digest('hex'),
    );
    expect(created.document.storageKey).toBeNull();
    expect(created.document.status).toBe('pending');
    expect(created.document.confirmedAt).toBeNull();

    const record = await prisma.banGhiEir.findFirstOrThrow({
      where: { eirId: documentId },
    });
    expect(record.confirmedFields).toBeNull();
    expect(record.confirmedAt).toBeNull();
    expect(record.confirmedBy).toBeNull();
    expect(record.confidenceByField).toBeNull();
    expect(record.validationErrors).toBeNull();

    const numbers = await Promise.all([
      service.appendPendingAttempt(documentId, ocrResult),
      service.appendPendingAttempt(documentId, ocrResult),
    ]);
    expect(numbers.sort()).toEqual([2, 3]);
    const history = await service.readHistory(documentId);
    expect(history.map((item) => item.attemptNumber)).toEqual([1, 2, 3]);
    expect(history[0].ocrResult).toEqual(ocrResult);
    expect(history[0].ocrResult.records.map((item) => item.page)).toEqual([
      1, 2,
    ]);
    expect(history[0].ocrResult.records[1].suggestions).toHaveLength(1);
    expect((await service.readPending(documentId))?.attemptNumber).toBe(3);
  });

  it('returns not-found readbacks for an unknown document UUID', async () => {
    const missingId = randomUUID();
    await expect(service.readPending(missingId)).resolves.toBeNull();
    await expect(service.readHistory(missingId)).resolves.toEqual([]);
  });

  it('validates a page candidate from pending history without writing review data', async () => {
    const bytes = syntheticPng();
    const ocrResult = extraction(bytes);
    const created = await service.createPending({
      file: {
        buffer: bytes,
        originalname: 'review-synthetic.png',
        mimetype: 'image/png',
      } as Express.Multer.File,
      ocrResult,
      dataLabel: DataLabel.synthetic,
    });
    ownedDocumentIds.push(created.document.id);
    validateCandidate.mockResolvedValue({
      contract_version: '0.3-proposed',
      validation_errors: [],
      suggestions: [
        { field: 'container_number', value: 'ABCD', reason: 'synthetic' },
      ],
      review_required: true,
      review_reasons: ['SYNTHETIC_REVIEW'],
      can_confirm: true,
    });

    const result = await reviewService.validateCandidate({
      documentId: created.document.id,
      expectedAttemptNumber: 1,
      expectedContentSha256: created.document.sha256,
      pageNumber: 2,
      editedFields: { container_number: 'ABCD' },
    });

    expect(result.originalRecord.page).toBe(2);
    expect(result.originalRecord.extracted_fields.container_number).toBeNull();
    expect(result.candidateFields.container_number).toBe('ABCD');
    expect(result.validation.can_confirm).toBe(true);
    expect(result.validation.review_reasons).toEqual(['SYNTHETIC_REVIEW']);
    const persisted = await service.readHistory(created.document.id);
    expect(persisted).toHaveLength(1);
    expect(persisted[0].ocrResult).toEqual(ocrResult);
    const persistedAttempt = await prisma.banGhiEir.findFirstOrThrow({
      where: { eirId: created.document.id },
    });
    expect(persistedAttempt.confirmedFields).toBeNull();
    expect(persistedAttempt.confirmedBy).toBeNull();
    expect(persistedAttempt.confirmedAt).toBeNull();
    expect(persisted[0].document.status).toBe('pending');
  });

  it('rejects a review result if a newer attempt is appended during validation', async () => {
    const bytes = syntheticPng();
    const ocrResult = extraction(bytes);
    const created = await service.createPending({
      file: {
        buffer: bytes,
        originalname: 'review-stale-synthetic.png',
        mimetype: 'image/png',
      } as Express.Multer.File,
      ocrResult,
      dataLabel: DataLabel.synthetic,
    });
    ownedDocumentIds.push(created.document.id);
    validateCandidate.mockImplementationOnce(async () => {
      await service.appendPendingAttempt(created.document.id, ocrResult);
      return {
        contract_version: '0.3-proposed',
        validation_errors: [],
        suggestions: [],
        review_required: false,
        review_reasons: [],
        can_confirm: true,
      };
    });

    await expect(
      reviewService.validateCandidate({
        documentId: created.document.id,
        expectedAttemptNumber: 1,
        expectedContentSha256: created.document.sha256,
        pageNumber: 1,
        editedFields: { container_number: 'ABCD' },
      }),
    ).rejects.toMatchObject({
      response: { code: 'EIR_REVIEW_SNAPSHOT_STALE' },
    });
    const history = await service.readHistory(created.document.id);
    expect(history.map((attempt) => attempt.attemptNumber)).toEqual([1, 2]);
    expect(history[0].ocrResult).toEqual(ocrResult);
  });

  it('creates separate documents for identical bytes and rolls back invalid shipment references', async () => {
    const bytes = syntheticPng();
    const first = await service.createPending({
      file: {
        buffer: bytes,
        originalname: 'same.png',
        mimetype: 'image/png',
      } as Express.Multer.File,
      ocrResult: extraction(bytes),
      dataLabel: DataLabel.synthetic,
    });
    const second = await service.createPending({
      file: {
        buffer: bytes,
        originalname: 'same.png',
        mimetype: 'image/png',
      } as Express.Multer.File,
      ocrResult: extraction(bytes),
      dataLabel: DataLabel.synthetic,
    });
    ownedDocumentIds.push(first.document.id, second.document.id);
    expect(first.document.id).not.toBe(second.document.id);
    expect(first.document.sha256).toBe(second.document.sha256);
    await expect(
      service.createPending({
        file: {
          buffer: bytes,
          originalname: 'fk.png',
          mimetype: 'image/png',
        } as Express.Multer.File,
        ocrResult: extraction(bytes),
        dataLabel: DataLabel.synthetic,
        shipmentId: randomUUID(),
      }),
    ).rejects.toMatchObject({ response: { code: 'EIR_SHIPMENT_NOT_FOUND' } });
    const matching = await prisma.phieuEir.count({
      where: { sha256: first.document.sha256 },
    });
    expect(matching).toBeGreaterThanOrEqual(2);
  });

  it('rolls back document creation when the extraction-attempt insert fails', async () => {
    const bytes = syntheticPng();
    bytes[24] = 7;
    const ocrResult: OcrExtractResponse = {
      ...extraction(bytes),
      engine: { name: 'attempt-failure-test', version: 'test' },
    };
    const documentHash = ocrResult.content_sha256;
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "ban_ghi_eir" ADD CONSTRAINT "eir_test_force_attempt_failure_chk" CHECK ("ocr_provider" <> \'attempt-failure-test\')',
    );
    try {
      await expect(
        service.createPending({
          file: {
            buffer: bytes,
            originalname: 'rollback.png',
            mimetype: 'image/png',
          } as Express.Multer.File,
          ocrResult,
          dataLabel: DataLabel.synthetic,
        }),
      ).rejects.toThrow('EIR pending persistence failed.');
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE "ban_ghi_eir" DROP CONSTRAINT "eir_test_force_attempt_failure_chk"',
      );
    }
    expect(
      await prisma.phieuEir.count({ where: { sha256: documentHash } }),
    ).toBe(0);
  });

  it('verifies PostGIS is available as part of the isolated database profile', async () => {
    const extensions = await prisma.$queryRaw<Array<{ extname: string }>>`
      SELECT extname FROM pg_extension WHERE extname = 'postgis'
    `;
    expect(extensions).toHaveLength(1);
  });
});
