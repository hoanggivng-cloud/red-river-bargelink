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

interface RouteResponse {
  id: string;
  code: string;
  originNodeId: string;
  destinationNodeId: string;
  distanceKm: number | null;
  durationHours: number | null;
  sourceRetrievedAt: string | null;
  createdAt: string;
  updatedAt: string;
  originNode: { id: string; code: string };
  destinationNode: { id: string; code: string };
}

interface RouteListResponse {
  data: RouteResponse[];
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
      'Routes integration tests only run against the configured local development database (loopback host, expected port, expected database name).',
    );
  }
}

databaseDescribe('Routes API (PostgreSQL/PostGIS integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const prefix = `E2E-${randomUUID()}`;
  const routeSource = 'routes-api-e2e';
  const locationSource = 'routes-api-e2e';

  const locationBody = (code: string, name: string) => ({
    code,
    name,
    nodeType: 'icd',
    province: 'Bac Ninh',
    longitude: 106.1,
    latitude: 21.1,
    dataLabel: 'synthetic',
    sourceName: locationSource,
  });

  const routeBody = (
    code: string,
    originNodeId: string,
    destinationNodeId: string,
  ) => ({
    code,
    originNodeId,
    destinationNodeId,
    mode: 'road',
    distanceKm: 42.5,
    durationHours: 1.25,
    dataLabel: 'synthetic',
    sourceName: routeSource,
    sourceUrl: 'https://example.test/routes',
    sourceRetrievedAt: '2026-11-21T04:00:00.000Z',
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
        const fixtureCodePattern = `${prefix}-%`;
        await prisma.$executeRaw`
          DELETE FROM "chuyen_sa_lan"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = ${routeSource}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `;
        await prisma.$executeRaw`
          DELETE FROM "tuyen"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = ${routeSource}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `;
        await prisma.$executeRaw`
          DELETE FROM "diem_nut"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = ${locationSource}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `;
      }
    } finally {
      if (app) {
        await cleanupBusinessSessions(app);
        await app.close();
      }
    }
  });

  it('creates, reads, updates, searches, filters, paginates, and deletes routes', async () => {
    const origin = await createLocation('ORIGIN');
    const destination = await createLocation('DESTINATION');
    const routeCode = `${prefix}-ROAD`;
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);

    const createdResponse = await api
      .post('/api/v1/routes')
      .send(routeBody(routeCode, origin.id, destination.id))
      .expect(201);
    const created = createdResponse.body as RouteResponse;
    await api
      .post('/api/v1/routes')
      .send(routeBody(`${prefix}-ROAD-B`, origin.id, destination.id))
      .expect(201);
    expect(created).toMatchObject({
      code: routeCode,
      originNodeId: origin.id,
      destinationNodeId: destination.id,
      distanceKm: 42.5,
      durationHours: 1.25,
      originNode: { id: origin.id, code: origin.code },
      destinationNode: { id: destination.id, code: destination.code },
    });
    expect(created.createdAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    expect(created.updatedAt).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    expect(created.sourceRetrievedAt).toBe('2026-11-21T04:00:00.000Z');

    await api
      .get(`/api/v1/routes/${created.id}`)
      .expect(200)
      .expect(({ body }: { body: RouteResponse }) => {
        expect(body.code).toBe(routeCode);
        expect(body.originNode.code).toBe(origin.code);
      });

    const listResponse = await api
      .get('/api/v1/routes')
      .query({
        q: prefix,
        mode: 'road',
        dataLabel: 'synthetic',
        page: 1,
        limit: 1,
      })
      .expect(200);
    const list = listResponse.body as RouteListResponse;
    expect(list.meta).toMatchObject({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(list.data).toHaveLength(1);
    const secondPage = await api
      .get('/api/v1/routes')
      .query({ q: prefix, mode: 'road', page: 2, limit: 1 })
      .expect(200);
    expect((secondPage.body as RouteListResponse).meta).toMatchObject({
      page: 2,
      total: 2,
      totalPages: 2,
    });

    await api
      .patch(`/api/v1/routes/${created.id}`)
      .send({ distanceKm: null, mode: 'waterway' })
      .expect(200)
      .expect(({ body }: { body: RouteResponse & { mode: string } }) => {
        expect(body.distanceKm).toBeNull();
        expect(body.mode).toBe('waterway');
      });

    await api.delete(`/api/v1/routes/${created.id}`).expect(204);
    await api.get(`/api/v1/routes/${created.id}`).expect(404);
  });

  it('rejects invalid input, missing endpoints, duplicate codes, and missing routes', async () => {
    const origin = await createLocation('VALIDATION-ORIGIN');
    const destination = await createLocation('VALIDATION-DESTINATION');
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const validBody = routeBody(
      `${prefix}-VALIDATION`,
      origin.id,
      destination.id,
    );

    await api.get('/api/v1/routes/not-a-uuid').expect(400);
    await api
      .get('/api/v1/routes/8a4f0aa3-df27-4fb7-a135-5139158cb879')
      .expect(404);
    await api
      .post('/api/v1/routes')
      .send({ ...validBody, originNodeId: randomUUID() })
      .expect(404);
    await api
      .post('/api/v1/routes')
      .send({ ...validBody, destinationNodeId: origin.id })
      .expect(400);
    await api
      .post('/api/v1/routes')
      .send({ ...validBody, distanceKm: -1 })
      .expect(400);
    await api
      .post('/api/v1/routes')
      .send({ ...validBody, durationHours: 0 })
      .expect(400);

    const createdResponse = await api
      .post('/api/v1/routes')
      .send(validBody)
      .expect(201);
    const created = createdResponse.body as RouteResponse;
    await api.post('/api/v1/routes').send(validBody).expect(409);
    await api
      .patch(`/api/v1/routes/${created.id}`)
      .send({ originNodeId: randomUUID() })
      .expect(404);
  });

  it('protects referenced routes and keeps Health and Locations endpoints working', async () => {
    const origin = await createLocation('FK-ORIGIN');
    const destination = await createLocation('FK-DESTINATION');
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const routeCode = `${prefix}-FK-ROUTE`;
    const createdResponse = await api
      .post('/api/v1/routes')
      .send(routeBody(routeCode, origin.id, destination.id))
      .expect(201);
    const created = createdResponse.body as RouteResponse;

    await prisma.$executeRaw`
      INSERT INTO "chuyen_sa_lan" (
        "id", "ma", "tuyen_id", "roi_cang_luc", "du_kien_den_luc",
        "suc_chua_teu", "mua", "nhan_du_lieu", "ten_nguon"
      ) VALUES (
        ${randomUUID()}::uuid,
        ${`${prefix}-TRIP`},
        ${created.id}::uuid,
        ${new Date('2026-12-01T00:00:00.000Z')},
        ${new Date('2026-12-01T02:00:00.000Z')},
        100,
        'all_year'::"season",
        'synthetic'::"data_label",
        ${routeSource}
      )
    `;

    await api.delete(`/api/v1/routes/${created.id}`).expect(409);
    await api.get('/api/v1/health').expect(200);
    await api.get(`/api/v1/locations/${origin.id}`).expect(200);
  });
});
