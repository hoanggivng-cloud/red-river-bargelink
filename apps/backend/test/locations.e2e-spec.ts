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

interface TestLocation {
  id: string;
  code: string;
  longitude: number;
  latitude: number;
  isActive: boolean;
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
      'Locations integration tests only run against the configured local development database (loopback host, expected port, expected database name).',
    );
  }
}

databaseDescribe('Locations API (PostgreSQL/PostGIS integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const prefix = `E2E-${randomUUID()}`;

  const locationBody = (code: string, name: string) => ({
    code,
    name,
    nodeType: 'icd',
    province: 'Bac Ninh',
    longitude: 106.1,
    latitude: 21.1,
    dataLabel: 'synthetic',
    sourceName: 'locations-api-e2e',
  });

  async function createLocation(code: string, name: string) {
    const response = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .post('/api/v1/locations')
      .send(locationBody(code, name))
      .expect(201);
    const body = response.body as unknown as TestLocation;
    return body;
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
          DELETE FROM "tuyen"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = 'locations-api-e2e'
            AND "nhan_du_lieu" = 'synthetic'::"data_label"
        `;
        await prisma.$executeRaw`
          DELETE FROM "diem_nut"
          WHERE "ma" LIKE ${fixtureCodePattern}
            AND "ten_nguon" = 'locations-api-e2e'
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

  it('creates, reads, updates, filters, paginates, and deletes locations', async () => {
    const first = await createLocation(`${prefix}-A`, `${prefix} Alpha`);
    const second = await createLocation(`${prefix}-B`, `${prefix} Beta`);
    expect(first.longitude).toBe(106.1);
    expect(first.latitude).toBe(21.1);
    expect(first.isActive).toBe(true);

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get(`/api/v1/locations/${first.id}`)
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as {
          code: string;
          nodeType: string;
        };
        expect(body.code).toBe(first.code);
        expect(body.nodeType).toBe('icd');
      });

    const page = await request(
      app.getHttpServer() as Parameters<typeof request>[0],
    )
      .get('/api/v1/locations')
      .query({ q: prefix, nodeType: 'icd', page: 1, limit: 1 })
      .expect(200);
    const pageBody = page.body as unknown as {
      meta: { page: number; limit: number; total: number; totalPages: number };
      data: Array<{ id: string }>;
    };
    expect(pageBody.meta).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      totalPages: 2,
    });
    expect(pageBody.data).toHaveLength(1);
    expect(pageBody.data[0].id).toBe(first.id);

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .patch(`/api/v1/locations/${first.id}`)
      .send({ name: `${prefix} Updated`, longitude: 107, latitude: 22 })
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as {
          name: string;
          longitude: number;
          latitude: number;
        };
        expect(body.name).toBe(`${prefix} Updated`);
        expect(body.longitude).toBe(107);
        expect(body.latitude).toBe(22);
      });

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .delete(`/api/v1/locations/${second.id}`)
      .expect(204);
  });

  it('rejects invalid coordinates and reports duplicate codes as conflicts', async () => {
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/api/v1/locations')
      .send({
        ...locationBody(`${prefix}-BAD`, `${prefix} Bad`),
        longitude: 181,
      })
      .expect(400);

    const location = await createLocation(
      `${prefix}-DUP`,
      `${prefix} Duplicate`,
    );
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .post('/api/v1/locations')
      .send(locationBody(location.code, `${prefix} Duplicate Again`))
      .expect(409);
  });

  it('returns 400 for malformed UUIDs and 404 for missing locations', async () => {
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/api/v1/locations/not-a-uuid')
      .expect(400);
    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/api/v1/locations/8a4f0aa3-df27-4fb7-a135-5139158cb879')
      .expect(404);
  });

  it('returns 409 rather than deleting a referenced location', async () => {
    const origin = await createLocation(`${prefix}-FK-A`, `${prefix} FK A`);
    const destination = await createLocation(
      `${prefix}-FK-B`,
      `${prefix} FK B`,
    );
    const routeCode = `${prefix}-ROUTE`;
    await prisma.$executeRaw`
      INSERT INTO "tuyen" (
        "id", "ma", "diem_di_id", "diem_den_id", "loai_phuong_thuc",
        "nhan_du_lieu", "ten_nguon"
      ) VALUES (
        ${randomUUID()}::uuid,
        ${routeCode},
        ${origin.id}::uuid,
        ${destination.id}::uuid,
        'road'::"transport_mode",
        'synthetic'::"data_label",
        'locations-api-e2e'
      )
    `;

    await request(app.getHttpServer() as Parameters<typeof request>[0])
      .delete(`/api/v1/locations/${origin.id}`)
      .expect(409);
  });
});
