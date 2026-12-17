import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import {
  businessRequest as request,
  initializeBusinessSessions,
  cleanupBusinessSessions,
} from './business-session-fixture';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup';
import { HEADERS } from '../src/imports/excel-reader';
import { ExcelImportService } from '../src/imports/excel-import.service';
import { Prisma } from '../src/generated/prisma/client';

async function makeInvalidWorkbook(prefix: string) {
  const workbook = new ExcelJS.Workbook();
  const locations = workbook.addWorksheet('Locations');
  locations.addRow(HEADERS.Locations);
  locations.addRow([
    `${prefix}-RB`,
    'Should roll back',
    'icd',
    'Bac Ninh',
    null,
    106.1,
    21.1,
    true,
    'synthetic',
    'excel-import-e2e',
    null,
    null,
  ]);
  const shipments = workbook.addWorksheet('Shipments');
  shipments.addRow(HEADERS.Shipments);
  shipments.addRow([
    `${prefix}-BAD`,
    `${prefix}-RB`,
    `${prefix}-MISSING`,
    1,
    0,
    '2026-12-01T08:00:00Z',
    '2026-12-02T08:00:00Z',
    'synthetic',
    'excel-import-e2e',
    null,
    null,
  ]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function makeRollbackWorkbook(prefix: string) {
  const workbook = new ExcelJS.Workbook();
  const locations = workbook.addWorksheet('Locations');
  locations.addRow(HEADERS.Locations);
  locations.addRow([
    `${prefix}-C`,
    'Rollback origin',
    'icd',
    null,
    null,
    106.1,
    21.1,
    true,
    'synthetic',
    'excel-import-e2e',
    null,
    null,
  ]);
  locations.addRow([
    `${prefix}-D`,
    'Rollback destination',
    'seaport',
    null,
    null,
    106.7,
    20.9,
    true,
    'synthetic',
    'excel-import-e2e',
    null,
    null,
  ]);
  const shipments = workbook.addWorksheet('Shipments');
  shipments.addRow(HEADERS.Shipments);
  shipments.addRow([
    `${prefix}-FAIL`,
    `${prefix}-C`,
    `${prefix}-D`,
    1,
    1,
    '2026-12-01T08:00:00Z',
    '2026-12-02T08:00:00Z',
    'synthetic',
    'excel-import-e2e',
    null,
    null,
  ]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

type ImportTransactionOptions = {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
};

function failAfterShipmentInsert(
  prisma: PrismaService,
  failure: Error,
): PrismaService {
  return new Proxy(prisma, {
    get(target, property) {
      if (property === '$transaction') {
        const transaction = target.$transaction.bind(target) as (
          callback: (tx: Prisma.TransactionClient) => Promise<unknown>,
          options?: ImportTransactionOptions,
        ) => Promise<unknown>;
        return (
          callback: (tx: Prisma.TransactionClient) => Promise<unknown>,
          options?: ImportTransactionOptions,
        ) =>
          transaction(async (tx) => {
            const shipmentDelegate = tx.loHang;
            const failingShipmentDelegate = Object.create(
              shipmentDelegate,
            ) as Prisma.TransactionClient['loHang'];
            const failingCreate = (args: Prisma.LoHangCreateArgs) =>
              shipmentDelegate.create(args).then(() => {
                throw failure;
              }) as unknown as ReturnType<typeof shipmentDelegate.create>;
            Object.defineProperty(failingShipmentDelegate, 'create', {
              value: failingCreate,
            });
            const wrappedTx = Object.create(tx) as Prisma.TransactionClient;
            Object.defineProperty(wrappedTx, 'loHang', {
              value: failingShipmentDelegate,
            });
            return callback(wrappedTx);
          }, options);
      }
      const value: unknown = Reflect.get(target, property, target);
      return (
        typeof value === 'function' ? value.bind(target) : value
      ) as never;
    },
  });
}

const enabled = process.env.RUN_DB_INTEGRATION_TESTS === '1';
const databaseDescribe = enabled ? describe : describe.skip;

function assertDevelopmentDatabase() {
  const url = new URL(
    process.env.DATABASE_URL ??
      'postgresql://bargelink:change_me@localhost:5433/bargelink',
  );
  const expectedPort = process.env.POSTGRES_PORT ?? '5433';
  const expectedDatabase = process.env.POSTGRES_DB ?? 'bargelink';
  if (
    !new Set(['localhost', '127.0.0.1', '::1', '[::1]']).has(url.hostname) ||
    url.port !== expectedPort ||
    url.pathname !== `/${expectedDatabase}`
  ) {
    throw new Error(
      'Excel import integration tests require the configured loopback development database and expected port/database name.',
    );
  }
}

async function makeWorkbook(prefix: string) {
  const workbook = new ExcelJS.Workbook();
  const locations = workbook.addWorksheet('Locations');
  locations.addRow(HEADERS.Locations);
  locations.addRow([
    `${prefix}-A`,
    'Synthetic origin',
    'icd',
    'Bac Ninh',
    null,
    106.1,
    21.1,
    true,
    'synthetic',
    'excel-import-e2e',
    null,
    '2026-11-21T00:00:00Z',
  ]);
  locations.addRow([
    `${prefix}-B`,
    'Synthetic destination',
    'seaport',
    'Hai Phong',
    null,
    106.7,
    20.9,
    true,
    'synthetic',
    'excel-import-e2e',
    null,
    '2026-11-21T00:00:00Z',
  ]);
  const routes = workbook.addWorksheet('Routes');
  routes.addRow(HEADERS.Routes);
  routes.addRow([
    `${prefix}-R`,
    `${prefix}-A`,
    `${prefix}-B`,
    'road',
    110,
    2.5,
    'synthetic',
    'excel-import-e2e',
    null,
    '2026-11-21T00:00:00Z',
  ]);
  const tariffs = workbook.addWorksheet('Tariffs');
  tariffs.addRow(HEADERS.Tariffs);
  tariffs.addRow([
    `${prefix}-T`,
    'Synthetic rate',
    'road',
    'linehaul',
    'per_teu',
    '1250000',
    `${prefix}-R`,
    '2026-01-01T00:00:00Z',
    null,
    'synthetic',
    'excel-import-e2e',
    null,
    '2026-11-21T00:00:00Z',
  ]);
  const shipments = workbook.addWorksheet('Shipments');
  shipments.addRow(HEADERS.Shipments);
  shipments.addRow([
    `${prefix}-S`,
    `${prefix}-A`,
    `${prefix}-B`,
    2,
    3,
    '2026-12-01T08:00:00+07:00',
    '2026-12-02T18:00:00+07:00',
    'synthetic',
    'excel-import-e2e',
    null,
    '2026-11-21T00:00:00Z',
  ]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

databaseDescribe('Excel imports API (PostgreSQL/PostGIS integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const prefix = `XLSX-${randomUUID()}`;

  beforeAll(async () => {
    assertDevelopmentDatabase();
    const testingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = testingModule.createNestApplication();
    setupApp(app);
    await app.init();
    await initializeBusinessSessions(app);
    prisma = app.get(PrismaService);
    const checks = await prisma.$queryRaw<
      Array<{ database_name: string; postgis_version: string | null }>
    >`
      SELECT current_database() AS database_name, postgis_full_version() AS postgis_version
    `;
    if (
      checks[0]?.database_name !== (process.env.POSTGRES_DB ?? 'bargelink') ||
      !checks[0]?.postgis_version
    ) {
      throw new Error(
        'Configured development DB is missing expected database or PostGIS.',
      );
    }
  });

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.$transaction(async (tx) => {
          await tx.loHang.deleteMany({
            where: { referenceCode: { in: [`${prefix}-S`, `${prefix}-FAIL`] } },
          });
          await tx.bieuPhi.deleteMany({ where: { code: `${prefix}-T` } });
          await tx.tuyen.deleteMany({ where: { code: `${prefix}-R` } });
          await tx.diemNut.deleteMany({
            where: {
              code: {
                in: [
                  `${prefix}-A`,
                  `${prefix}-B`,
                  `${prefix}-RB`,
                  `${prefix}-C`,
                  `${prefix}-D`,
                ],
              },
            },
          });
        });
      }
    } finally {
      if (app) {
        await cleanupBusinessSessions(app);
        await app.close();
      }
    }
  });

  it('validates mixed sheets without writes, rejects mixed commit, imports authorized shipments atomically and rejects re-import', async () => {
    const workbook = await makeWorkbook(prefix);
    const dryRun = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .post('/api/v1/imports/excel')
      .field('dryRun', 'true')
      .attach('file', workbook, {
        filename: 'import.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    if (dryRun.status !== 201) throw new Error(JSON.stringify(dryRun.body));
    expect(dryRun.body).toMatchObject({
      status: 'validated',
      totalRows: 5,
      rowCounts: { Locations: 2, Routes: 1, Tariffs: 1, Shipments: 1 },
    });
    expect(
      await prisma.diemNut.count({
        where: { code: { in: [`${prefix}-A`, `${prefix}-B`, `${prefix}-RB`] } },
      }),
    ).toBe(0);

    const invalidWorkbook = await makeInvalidWorkbook(prefix);
    const invalid = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .post('/api/v1/imports/excel')
      .attach('file', invalidWorkbook, {
        filename: 'invalid.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      .expect(400);
    const invalidBody = invalid.body as {
      code: string;
      status: string;
      totalRows: number;
      rowCounts: {
        Locations: number;
        Routes: number;
        Tariffs: number;
        Shipments: number;
      };
      errors: Array<{ sheet: string; row: number; field: string }>;
    };
    expect(invalidBody).toMatchObject({
      code: 'IMPORT_VALIDATION_FAILED',
      status: 'failed',
      totalRows: 2,
      rowCounts: { Locations: 1, Shipments: 1 },
    });
    expect(
      invalidBody.errors.some(
        (issue) =>
          issue.sheet === 'Shipments' &&
          issue.row === 2 &&
          issue.field === 'destinationNodeId',
      ),
    ).toBe(true);
    expect(
      await prisma.diemNut.count({ where: { code: `${prefix}-RB` } }),
    ).toBe(0);

    // No v3 role may atomically write both catalog and shipments. Keep the
    // mixed workbook negative; create its catalog dependencies as real ADMIN.
    const countBefore = await prisma.loHang.count();
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/api/v1/imports/excel')
      .attach('file', workbook, 'mixed.xlsx')
      .expect(403);
    expect(await prisma.loHang.count()).toBe(countBefore);
    expect(
      await prisma.diemNut.count({
        where: { code: { in: [`${prefix}-A`, `${prefix}-B`] } },
      }),
    ).toBe(0);
    const nodes = [];
    for (const suffix of ['A', 'B']) {
      const res = await request(
        app.getHttpServer() as Parameters<typeof request>[0],
      )
        .post('/api/v1/locations')
        .send({
          code: `${prefix}-${suffix}`,
          name: 'Synthetic Excel dependency ' + suffix,
          nodeType: suffix === 'A' ? 'icd' : 'seaport',
          longitude: suffix === 'A' ? 106.1 : 106.7,
          latitude: suffix === 'A' ? 21.1 : 20.9,
          dataLabel: 'synthetic',
          sourceName: 'excel-import-e2e',
        })
        .expect(201);
      nodes.push((res.body as { id: string }).id);
    }
    const route = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .post('/api/v1/routes')
      .send({
        code: `${prefix}-R`,
        originNodeId: nodes[0],
        destinationNodeId: nodes[1],
        mode: 'road',
        distanceKm: 110,
        durationHours: 2.5,
        dataLabel: 'synthetic',
        sourceName: 'excel-import-e2e',
      })
      .expect(201);
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/api/v1/tariffs')
      .send({
        code: `${prefix}-T`,
        name: 'Synthetic rate',
        mode: 'road',
        feeKind: 'linehaul',
        basis: 'per_teu',
        amountVnd: '1250000',
        routeId: (route.body as { id: string }).id,
        validFrom: '2026-01-01T00:00:00Z',
        dataLabel: 'synthetic',
        sourceName: 'excel-import-e2e',
      })
      .expect(201);
    const shipmentBook = new ExcelJS.Workbook();
    await shipmentBook.xlsx.load(
      workbook as unknown as Parameters<typeof shipmentBook.xlsx.load>[0],
    );
    for (const name of ['Locations', 'Routes', 'Tariffs'])
      shipmentBook.removeWorksheet(name);
    const shipmentWorkbook = Buffer.from(await shipmentBook.xlsx.writeBuffer());
    const auditBefore = await prisma.businessWriteAudit.count({
      where: { action: 'excel_import.import' },
    });
    const imported = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .post('/api/v1/imports/excel')
      .attach('file', shipmentWorkbook, {
        filename: 'import.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      .expect(201);
    expect(imported.body).toMatchObject({
      status: 'imported',
      totalRows: 1,
      rowCounts: { Locations: 0, Routes: 0, Tariffs: 0, Shipments: 1 },
    });
    expect(
      await prisma.businessWriteAudit.count({
        where: { action: 'excel_import.import' },
      }),
    ).toBe(auditBefore + 1);
    const tariff = await prisma.bieuPhi.findUnique({
      where: {
        code_validFrom: {
          code: `${prefix}-T`,
          validFrom: new Date('2026-01-01T00:00:00Z'),
        },
      },
    });
    expect(tariff?.amountVnd.toString()).toBe('1250000');
    expect(
      await prisma.loHang.count({ where: { referenceCode: `${prefix}-S` } }),
    ).toBe(1);

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/api/v1/imports/excel')
      .attach('file', shipmentWorkbook, {
        filename: 'import.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      .expect(409);
    expect(
      await prisma.loHang.count({ where: { referenceCode: `${prefix}-S` } }),
    ).toBe(1);
  });

  it('rolls back rows already inserted when a later insert fails inside the database transaction', async () => {
    const failure = new Error('synthetic failure after shipment insert');
    const service = new ExcelImportService(
      failAfterShipmentInsert(prisma, failure),
    );
    const workbook = await makeRollbackWorkbook(prefix);
    await expect(service.import(workbook, false)).rejects.toBe(failure);
    expect(
      await prisma.diemNut.count({
        where: { code: { in: [`${prefix}-C`, `${prefix}-D`] } },
      }),
    ).toBe(0);
    expect(
      await prisma.loHang.count({ where: { referenceCode: `${prefix}-FAIL` } }),
    ).toBe(0);
  });
});
