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
}

interface TariffResponse {
  id: string;
  code: string;
  amountVnd: string;
  routeId: string | null;
  validFrom: string;
  validTo: string | null;
  route: RouteResponse | null;
}

interface TariffListResponse {
  data: TariffResponse[];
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
      'Tariffs integration tests only run against the configured local development database (loopback host, expected port, expected database name).',
    );
  }
}

databaseDescribe('Tariffs API (PostgreSQL integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const prefix = `E2E-${randomUUID()}`;
  const sourceName = 'tariffs-api-e2e';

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

  const routeBody = (
    code: string,
    originNodeId: string,
    destinationNodeId: string,
  ) => ({
    code,
    originNodeId,
    destinationNodeId,
    mode: 'road',
    distanceKm: 40,
    durationHours: 1,
    dataLabel: 'synthetic',
    sourceName,
  });

  const tariffBody = (
    code: string,
    routeId: string | null,
    validFrom: string,
    validTo: string | null,
    amountVnd = '9007199254740993',
  ) => ({
    code,
    name: `${prefix} Linehaul`,
    mode: 'road',
    feeKind: 'linehaul',
    basis: 'per_teu',
    amountVnd,
    routeId,
    validFrom,
    validTo,
    dataLabel: 'synthetic',
    sourceName,
    sourceUrl: 'https://example.test/tariffs',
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
        const fixtureCodePattern = `${prefix}-%`;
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
        await attemptCleanup(
          () => prisma.$executeRaw`
          DELETE FROM "bieu_phi"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = ${sourceName}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `,
        );
        await attemptCleanup(
          () => prisma.$executeRaw`
          DELETE FROM "chuyen_sa_lan"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = ${sourceName}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `,
        );
        await attemptCleanup(
          () => prisma.$executeRaw`
          DELETE FROM "tuyen"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = ${sourceName}
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `,
        );
        await attemptCleanup(
          () => prisma.$executeRaw`
          DELETE FROM "diem_nut"
          WHERE "ma" LIKE ${fixtureCodePattern}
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

  it('creates, reads, updates, filters, paginates and deletes tariffs', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    const originResponse = await api
      .post('/api/v1/locations')
      .send(locationBody(`${prefix}-ORIGIN`, `${prefix} origin`))
      .expect(201);
    const destinationResponse = await api
      .post('/api/v1/locations')
      .send(locationBody(`${prefix}-DEST`, `${prefix} destination`))
      .expect(201);
    const origin = originResponse.body as LocationResponse;
    const destination = destinationResponse.body as LocationResponse;
    const routeResponse = await api
      .post('/api/v1/routes')
      .send(routeBody(`${prefix}-ROUTE`, origin.id, destination.id))
      .expect(201);
    const route = routeResponse.body as RouteResponse;
    const tariffCode = `${prefix}-LINEHAUL`;

    const firstResponse = await api
      .post('/api/v1/tariffs')
      .send(
        tariffBody(
          tariffCode,
          route.id,
          '2026-01-01T00:00:00.000Z',
          '2026-02-01T00:00:00.000Z',
        ),
      )
      .expect(201);
    const first = firstResponse.body as TariffResponse;
    expect(first.amountVnd).toBe('9007199254740993');
    expect(first.route).toMatchObject({ id: route.id, code: route.code });

    const adjacentResponse = await api
      .post('/api/v1/tariffs')
      .send(
        tariffBody(
          tariffCode,
          route.id,
          '2026-02-01T00:00:00.000Z',
          null,
          '1250000',
        ),
      )
      .expect(201);
    const adjacent = adjacentResponse.body as TariffResponse;
    expect(adjacent.validTo).toBeNull();

    await api
      .get(`/api/v1/tariffs/${first.id}`)
      .expect(200)
      .expect(({ body }: { body: TariffResponse }) => {
        expect(body.amountVnd).toBe('9007199254740993');
        expect(body.route?.id).toBe(route.id);
      });

    const listResponse = await api
      .get('/api/v1/tariffs')
      .query({
        q: prefix,
        mode: 'road',
        feeKind: 'linehaul',
        basis: 'per_teu',
        dataLabel: 'synthetic',
        routeId: route.id,
        validAt: '2026-02-01T00:00:00.000Z',
        page: 1,
        limit: 1,
      })
      .expect(200);
    const list = listResponse.body as TariffListResponse;
    expect(list.meta).toMatchObject({
      page: 1,
      limit: 1,
      total: 1,
      totalPages: 1,
    });
    expect(list.data).toHaveLength(1);

    await api
      .patch(`/api/v1/tariffs/${adjacent.id}`)
      .send({ amountVnd: '999999999999999999' })
      .expect(200)
      .expect(({ body }: { body: TariffResponse }) => {
        expect(body.amountVnd).toBe('999999999999999999');
      });

    await api.delete(`/api/v1/tariffs/${first.id}`).expect(204);
    await api.get(`/api/v1/tariffs/${first.id}`).expect(404);
  });

  it('rejects invalid UUIDs, route FKs, money and interval overlap', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    await api.get('/api/v1/tariffs/not-a-uuid').expect(400);
    await api
      .get('/api/v1/tariffs/8a4f0aa3-df27-4fb7-a135-5139158cb879')
      .expect(404);

    const originResponse = await api
      .post('/api/v1/locations')
      .send(locationBody(`${prefix}-VALID-ORIGIN`, `${prefix} valid origin`))
      .expect(201);
    const destinationResponse = await api
      .post('/api/v1/locations')
      .send(locationBody(`${prefix}-VALID-DEST`, `${prefix} valid destination`))
      .expect(201);
    const routeResponse = await api
      .post('/api/v1/routes')
      .send(
        routeBody(
          `${prefix}-VALID-ROUTE`,
          (originResponse.body as LocationResponse).id,
          (destinationResponse.body as LocationResponse).id,
        ),
      )
      .expect(201);
    const route = routeResponse.body as RouteResponse;
    const body = tariffBody(
      `${prefix}-OVERLAP`,
      route.id,
      '2026-01-01T00:00:00.000Z',
      '2026-03-01T00:00:00.000Z',
    );

    await api
      .post('/api/v1/tariffs')
      .send({ ...body, amountVnd: 10 })
      .expect(400);
    await api
      .post('/api/v1/tariffs')
      .send({ ...body, routeId: randomUUID() })
      .expect(404);
    await api
      .post('/api/v1/tariffs')
      .send({
        ...body,
        validTo: '2026-01-01T00:00:00.000Z',
      })
      .expect(400);
    await api.post('/api/v1/tariffs').send(body).expect(201);
    await api
      .post('/api/v1/tariffs')
      .send(
        tariffBody(
          body.code,
          route.id,
          '2026-02-01T00:00:00.000Z',
          '2026-04-01T00:00:00.000Z',
        ),
      )
      .expect(409);
    await api
      .post('/api/v1/tariffs')
      .send(
        tariffBody(
          body.code,
          null,
          '2026-01-01T00:00:00.000Z',
          '2026-03-01T00:00:00.000Z',
        ),
      )
      .expect(409);
  });

  it('keeps Health, Locations and Routes endpoints working', async () => {
    const api = request(app.getHttpServer() as Parameters<typeof request>[0]);
    await api.get('/api/v1/health').expect(200);
    await api.get('/api/v1/locations').expect(200);
    await api.get('/api/v1/routes').expect(200);
  });
});
