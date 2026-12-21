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
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup';

const integrationEnabled = process.env.RUN_DB_INTEGRATION_TESTS === '1';
const databaseDescribe = integrationEnabled ? describe : describe.skip;

interface LocationResponse {
  id: string;
  code: string;
}

interface ShipmentResponse {
  id: string;
  referenceCode: string | null;
  originNodeId: string;
  destinationNodeId: string;
  containers20ft: number;
  containers40ft: number;
  containerCount: number;
  teuTotal: number;
  readyAt: string;
  cutoffAt: string;
  createdAt: string;
  updatedAt: string;
  originNode: { id: string; code: string };
  destinationNode: { id: string; code: string };
}

interface ShipmentListResponse {
  data: ShipmentResponse[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

function assertDevelopmentDatabase(): void {
  const connectionString =
    process.env.DATABASE_URL ??
    'postgresql://bargelink:change_me@localhost:5433/bargelink';
  const databaseUrl = new URL(connectionString);
  const databaseName = databaseUrl.pathname.replace(/^\//, '');
  const expectedPort = process.env.POSTGRES_PORT ?? '5433';
  const expectedDatabase = process.env.POSTGRES_DB ?? 'bargelink';
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

  if (
    !localHosts.has(databaseUrl.hostname) ||
    databaseUrl.port !== expectedPort ||
    databaseName !== expectedDatabase
  ) {
    throw new Error(
      'Shipments integration tests only run against the configured local development database (loopback host, expected port, expected database name).',
    );
  }
}

databaseDescribe('Shipments API (PostgreSQL/PostGIS integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const prefix = `E2E-${randomUUID()}`;
  const sourceName = 'shipments-api-e2e';

  const locationBody = (code: string, name: string) => ({
    code,
    name,
    nodeType: 'icd',
    province: 'Bac Ninh',
    longitude: 106.1,
    latitude: 21.1,
    dataLabel: 'synthetic',
    sourceName,
  });

  const shipmentBody = (
    referenceCode: string | null,
    originNodeId: string,
    destinationNodeId: string,
    containers20ft = 2,
    containers40ft = 3,
    readyAt = '2026-12-01T08:00:00+07:00',
    cutoffAt = '2026-12-02T18:00:00+07:00',
  ) => ({
    referenceCode,
    originNodeId,
    destinationNodeId,
    containers20ft,
    containers40ft,
    readyAt,
    cutoffAt,
    dataLabel: 'synthetic',
    sourceName,
    sourceUrl: 'https://example.test/shipments',
    sourceRetrievedAt: '2026-11-21T04:00:00.000Z',
  });

  beforeAll(async () => {
    assertDevelopmentDatabase();
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    await initializeBusinessSessions(app);
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    try {
      if (prisma) {
        const codePattern = `${prefix}-%`;
        const cleanupFailures: unknown[] = [];
        const attemptCleanup = async (
          cleanup: () => Promise<unknown>,
        ): Promise<void> => {
          try {
            await cleanup();
          } catch (error) {
            cleanupFailures.push(error);
          }
        };
        await attemptCleanup(() =>
          prisma.phieuEir.deleteMany({
            where: {
              storageKey: { startsWith: prefix },
              dataLabel: 'synthetic',
            },
          }),
        );
        await attemptCleanup(() =>
          prisma.loHang.deleteMany({
            where: {
              referenceCode: { startsWith: prefix },
              sourceName,
              dataLabel: 'synthetic',
            },
          }),
        );
        await attemptCleanup(
          () => prisma.$executeRaw`
          DELETE FROM "diem_nut"
          WHERE "ma" LIKE ${codePattern}
            AND "ten_nguon" = ${sourceName}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `,
        );
        if (cleanupFailures.length) {
          throw new Error(
            `${cleanupFailures.length} synthetic fixture cleanup operation(s) failed.`,
          );
        }
      }
    } finally {
      if (app) {
        await cleanupBusinessSessions(app);
        await app.close();
      }
    }
  });

  async function createLocation(suffix: string): Promise<LocationResponse> {
    const response = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .post('/api/v1/locations')
      .send(locationBody(`${prefix}-${suffix}`, `${prefix} ${suffix}`))
      .expect(201);
    return response.body as LocationResponse;
  }

  it('creates, reads, updates, filters, paginates and deletes shipments', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const origin = await createLocation('ORIGIN');
    const destination = await createLocation('DESTINATION');

    const firstResponse = await api
      .post('/api/v1/shipments')
      .send(shipmentBody(`${prefix}-REF-A`, origin.id, destination.id, 2, 3))
      .expect(201);
    const first = firstResponse.body as ShipmentResponse;
    expect(first).toMatchObject({
      referenceCode: `${prefix}-REF-A`,
      containers20ft: 2,
      containers40ft: 3,
      containerCount: 5,
      teuTotal: 8,
      originNode: { id: origin.id, code: origin.code },
      destinationNode: { id: destination.id, code: destination.code },
    });
    expect(first.readyAt).toBe('2026-12-01T01:00:00.000Z');
    expect(first.cutoffAt).toBe('2026-12-02T11:00:00.000Z');
    expect(first.createdAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);

    const secondResponse = await api
      .post('/api/v1/shipments')
      .send(
        shipmentBody(
          `${prefix}-REF-A`,
          origin.id,
          destination.id,
          1,
          1,
          '2026-12-01T09:00:00+07:00',
          '2026-12-03T09:00:00+07:00',
        ),
      )
      .expect(201);
    const second = secondResponse.body as ShipmentResponse;
    expect(second.containerCount).toBe(2);
    expect(second.teuTotal).toBe(3);

    await api
      .get(`/api/v1/shipments/${first.id}`)
      .expect(200)
      .expect(({ body }: { body: ShipmentResponse }) => {
        expect(body.referenceCode).toBe(`${prefix}-REF-A`);
        expect(body.teuTotal).toBe(8);
      });

    const listResponse = await api
      .get('/api/v1/shipments')
      .query({
        q: prefix,
        originNodeId: origin.id,
        destinationNodeId: destination.id,
        dataLabel: 'synthetic',
        page: 1,
        limit: 1,
      })
      .expect(200);
    const list = listResponse.body as ShipmentListResponse;
    expect(list.meta).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
      filteredTotals: {
        containerCount: 7,
        containers20ft: 3,
        containers40ft: 4,
        teuTotal: 11,
      },
    });
    expect(list.data).toHaveLength(1);
    const secondPageResponse = await api
      .get('/api/v1/shipments')
      .query({ q: prefix, page: 2, limit: 1 })
      .expect(200);
    expect((secondPageResponse.body as ShipmentListResponse).meta.total).toBe(
      2,
    );

    await api
      .patch(`/api/v1/shipments/${first.id}`)
      .send({ containers20ft: 0, containers40ft: 4 })
      .expect(200)
      .expect(({ body }: { body: ShipmentResponse }) => {
        expect(body.containerCount).toBe(4);
        expect(body.teuTotal).toBe(8);
      });

    await api.delete(`/api/v1/shipments/${first.id}`).expect(204);
    await api.get(`/api/v1/shipments/${first.id}`).expect(404);
  });

