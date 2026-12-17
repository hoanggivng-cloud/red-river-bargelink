import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import {
  businessRequest as request,
  initializeBusinessSessions,
  cleanupBusinessSessions,
} from './business-session-fixture';
import { AppModule } from '../src/app.module';
import { Prisma } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup';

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
      'Planning integration tests require the configured loopback development database and expected port/database name.',
    );
  }
}

databaseDescribe('Plans API (PostgreSQL/PostGIS integration)', () => {
  let app: INestApplication | undefined;
  let prisma: PrismaService | undefined;
  const prefix = `PLAN-E2E-${randomUUID()}`;
  const planId = randomUUID();
  const shipmentId = randomUUID();
  const originId = randomUUID();
  const destinationId = randomUUID();
  const originCode = `${prefix}-O`;
  const destinationCode = `${prefix}-D`;
  const windowStart = new Date('2026-12-01T00:00:00.000Z');
  const windowEnd = new Date('2026-12-08T00:00:00.000Z');
  const inputSnapshot = {
    fixture: 'planning-api-e2e',
    synthetic: true,
    shipment: { containers20ft: 2, containers40ft: 1 },
  };

  beforeAll(async () => {
    assertDevelopmentDatabase();
    const testingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = testingModule.createNestApplication();
    setupApp(app);
    await app.init();
    await initializeBusinessSessions(app);
    const db = app.get(PrismaService);
    prisma = db;

    const database = await db.$queryRaw<
      Array<{ database_name: string; postgis_version: string | null }>
    >`SELECT current_database() AS database_name, postgis_full_version() AS postgis_version`;
    if (
      database[0]?.database_name !== (process.env.POSTGRES_DB ?? 'bargelink') ||
      !database[0]?.postgis_version
    ) {
      throw new Error(
        'Planning integration tests require the configured development database with PostGIS.',
      );
    }

    await db.$executeRaw`
      INSERT INTO "diem_nut" (
        "id", "ma", "ten", "loai", "geom", "dang_hoat_dong",
        "nhan_du_lieu", "ten_nguon"
      ) VALUES (
        ${originId}::uuid, ${originCode}, ${originCode}, 'industrial_cluster'::"node_type",
        ST_SetSRID(ST_MakePoint(106.1, 21.1), 4326), true,
        'synthetic'::"data_label", 'planning-api-e2e'
      )
    `;
    await db.$executeRaw`
      INSERT INTO "diem_nut" (
        "id", "ma", "ten", "loai", "geom", "dang_hoat_dong",
        "nhan_du_lieu", "ten_nguon"
      ) VALUES (
        ${destinationId}::uuid, ${destinationCode}, ${destinationCode}, 'seaport'::"node_type",
        ST_SetSRID(ST_MakePoint(106.7, 20.9), 4326), true,
        'synthetic'::"data_label", 'planning-api-e2e'
      )
    `;
    await db.loHang.create({
      data: {
        id: shipmentId,
        referenceCode: `${prefix}-S`,
        originNode: { connect: { id: originId } },
        destinationNode: { connect: { id: destinationId } },
        containers20ft: 2,
        containers40ft: 1,
        readyAt: new Date('2026-12-01T08:00:00.000Z'),
        cutoffAt: new Date('2026-12-02T08:00:00.000Z'),
        dataLabel: 'synthetic',
        sourceName: 'planning-api-e2e',
      },
    });
    await db.keHoach.create({
      data: {
        id: planId,
        status: 'queued',
        objectiveMode: 'cheapest',
        riskBeta: new Prisma.Decimal('0.8'),
        windowStart,
        windowEnd,
        randomSeed: 9007199254740993n,
        inputSnapshot,
        assignments: {
          create: {
            shipment: { connect: { id: shipmentId } },
            mode: 'truck',
          },
        },
      },
    });
  }, 30_000);

  afterAll(async () => {
    try {
      if (prisma) {
        await prisma.$transaction(async (tx) => {
          await tx.phanBo.deleteMany({ where: { planId } });
          await tx.keHoach.deleteMany({ where: { id: planId } });
          await tx.loHang.deleteMany({ where: { id: shipmentId } });
          await tx.diemNut.deleteMany({
            where: { id: { in: [originId, destinationId] } },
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

  it('lists plans by status with pagination and stable serialization', async () => {
    const response = await request(
      app!.getHttpServer() as Parameters<typeof request>[0],
    )
      .get('/api/v1/plans')
      .query({ status: 'queued', page: 1, limit: 5 })
      .expect(200);

    const body = response.body as {
      data: Array<{ id: string; randomSeed: string | null; riskBeta: string }>;
      meta: { page: number; limit: number; total: number; totalPages: number };
    };
    expect(body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: planId,
          randomSeed: '9007199254740993',
          riskBeta: '0.8',
        }),
      ]),
    );
    expect(body.meta).toEqual(expect.objectContaining({ page: 1, limit: 5 }));
  });

  it('returns the plan snapshots and its related allocation', async () => {
    const response = await request(
      app!.getHttpServer() as Parameters<typeof request>[0],
    )
      .get(`/api/v1/plans/${planId}`)
      .expect(200);

    expect(response.body).toMatchObject({
      id: planId,
      inputSnapshot,
      outputSnapshot: null,
      assignments: [
        expect.objectContaining({
          shipmentId,
          mode: 'truck',
          bargeTripId: null,
        }),
      ],
    });
    const stored = await prisma!.keHoach.findUnique({
      where: { id: planId },
      select: { inputSnapshot: true, outputSnapshot: true },
    });
    expect(stored).toEqual({ inputSnapshot, outputSnapshot: null });
  });

  it('lists allocations by parent plan and paginates the relation', async () => {
    const response = await request(
      app!.getHttpServer() as Parameters<typeof request>[0],
    )
      .get(`/api/v1/plans/${planId}/allocations`)
      .query({ page: 1, limit: 10 })
      .expect(200);

    expect(response.body).toMatchObject({
      data: [expect.objectContaining({ shipmentId, mode: 'truck' })],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
  });

  it('returns 400 for malformed IDs or filters and 404 for missing plans', async () => {
    const server = app!.getHttpServer() as Parameters<typeof request>[0];
    await request(server).get('/api/v1/plans/not-a-uuid').expect(400);
    await request(server).get('/api/v1/plans?status=unknown').expect(400);
    await request(server)
      .get('/api/v1/plans/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')
      .expect(404);
    await request(server)
      .get('/api/v1/plans/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/allocations')
      .expect(404);
  });
});
