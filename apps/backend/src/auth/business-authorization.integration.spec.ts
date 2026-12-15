import { BusinessMutation } from './business-policy';
import { ResearchPlanningWriteGuard } from '../research-planning/research-access.guard';
import {
  Controller,
  Post,
  HttpCode,
  UseGuards,
  INestApplication,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { Server } from 'node:http';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';
import { AuthRole } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { validateEnvironment } from '../config/environment';
import { setupApp } from '../setup';
import { ShipmentsModule } from '../shipments/shipments.module';
import { LocationsModule } from '../locations/locations.module';
import { RoutesModule } from '../routes/routes.module';
import { TariffsModule } from '../tariffs/tariffs.module';
import { ImportsModule } from '../imports/imports.module';
import { EirWorkflowModule } from '../eir-workflow/eir-workflow.module';
import { ResearchPlanningModule } from '../research-planning/research-planning.module';
import { ResearchPlanningService } from '../research-planning/research-planning.service';
import { BusinessAuthorizationGuard } from './business-authorization.guard';
import { testAuthConfig } from './auth.test-fixture';

/** Test-only admission probe: never represents a solver result or business write. */
@Controller('m3-authorization-probe')
@UseGuards(ResearchPlanningWriteGuard)
class AdmissionProbe {
  @Post()
  @HttpCode(204)
  @BusinessMutation('research:calculate', { flag: 'RESEARCH_PLANNING_ENABLED' })
  calculate() {}
}

jest.setTimeout(30_000);
const database = process.env.F14_AUTH_TEST_DATABASE_URL;
if (process.env.F14_AUTH_TEST_REQUIRED === '1' && !database)
  throw new Error('M3 requires disposable database');
if (database) {
  const u = new URL(database);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !decodeURIComponent(u.pathname).endsWith('_test') ||
    ['55434', '55439'].includes(u.port)
  )
    throw new Error('M3 only accepts isolated loopback *_test database');
}
const integration = database ? describe : describe.skip;
integration(
  'M3 real PostgreSQL session + business request authorization',
  () => {
    let app: INestApplication,
      db: PrismaService,
      auth: AuthService,
      config: ConfigService,
      server: Server;
    const origin = 'http://127.0.0.1:5199',
      password = randomBytes(24).toString('base64url');
    const names = new Map<AuthRole, string>(),
      users: string[] = [];
    const dto = () => ({
      scenarioId: 'M3_MISSING_SYNTHETIC_SCENARIO',
      shipmentIds: [randomUUID()],
      mode: 'cheapest',
      betaBps: 1000,
      idempotencyKey: randomUUID(),
    });
    type Login = { cookie: string; csrf: string };
    const post = (path: string, session?: Login) => {
      const req = request(server)
        .post('/api/v1/' + path)
        .set('Origin', origin);
      return session
        ? req.set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf)
        : req;
    };
    async function login(role: AuthRole): Promise<Login> {
      const res = await post('auth/login')
        .set('X-F14-Client', 'browser-v1')
        .send({ username: names.get(role), password })
        .expect(200);
      return {
        cookie: (res.headers['set-cookie'] as unknown as string[])[0].split(
          ';',
        )[0],
        csrf: (res.body as { csrfToken: string }).csrfToken,
      };
    }
    async function counts() {
      return [
        await db.diemNut.count(),
        await db.tuyen.count(),
        await db.bieuPhi.count(),
        await db.loHang.count(),
        await db.keHoach.count(),
        await db.phieuEir.count(),
        await db.eirReviewAudit.count(),
      ];
    }
    let before: number[];
    beforeAll(async () => {
      const settings = validateEnvironment({
        ...testAuthConfig(database),
        RESEARCH_SCENARIO_READ_ENABLED: 'true',
        RESEARCH_PLANNING_ENABLED: 'true',
      });
      const module = await Test.createTestingModule({
        controllers: [AdmissionProbe],
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            ignoreEnvFile: true,
            ignoreEnvVars: true,
            load: [() => settings],
          }),
          AuthModule,
          ShipmentsModule,
          LocationsModule,
          RoutesModule,
          TariffsModule,
          ImportsModule,
          EirWorkflowModule,
          ResearchPlanningModule,
        ],
        providers: [
          { provide: APP_GUARD, useExisting: BusinessAuthorizationGuard },
        ],
      }).compile();
      app = module.createNestApplication();
      setupApp(app);
      await app.init();
      server = app.getHttpServer() as Server;
      db = app.get(PrismaService);
      auth = app.get(AuthService);
      config = app.get(ConfigService);
      expect(
        (
          await db.$queryRaw<
            Array<{ name: string }>
          >`SELECT current_database() AS name`
        )[0].name,
      ).toBe(decodeURIComponent(new URL(database!).pathname.slice(1)));
      for (const role of Object.values(AuthRole)) {
        const username = 'm3-' + role.toLowerCase() + '-' + randomUUID();
        names.set(role, username);
        users.push(
          (
            await auth.bootstrapUser({
              username,
              displayName: 'Synthetic M3 ' + role,
              password,
              roles: [role],
            })
          ).id,
        );
      }
    });
    beforeEach(async () => {
      await db.authEvent.deleteMany();
      await db.authSession.deleteMany();
      await db.authLoginThrottle.deleteMany();
      config.set('AUTH_ENABLED', true);
      config.set('RESEARCH_PLANNING_ENABLED', true);
      config.set('CATALOG_WRITES_ENABLED', false);
      config.set('EIR_LOCAL_DEMO_ENABLED', false);
      before = await counts();
    });
    afterEach(async () => {
      expect(await counts()).toEqual(before);
    });
    afterAll(async () => {
      if (db) {
        await db.authEvent.deleteMany();
        await db.authSession.deleteMany();
        await db.authLoginThrottle.deleteMany();
        await db.authUser.deleteMany({ where: { id: { in: users } } });
      }
      await app?.close();
    });
    it('denies anonymous planning POST before the business service is called', async () => {
      const spy = jest.spyOn(app.get(ResearchPlanningService), 'create');
      await post('research-planning/plans').send(dto()).expect(401);
      expect(spy).not.toHaveBeenCalled();
      spy.mockRestore();
    });
    it.each([
      AuthRole.ADMIN,
      AuthRole.VIEWER,
      AuthRole.OCR_UPLOADER,
      AuthRole.EIR_REVIEWER,
    ])('denies role %s without implicit ADMIN grant', async (role) => {
      await post('research-planning/plans', await login(role))
        .send(dto())
        .expect(403);
    });
    it('accepts an authenticated PLANNER HTTP admission only when existing research gates allow it', async () => {
      const session = await login(AuthRole.PLANNER);
      await post('m3-authorization-probe', session).send({}).expect(204);
      await post('m3-authorization-probe', await login(AuthRole.ADMIN))
        .send({})
        .expect(403);
      config.set('RESEARCH_PLANNING_ENABLED', false);
      await post('m3-authorization-probe', session).send({}).expect(403);
    });
    it('admits PLANNER to real service, retaining scenario existence/resource validation', async () => {
      const spy = jest.spyOn(app.get(ResearchPlanningService), 'create');
      const res = await post(
        'research-planning/plans',
        await login(AuthRole.PLANNER),
      )
        .send(dto())
        .expect(404);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(res.body)).toContain(
        'Import the research scenario first',
      );
      spy.mockRestore();
    });
    it('does not grant a write when the business flag is disabled', async () => {
      const session = await login(AuthRole.PLANNER);
      config.set('RESEARCH_PLANNING_ENABLED', false);
      const res = await post('research-planning/plans', session)
        .send(dto())
        .expect(403);
      expect((res.body as { code: string }).code).toBe(
        'RESEARCH_WRITE_DISABLED',
      );
    });
    it('denies revoked session before entering the write service', async () => {
      const session = await login(AuthRole.PLANNER);
      await db.authSession.updateMany({ data: { revokedAt: new Date() } });
      await post('research-planning/plans', session).send(dto()).expect(401);
    });
    it.each([undefined, 'null', 'https://evil.example'])(
      'denies Origin %s even with a valid session',
      async (originValue) => {
        const session = await login(AuthRole.PLANNER);
        let req = request(server)
          .post('/api/v1/research-planning/plans')
          .set('Cookie', session.cookie)
          .set('X-CSRF-Token', session.csrf);
        if (originValue) req = req.set('Origin', originValue);
        await req.send(dto()).expect(403);
      },
    );
    it('denies missing and forged CSRF', async () => {
      const session = await login(AuthRole.PLANNER);
      await request(server)
        .post('/api/v1/research-planning/plans')
        .set('Origin', origin)
        .set('Cookie', session.cookie)
        .send(dto())
        .expect(403);
      await post('research-planning/plans', {
        ...session,
        csrf: randomBytes(32).toString('base64url'),
      })
        .send(dto())
        .expect(403);
    });
    it('does not trust browser role claims', async () => {
      const session = await login(AuthRole.VIEWER);
      await post('research-planning/plans', session)
        .set('X-Role', 'PLANNER')
        .send({ ...dto(), roles: ['PLANNER'] })
        .expect(403);
    });
    it('denies catalog/shipments and real Excel import to ADMIN even with a forced test flag', async () => {
      const session = await login(AuthRole.ADMIN);
      config.set('CATALOG_WRITES_ENABLED', true);
      for (const path of ['locations', 'routes', 'tariffs', 'shipments']) {
        await post(path, session).send({}).expect(403);
        await request(server)
          .patch('/api/v1/' + path + '/' + randomUUID())
          .set('Origin', origin)
          .set('Cookie', session.cookie)
          .set('X-CSRF-Token', session.csrf)
          .send({})
          .expect(403);
        await request(server)
          .delete('/api/v1/' + path + '/' + randomUUID())
          .set('Origin', origin)
          .set('Cookie', session.cookie)
          .set('X-CSRF-Token', session.csrf)
          .expect(403);
      }
      await post('imports/excel', session)
        .field('dryRun', 'false')
        .attach('file', Buffer.from('not a workbook'), 'test.xlsx')
        .expect(403);
    });
    it('preserves anonymous dryRun validation; real imports cannot fall through', async () => {
      config.set('CATALOG_WRITES_ENABLED', true);
      await post('imports/excel')
        .field('dryRun', 'true')
        .attach('file', Buffer.from('invalid XLSX'), 'test.xlsx')
        .expect(400);
      await post('imports/excel')
        .attach('file', Buffer.from('invalid XLSX'), 'test.xlsx')
        .expect(401);
    });
    it('preserves public F2 and F5 scenario reads without a session', async () => {
      await request(server).get('/api/v1/shipments').expect(200);
      await request(server)
        .get('/api/v1/research-planning/scenarios')
        .expect(200);
    });
    it('does not activate EIR local-store persistence or invent verified actors in M3', async () => {
      const session = await login(AuthRole.EIR_REVIEWER);
      config.set('EIR_LOCAL_DEMO_ENABLED', true);
      const res = await post(
        'eirs/local-demo/documents/' + randomUUID() + '/confirm',
        session,
      )
        .send({})
        .expect(403);
      expect((res.body as { code: string }).code).toBe('AUTH_EIR_M5_REQUIRED');
    });
    it('rechecks revocation and live permissions at business admission', async () => {
      const session = await login(AuthRole.PLANNER);
      const context = await auth.authenticate(session.cookie.split('=')[1]);
      await db.authUser.update({
        where: { id: context.userId },
        data: { roles: [AuthRole.VIEWER] },
      });
      await expect(
        auth.authorizeBusiness(context, 'research:plan:create'),
      ).rejects.toMatchObject({ status: 403 });
      await db.authUser.update({
        where: { id: context.userId },
        data: { roles: [AuthRole.PLANNER] },
      });
      await db.authSession.updateMany({
        where: { id: context.sessionId },
        data: { revokedAt: new Date() },
      });
      await expect(
        auth.authorizeBusiness(context, 'research:plan:create'),
      ).rejects.toMatchObject({ status: 401 });
    });
    it('renews idle at authorized admission without extending absolute expiry', async () => {
      const session = await login(AuthRole.PLANNER);
      const context = await auth.authenticate(session.cookie.split('=')[1]);
      const original = await db.authSession.findUniqueOrThrow({
        where: { id: context.sessionId },
      });
      const old = new Date(Date.now() - 5 * 60_000);
      await db.authSession.update({
        where: { id: context.sessionId },
        data: {
          createdAt: new Date(Date.now() - 10 * 60_000),
          lastSeenAt: old,
        },
      });
      await post('research-planning/plans', session).send(dto()).expect(404);
      const fresh = await db.authSession.findUniqueOrThrow({
        where: { id: context.sessionId },
      });
      expect(fresh.lastSeenAt.getTime()).toBeGreaterThan(old.getTime());
      expect(fresh.absoluteExpiresAt).toEqual(original.absoluteExpiresAt);
    });
    it('cannot use dev flags without real session authentication', async () => {
      config.set('AUTH_ENABLED', false);
      await post('research-planning/plans').send(dto()).expect(401);
    });
  },
);