  it('rejects invalid UUID, FK, endpoint pair, quantities and time window', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const origin = await createLocation('VALID-ORIGIN');
    const destination = await createLocation('VALID-DESTINATION');
    const base = shipmentBody(`${prefix}-INVALID`, origin.id, destination.id);

    await api.get('/api/v1/shipments/not-a-uuid').expect(400);
    await api
      .get('/api/v1/shipments/8a4f0aa3-df27-4fb7-a135-5139158cb879')
      .expect(404);
    await api
      .post('/api/v1/shipments')
      .send({ ...base, originNodeId: randomUUID() })
      .expect(404);
    await api
      .post('/api/v1/shipments')
      .send({ ...base, destinationNodeId: origin.id })
      .expect(400);
    await api
      .post('/api/v1/shipments')
      .send({ ...base, containers20ft: 0, containers40ft: 0 })
      .expect(400);
    await api
      .post('/api/v1/shipments')
      .send({ ...base, containers20ft: -1 })
      .expect(400);
    await api
      .post('/api/v1/shipments')
      .send({ ...base, containers40ft: 1.5 })
      .expect(400);
    await api
      .post('/api/v1/shipments')
      .send({ ...base, cutoffAt: base.readyAt })
      .expect(400);
  });

  it('prevents deleting a shipment referenced by EIR and preserves other APIs', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const origin = await createLocation('FK-ORIGIN');
    const destination = await createLocation('FK-DESTINATION');
    const createdResponse = await api
      .post('/api/v1/shipments')
      .send(shipmentBody(`${prefix}-FK-REF`, origin.id, destination.id, 1, 0))
      .expect(201);
    const created = createdResponse.body as ShipmentResponse;

    await prisma.phieuEir.create({
      data: {
        storageKey: `${prefix}-eir/document.pdf`,
        mimeType: 'application/pdf',
        fileSizeBytes: 1n,
        sha256: 'a'.repeat(64),
        dataLabel: 'synthetic',
        shipment: { connect: { id: created.id } },
      },
    });

    await api.delete(`/api/v1/shipments/${created.id}`).expect(409);
    await api.get(`/api/v1/shipments/${created.id}`).expect(200);
    await api.get('/api/v1/health').expect(200);
    await api.get('/api/v1/locations').expect(200);
    await api.get('/api/v1/routes').expect(200);
    await api.get('/api/v1/tariffs').expect(200);
  });
});
