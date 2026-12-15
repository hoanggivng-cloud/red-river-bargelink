import { AuthModule } from '../auth/auth.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ForbiddenException, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import { HttpExceptionFilter } from './http-exception.filter';
import { setupApp } from '../setup';
import { LocationsController } from '../locations/locations.controller';
import { LocationsService } from '../locations/locations.service';
import { RoutesController } from '../routes/routes.controller';
import { RoutesService } from '../routes/routes.service';
import { TariffsController } from '../tariffs/tariffs.controller';
import { TariffsService } from '../tariffs/tariffs.service';
import { ShipmentsController } from '../shipments/shipments.controller';
import { ShipmentsService } from '../shipments/shipments.service';
import { ImportsController } from '../imports/imports.controller';
import { ExcelImportService } from '../imports/excel-import.service';
import { CapabilitiesController } from '../capabilities/capabilities.controller';
import {
  assertCatalogWritable,
  CATALOG_WRITES_DISABLED,
  CATALOG_WRITES_LOOPBACK_ONLY,
} from './catalog-write.guard';

const ID = '21dc8069-1786-4a8c-85e5-ecf1d839d051';
const RESOURCES = ['locations', 'routes', 'tariffs', 'shipments'] as const;

function crudMock() {
  return {
    findAll: jest.fn().mockResolvedValue({ data: [], total: 0 }),
    findOne: jest.fn().mockResolvedValue({ id: ID }),
    create: jest.fn().mockResolvedValue({ id: ID }),
    update: jest.fn().mockResolvedValue({ id: ID }),
    remove: jest.fn().mockResolvedValue(undefined),
  };
}

function httpServer(app: INestApplication): Parameters<typeof request>[0] {
  return app.getHttpServer() as Parameters<typeof request>[0];
}

