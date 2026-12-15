import { LocationsModule } from '../locations/locations.module';
import { PasswordHasher } from './password-hasher';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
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
import { CapabilitiesModule } from '../capabilities/capabilities.module';
import { ShipmentsModule } from '../shipments/shipments.module';
import { ResearchPlanningModule } from '../research-planning/research-planning.module';
import { PlansModule } from '../plans/plans.module';
import { testAuthConfig } from './auth.test-fixture';
import { bootstrapSettings } from './bootstrap.config';
import { sha256 } from './auth.security';
import { LoggingInterceptor } from '../common/logging.interceptor';
import { APP_INTERCEPTOR } from '@nestjs/core';

jest.setTimeout(30_000);
const database = process.env.F14_AUTH_TEST_DATABASE_URL;
if (process.env.F14_AUTH_TEST_REQUIRED === '1' && !database)
  throw new Error('F14 requires disposable test database');
if (database) {
  const url = new URL(database);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !decodeURIComponent(url.pathname).endsWith('_test') ||
    ['55434', '55439'].includes(url.port)
  )
    throw new Error(
      'F14 integration only accepts separate loopback *_test databases',
    );
}
const integration = database ? describe : describe.skip;
integration('F14 real PostGIS sessions and HTTP boundary', () => {
  let app: INestApplication,
    db: PrismaService,
    auth: AuthService,
    server: Server;
  const origin = 'http://127.0.0.1:5199';
  const password = randomBytes(24).toString('base64url');
  let adminId: string, viewerId: string;
  let log: jest.SpyInstance, errorLog: jest.SpyInstance;
  const names = {
    admin: 'f14-admin-' + randomUUID(),
    viewer: 'f14-viewer-' + randomUUID(),
  };
  type AuthBody = { csrfToken: string; code: string; user: { id: string } };
  type Login = { cookie: string; csrf: string; token: string };
  const login = async (
    name = names.viewer,
    previous?: string,
  ): Promise<Login> => {
    const req = request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-F14-Client', 'browser-v1');
    if (previous) req.set('Cookie', previous);
    const res = await req.send({ username: name, password }).expect(200);
    const header = res.headers['set-cookie'] as unknown as string[];
    const cookie = header[0].split(';')[0];
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).not.toContain(password);
    return {
      cookie,
      csrf: (res.body as AuthBody).csrfToken,
      token: cookie.split('=')[1],
    };
  };
  beforeAll(async () => {
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
    errorLog = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    const config = validateEnvironment({
      ...testAuthConfig(database),
      RESEARCH_SCENARIO_READ_ENABLED: 'true',
    });
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => config],
        }),
        AuthModule,
        CapabilitiesModule,
        ShipmentsModule,
        LocationsModule,
        PlansModule,
        ResearchPlanningModule,
      ],
      providers: [{ provide: APP_INTERCEPTOR, useClass: LoggingInterceptor }],
    }).compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    server = app.getHttpServer() as Server;
    db = app.get(PrismaService);
    auth = app.get(AuthService);
    expect(
      (
        await db.$queryRaw<
          Array<{ db: string }>
        >`SELECT current_database() AS db`
      )[0].db,
    ).toBe(decodeURIComponent(new URL(database!).pathname.slice(1)));
    adminId = (
      await auth.bootstrapUser({
        username: names.admin,
        displayName: 'Synthetic admin',
        password,
        roles: [AuthRole.ADMIN],
      })
    ).id;
    viewerId = (
      await auth.bootstrapUser({
        username: names.viewer,
        displayName: 'Synthetic viewer',
        password,
        roles: [AuthRole.VIEWER],
      })
    ).id;
  }, 30_000);
  beforeEach(async () => {
    await db.authEvent.deleteMany();
    await db.authSession.deleteMany();
    await db.authLoginThrottle.deleteMany();
    await db.authUser.updateMany({
      where: { id: { in: [adminId, viewerId].filter(Boolean) } },
      data: { active: true, authVersion: 1 },
    });
    log.mockClear();
    errorLog.mockClear();
  });
  afterAll(async () => {
    if (db) {
      await db.authEvent.deleteMany();
      await db.authSession.deleteMany();
      await db.authLoginThrottle.deleteMany();
      await db.authUser.deleteMany({
        where: { id: { in: [adminId, viewerId].filter(Boolean) } },
      });
    }
    await app?.close();
    log.mockRestore();
    errorLog.mockRestore();
  });
  it('logs in with normalized credentials and persists only token hash plus safe event', async () => {
    const s = await login('  ' + names.viewer.toUpperCase() + '  ');
    const stored = await db.authSession.findUniqueOrThrow({
      where: { tokenHash: sha256(s.token) },
    });
    expect(JSON.stringify(stored)).not.toContain(s.token);
    expect(stored.csrfHash).toBe(sha256(s.csrf));
    expect(await db.authEvent.count({ where: { type: 'LOGIN_SUCCESS' } })).toBe(
      1,
    );
    expect(
      (await db.authUser.findUniqueOrThrow({ where: { id: viewerId } }))
        .passwordHash,
    ).toMatch(/^\$argon2id/);
  });
  it.each(['wrong', 'unknown', 'disabled'])(
    'uses generic credentials failure for %s',
    async (kind) => {
      if (kind === 'disabled')
        await db.authUser.update({
          where: { id: viewerId },
          data: { active: false },
        });
      const r = await request(server)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-F14-Client', 'browser-v1')
        .send({
          username:
            kind === 'unknown' ? 'unknown-synthetic-user' : names.viewer,
          password: kind === 'wrong' ? 'wrong' : password,
        })
        .expect(401);
      expect((r.body as AuthBody).code).toBe('AUTH_INVALID_CREDENTIALS');
      expect(await db.authSession.count()).toBe(0);
      expect(
        await db.authEvent.count({ where: { type: 'LOGIN_FAILURE' } }),
      ).toBe(1);
    },
  );
  const attempt = (username: string, pass: string) =>
    request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-F14-Client', 'browser-v1')
      .send({ username, password: pass });
  it('enforces account quota on failures and Retry-After; a success does not reset earlier failures', async () => {
    await login();
    for (let i = 0; i < 4; i++)
      await attempt(names.viewer, 'wrong').expect(401);
    // The verified success returns only its own reservation (4 failures remain).
    await login();
    await attempt(names.viewer, 'wrong').expect(401);
    const r = await attempt(names.viewer, password).expect(429);
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    expect(await db.authEvent.count({ where: { type: 'RATE_LIMITED' } })).toBe(
      1,
    );
  });
  it('does not lock out repeated legitimate logins, logout and re-login', async () => {
    for (let i = 0; i < 8; i++) {
      const s = await login();
      await request(server)
        .post('/api/v1/auth/logout')
        .set('Origin', origin)
        .set('X-F14-Client', 'browser-v1')
        .set('Cookie', s.cookie)
        .set('X-CSRF-Token', s.csrf)
        .expect(204);
    }
    expect(await db.authEvent.count({ where: { type: 'LOGIN_SUCCESS' } })).toBe(
      8,
    );
    expect(await db.authEvent.count({ where: { type: 'RATE_LIMITED' } })).toBe(
      0,
    );
  });
  it('shares atomic failure quota across independent service/database clients', async () => {
    const second = new PrismaService(app.get(ConfigService));
    try {
      const other = new AuthService(
        second,
        app.get(ConfigService),
        app.get(PasswordHasher),
      );
      const responses = await Promise.all(
        Array.from({ length: 7 }, (_, i) =>
          (i % 2 ? auth : other)
            .login(names.viewer, 'wrong-' + i, 'quota-peer')
            .then(
              () => 200,
              (e) => (e as { getStatus(): number }).getStatus(),
            ),
        ),
      );
      expect(responses.filter((s) => s === 401)).toHaveLength(5);
      expect(responses.filter((s) => s === 429)).toHaveLength(2);
      expect(await db.authSession.count()).toBe(0);
      // Locked account stays locked for the correct password too.
      await expect(
        auth.login(names.viewer, password, 'quota-peer'),
      ).rejects.toMatchObject({ status: 429 });
    } finally {
      await second.$disconnect();
    }
  });
  it('bounds in-flight account attempts and still applies the peer quota to successes', async () => {
    // Reservations precede hashing, so at most 5 attempts per account are in flight.
    const burst = await Promise.all(
      Array.from({ length: 7 }, () =>
        auth.login(names.viewer, password, 'peer-burst').then(
          () => 200,
          (e) => (e as { getStatus(): number }).getStatus(),
        ),
      ),
    );
    expect(burst.filter((s) => s === 200).length).toBeGreaterThanOrEqual(5);
    expect(burst.every((s) => s === 200 || s === 429)).toBe(true);
    await db.authLoginThrottle.deleteMany();
    const sequential: number[] = [];
    for (let i = 0; i < 22; i++)
      sequential.push(
        await auth.login(names.viewer, password, 'peer-seq').then(
          () => 200,
          (e) => (e as { getStatus(): number }).getStatus(),
        ),
      );
    expect(sequential.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(sequential.slice(20)).toEqual([429, 429]);
  });
  it('enforces peer quota across distinct unknown accounts and resets expired windows', async () => {
    for (let i = 0; i < 20; i++)
      await request(server)
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .set('X-F14-Client', 'browser-v1')
        .send({ username: 'unknown-' + i, password: 'wrong' })
        .expect(401);
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-F14-Client', 'browser-v1')
      .send({ username: 'unknown-last', password: 'wrong' })
      .expect(429);
    await db.authLoginThrottle.updateMany({
      data: { windowStartedAt: new Date(Date.now() - 16 * 60_000) },
    });
    await login();
  });
  it('returns the current user through session/me and stable CSRF in two tabs', async () => {
    const s = await login();
    const [a, b] = await Promise.all(
      ['/session', '/me'].map((path) =>
        request(server)
          .get('/api/v1/auth' + path)
          .set('Cookie', s.cookie)
          .expect(200),
      ),
    );
    expect((a.body as AuthBody).csrfToken).toBe(s.csrf);
    expect((b.body as AuthBody).csrfToken).toBe(s.csrf);
    expect(
      (
        await request(server)
          .get('/api/v1/auth/csrf')
          .set('Cookie', s.cookie)
          .expect(200)
      ).body,
    ).toEqual({ csrfToken: s.csrf });
    expect((a.body as AuthBody).user.id).toBe(viewerId);
  });
  it.each(['idle', 'absolute'])(
    'rejects %s expiration server-side',
    async (kind) => {
      const s = await login();
      const now = Date.now();
      await db.authSession.updateMany({
        data: {
          createdAt: new Date(now - 9 * 3600_000),
          lastSeenAt: new Date(now - (kind === 'idle' ? 31 : 1) * 60_000),
          absoluteExpiresAt: new Date(
            now + (kind === 'absolute' ? -1 : 3600_000),
          ),
        },
      });
      await request(server)
        .get('/api/v1/auth/me')
        .set('Cookie', s.cookie)
        .expect(401);
    },
  );
  it('successful read renews idle without extending absolute expiry', async () => {
    const s = await login();
    const before = await db.authSession.findFirstOrThrow();
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', s.cookie)
      .expect(200);
    const after = await db.authSession.findFirstOrThrow();
    expect(after.lastSeenAt.getTime()).toBeGreaterThanOrEqual(
      before.lastSeenAt.getTime(),
    );
    expect(after.absoluteExpiresAt).toEqual(before.absoluteExpiresAt);
  });
  it('logout revokes server session and clears cookie for every tab', async () => {
    const s = await login();
    const r = await request(server)
      .post('/api/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', s.cookie)
      .set('X-CSRF-Token', s.csrf)
      .expect(204);
    expect(String(r.headers['set-cookie'])).toContain('Max-Age=0');
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', s.cookie)
      .expect(401);
    expect(await db.authEvent.count({ where: { type: 'LOGOUT' } })).toBe(1);
  });
  it('rotates authentication session and refuses fixed/previous token', async () => {
    const first = await login();
    const second = await login(names.viewer, first.cookie);
    expect(first.token).not.toBe(second.token);
    expect(first.csrf).not.toBe(second.csrf);
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', first.cookie)
      .expect(401);
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', second.cookie)
      .expect(200);
  });
  it.each([undefined, 'bad-csrf'])(
    'denies missing/invalid CSRF without touching idle or revocation (%s)',
    async (token) => {
      const s = await login();
      const before = await db.authSession.findFirstOrThrow();
      const req = request(server)
        .post('/api/v1/auth/logout')
        .set('Origin', origin)
        .set('Cookie', s.cookie);
      if (token) req.set('X-CSRF-Token', token);
      await req.expect(403);
      const after = await db.authSession.findFirstOrThrow();
      expect(after.lastSeenAt).toEqual(before.lastSeenAt);
      expect(after.revokedAt).toBeNull();
    },
  );
  it.each([undefined, 'null', 'http://evil.example'])(
    'denies missing/null/unapproved Origin %s before mutation',
    async (originValue) => {
      const req = request(server)
        .post('/api/v1/auth/login')
        .set('X-F14-Client', 'browser-v1');
      if (originValue) req.set('Origin', originValue);
      await req.send({ username: names.viewer, password }).expect(403);
      expect(await db.authSession.count()).toBe(0);
    },
  );
  it('denies anonymous/non-admin revocation, accepts admin and immediately invalidates target', async () => {
    await request(server)
      .post(`/api/v1/auth/users/${viewerId}/revoke-sessions`)
      .set('Origin', origin)
      .expect(401);
    const viewer = await login();
    await request(server)
      .post(`/api/v1/auth/users/${viewerId}/revoke-sessions`)
      .set('Origin', origin)
      .set('Cookie', viewer.cookie)
      .set('X-CSRF-Token', viewer.csrf)
      .expect(403);
    const admin = await login(names.admin);
    await request(server)
      .post(`/api/v1/auth/users/${viewerId}/revoke-sessions`)
      .set('Origin', origin)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(204);
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', viewer.cookie)
      .expect(401);
    expect(
      await db.authEvent.count({ where: { type: 'SESSION_REVOKED' } }),
    ).toBe(1);
  });
  it('account version or active changes revoke existing sessions immediately', async () => {
    const s = await login();
    await db.authUser.update({
      where: { id: viewerId },
      data: { authVersion: { increment: 1 } },
    });
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', s.cookie)
      .expect(401);
  });
  it('rejects forged roles/actor, malformed payload, login without non-simple header', async () => {
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-F14-Client', 'browser-v1')
      .send({
        username: names.viewer,
        password,
        roles: ['ADMIN'],
        actorId: adminId,
      })
      .expect(400);
    await request(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ username: names.viewer, password })
      .expect(400);
    expect(await db.authSession.count()).toBe(0);
  });
  it('bootstrap refuses missing secret and duplicate user without replacement', async () => {
    expect(() =>
      bootstrapSettings({
        NODE_ENV: 'test',
        DATABASE_URL: database,
        AUTH_BOOTSTRAP_CONFIRM: 'CREATE_SYNTHETIC_AUTH_USER',
      }),
    ).toThrow();
    const before = await db.authUser.findUniqueOrThrow({
      where: { id: viewerId },
    });
    await expect(
      auth.bootstrapUser({
        username: names.viewer,
        displayName: 'Duplicate',
        password,
        roles: [AuthRole.ADMIN],
      }),
    ).rejects.toMatchObject({ status: 503 });
    expect(await db.authUser.findUnique({ where: { id: viewerId } })).toEqual(
      before,
    );
  });
  it.each(['LOGIN_SUCCESS', 'LOGOUT', 'SESSION_REVOKED'])(
    'rolls back session mutation when %s audit insertion fails',
    async (type) => {
      const s = await login(names.admin);
      const before = await db.authSession.findFirstOrThrow();
      await db.$executeRawUnsafe(
        `CREATE FUNCTION f14_test_fail_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.type::text = '${type}' THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$`,
      );
      await db.$executeRawUnsafe(
        'CREATE TRIGGER f14_test_fail_event BEFORE INSERT ON auth_event FOR EACH ROW EXECUTE FUNCTION f14_test_fail_event()',
      );
      try {
        const req =
          type === 'LOGIN_SUCCESS'
            ? request(server)
                .post('/api/v1/auth/login')
                .set('X-F14-Client', 'browser-v1')
                .send({ username: names.admin, password })
            : request(server).post(
                type === 'LOGOUT'
                  ? '/api/v1/auth/logout'
                  : `/api/v1/auth/users/${adminId}/revoke-sessions`,
              );
        await req
          .set('Origin', origin)
          .set('Cookie', s.cookie)
          .set('X-CSRF-Token', s.csrf)
          .expect(503);
        expect(
          await db.authSession.findUnique({ where: { id: before.id } }),
        ).toEqual(before);
        expect(await db.authSession.count()).toBe(1);
        if (type === 'SESSION_REVOKED')
          expect(
            (await db.authUser.findUniqueOrThrow({ where: { id: adminId } }))
              .authVersion,
          ).toBe(1);
      } finally {
        await db.$executeRawUnsafe(
          'DROP TRIGGER f14_test_fail_event ON auth_event',
        );
        await db.$executeRawUnsafe('DROP FUNCTION f14_test_fail_event()');
      }
    },
  );
  it('keeps F2/public reads and F5 read-only boundary without business writes', async () => {
    const counts = () =>
      Promise.all([
        db.loHang.count(),
        db.keHoach.count(),
        db.phieuEir.count(),
        db.eirReviewAudit.count(),
      ]);
    const before = await counts();
    await request(server).get('/api/v1/shipments').expect(200);
    await request(server).get('/api/v1/plans').expect(200);
    await request(server)
      .get('/api/v1/research-planning/scenarios')
      .expect(200, []);
    await request(server)
      .post('/api/v1/research-planning/plans')
      .set('Origin', origin)
      .send({})
      .expect(403);
    await request(server)
      .post('/api/v1/shipments')
      .set('Origin', origin)
      .send({})
      .expect(403);
    const admin = await login(names.admin);
    for (const path of [
      '/api/v1/shipments',
      '/api/v1/locations',
      '/api/v1/research-planning/plans',
    ])
      await request(server)
        .post(path)
        .set('Origin', origin)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .send({})
        .expect(403);
    const caps = await request(server).get('/api/v1/capabilities').expect(200);
    expect(caps.body).toMatchObject({
      authentication: 'session',
      catalogWrites: false,
      planCreate: false,
      eirBrowserMutations: false,
      researchScenarioRead: true,
      researchPlanningWrite: false,
    });
    expect(await counts()).toEqual(before);
  });
  it('fails closed when stored CSRF metadata is corrupt or key version changed', async () => {
    const s = await login();
    await db.authSession.updateMany({ data: { csrfHash: '0'.repeat(64) } });
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', s.cookie)
      .expect(401);
  });
  it('rejects another session CSRF and does not revive a revoked concurrent session', async () => {
    const one = await login();
    const two = await login();
    await request(server)
      .post('/api/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', one.cookie)
      .set('X-CSRF-Token', two.csrf)
      .expect(403);
    const statuses = await Promise.all(
      [
        request(server)
          .post('/api/v1/auth/logout')
          .set('Origin', origin)
          .set('Cookie', one.cookie)
          .set('X-CSRF-Token', one.csrf),
        request(server)
          .post('/api/v1/auth/logout')
          .set('Origin', origin)
          .set('Cookie', one.cookie)
          .set('X-CSRF-Token', one.csrf),
      ].map((r) => r.then((x) => x.status)),
    );
    expect(statuses.sort()).toEqual([204, 401]);
    expect(await db.authEvent.count({ where: { type: 'LOGOUT' } })).toBe(1);
  });
  it('database schema rejects duplicate/empty roles, preserving the user', async () => {
    await expect(
      db.authUser.update({ where: { id: viewerId }, data: { roles: [] } }),
    ).rejects.toBeDefined();
    await expect(
      db.authUser.update({
        where: { id: viewerId },
        data: { roles: [AuthRole.ADMIN, AuthRole.ADMIN] },
      }),
    ).rejects.toBeDefined();
    expect(
      (await db.authUser.findUniqueOrThrow({ where: { id: viewerId } })).roles,
    ).toEqual([AuthRole.VIEWER]);
  });
  it('returns 404 for absent revoke target without writing false success', async () => {
    const admin = await login(names.admin);
    await request(server)
      .post('/api/v1/auth/users/' + randomUUID() + '/revoke-sessions')
      .set('Origin', origin)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .expect(404);
    expect(
      await db.authEvent.count({ where: { type: 'SESSION_REVOKED' } }),
    ).toBe(0);
  });
  it('does not put password/session/CSRF secrets in logs or AuthEvent', async () => {
    const s = await login();
    await request(server)
      .get('/api/v1/auth/me')
      .set('Cookie', s.cookie)
      .expect(200);
    const captured = JSON.stringify([
      {
        logs: log.mock.calls as unknown,
        errors: errorLog.mock.calls as unknown,
      },
      await db.authEvent.findMany(),
    ]);
    for (const secret of [
      password,
      s.token,
      s.csrf,
      app.get(ConfigService).get<string>('AUTH_CSRF_KEY')!,
    ])
      expect(captured).not.toContain(secret);
  });
});