describe('Catalogue/shipment write protection (server-side, default deny)', () => {
  let app: INestApplication | undefined;
  const services = {
    locations: crudMock(),
    routes: crudMock(),
    tariffs: crudMock(),
    shipments: crudMock(),
  };
  const excel = {
    import: jest.fn().mockResolvedValue({ status: 'validated' }),
  };

  async function start(env: Record<string, unknown>) {
    const module = await Test.createTestingModule({
      imports: [
        AuthModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          validate: (raw) =>
            validateEnvironment({
              ...raw,
              NODE_ENV: 'test',
              CATALOG_WRITES_ENABLED: undefined,
              ...env,
            }),
        }),
      ],
      controllers: [
        LocationsController,
        RoutesController,
        TariffsController,
        ShipmentsController,
        ImportsController,
        CapabilitiesController,
      ],
      providers: [
        { provide: LocationsService, useValue: services.locations },
        { provide: RoutesService, useValue: services.routes },
        { provide: TariffsService, useValue: services.tariffs },
        { provide: ShipmentsService, useValue: services.shipments },
        { provide: ExcelImportService, useValue: excel },
      ],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
    return app;
  }

  afterEach(async () => {
    await app?.close();
    app = undefined;
    jest.clearAllMocks();
  });

  function expectNoWrites() {
    for (const service of Object.values(services)) {
      expect(service.create).not.toHaveBeenCalled();
      expect(service.update).not.toHaveBeenCalled();
      expect(service.remove).not.toHaveBeenCalled();
    }
    expect(excel.import).not.toHaveBeenCalled();
  }

  describe.each([
    ['flag absent (default)', {}],
    ['flag explicitly false', { CATALOG_WRITES_ENABLED: 'false' }],
    [
      'production process',
      {
        NODE_ENV: 'production',
        OPTIMIZER_URL: 'https://optimizer.invalid',
        OPTIMIZER_ALLOW_INSECURE_LOOPBACK: 'false',
      },
    ],
  ])('when writes are not enabled: %s', (_label, env) => {
    it.each(RESOURCES)(
      'rejects POST/PATCH/DELETE /%s with 403 before any service call',
      async (resource) => {
        const server = httpServer(await start(env));
        const base = `/api/v1/${resource}`;
        for (const call of [
          () => request(server).post(base).send({}),
          () => request(server).patch(`${base}/${ID}`).send({}),
          () => request(server).delete(`${base}/${ID}`),
        ]) {
          const response = await call();
          expect(response.status).toBe(403);
          expect(response.body).toMatchObject({
            statusCode: 403,
            code: CATALOG_WRITES_DISABLED,
          });
        }
        expectNoWrites();
      },
    );

    it('rejects a non-dryRun Excel import with 403 and never parses it', async () => {
      const response = await request(httpServer(await start(env)))
        .post('/api/v1/imports/excel')
        .field('dryRun', 'false')
        .attach('file', Buffer.from('not-a-real-workbook'), 'plan.xlsx');
      expect(response.status).toBe(403);
      expect(response.body).toMatchObject({ code: CATALOG_WRITES_DISABLED });
      expectNoWrites();
    });

    it('rejects an Excel import that omits dryRun (defaults to a write)', async () => {
      const response = await request(httpServer(await start(env)))
        .post('/api/v1/imports/excel')
        .attach('file', Buffer.from('x'), 'plan.xlsx');
      expect(response.status).toBe(403);
      expectNoWrites();
    });

    it('keeps reads and dryRun validation available', async () => {
      const server = httpServer(await start(env));
      for (const resource of RESOURCES) {
        expect((await request(server).get(`/api/v1/${resource}`)).status).toBe(
          200,
        );
      }
      const dryRun = await request(server)
        .post('/api/v1/imports/excel')
        .field('dryRun', 'true')
        .attach('file', Buffer.from('x'), 'plan.xlsx');
      expect(dryRun.status).toBe(201);
      expect(excel.import).toHaveBeenCalledWith(expect.any(Buffer), true);
    });

    it('reports catalogWrites=false through /capabilities', async () => {
      const response = await request(httpServer(await start(env))).get(
        '/api/v1/capabilities',
      );
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        authentication: 'none',
        catalogWrites: false,
        planCreate: false,
        allocationLocks: false,
        eirBrowserMutations: false,
      });
    });
  });

  it('refuses to boot with CATALOG_WRITES_ENABLED=true outside development/test', () => {
    for (const NODE_ENV of ['production', 'staging', undefined]) {
      expect(() =>
        validateEnvironment({ NODE_ENV, CATALOG_WRITES_ENABLED: 'true' }),
      ).toThrow(
        'CATALOG_WRITES_ENABLED is allowed only in development or test.',
      );
    }
    expect(() =>
      validateEnvironment({ NODE_ENV: 'test', CATALOG_WRITES_ENABLED: 'yes' }),
    ).toThrow('Invalid CATALOG_WRITES_ENABLED');
  });

  it('rejects non-loopback clients even when writes are explicitly enabled', () => {
    const config = new ConfigService({
      NODE_ENV: 'test',
      CATALOG_WRITES_ENABLED: true,
    });
    for (const address of [
      '10.0.0.5',
      '192.168.1.20',
      '::ffff:10.0.0.5',
      undefined,
    ]) {
      try {
        assertCatalogWritable(config, address);
        throw new Error(`expected rejection for ${String(address)}`);
      } catch (error) {
        expect(error).toBeInstanceOf(ForbiddenException);
        expect((error as ForbiddenException).getResponse()).toMatchObject({
          code: CATALOG_WRITES_LOOPBACK_ONLY,
        });
      }
    }
    expect(() => assertCatalogWritable(config, '127.0.0.1')).not.toThrow();
  });

  it('a flag value set at runtime without NODE_ENV=development/test stays closed', () => {
    const config = new ConfigService({
      NODE_ENV: 'production',
      CATALOG_WRITES_ENABLED: true,
    });
    expect(() => assertCatalogWritable(config, '127.0.0.1')).toThrow(
      ForbiddenException,
    );
  });

  it('legacy catalog gate passes loopback, but the audited writer still needs a verified session (D10)', async () => {
    const server = httpServer(await start({ CATALOG_WRITES_ENABLED: 'true' }));
    const response = await request(server).delete(`/api/v1/shipments/${ID}`);
    // Root M3 authorization is tested separately; without a session the
    // business write audit refuses before any service call.
    expect(response.status).toBe(401);
    expect(services.shipments.remove).not.toHaveBeenCalled();
    // Without sessions no write can succeed, so the browser is not told it may write.
    const caps = await request(server).get('/api/v1/capabilities');
    expect(caps.body).toMatchObject({ catalogWrites: false });
  });
});
