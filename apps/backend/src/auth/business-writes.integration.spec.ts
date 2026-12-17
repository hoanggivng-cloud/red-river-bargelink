import { INestApplication } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';
import { BusinessAuthorizationGuard } from './business-authorization.guard';
import { PERMISSION_VERSION } from './auth.permissions';
import { testAuthConfig } from './auth.test-fixture';
import { AuthRole } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { validateEnvironment } from '../config/environment';
import { setupApp } from '../setup';
import { ShipmentsModule } from '../shipments/shipments.module';
import { LocationsModule } from '../locations/locations.module';
import { RoutesModule } from '../routes/routes.module';
import { TariffsModule } from '../tariffs/tariffs.module';
import { ImportsModule } from '../imports/imports.module';

/**
 * D10: authenticated F1/F2 writes on a disposable synthetic PostgreSQL database.
 * Every row created here is labelled synthetic and removed afterwards.
 */
jest.setTimeout(60_000);
const database = process.env.F14_AUTH_TEST_DATABASE_URL;
if (process.env.F14_AUTH_TEST_REQUIRED === '1' && !database)
  throw new Error('D10 write tests require a disposable database');
if (database) {
  const u = new URL(database);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !decodeURIComponent(u.pathname).endsWith('_test') ||
    ['55434', '55439', '55447'].includes(u.port)
  )
    throw new Error('D10 only accepts an isolated loopback *_test database');
}
const integration = database ? describe : describe.skip;

integration('D10 authenticated catalog/shipment writes (PostgreSQL)', () => {
  let app: INestApplication,
    db: PrismaService,
    auth: AuthService,
    config: ConfigService,
    server: Server;
  const origin = 'http://127.0.0.1:5199';
  const password = randomBytes(24).toString('base64url');
  const run = randomUUID().slice(0, 8);
  const names = new Map<AuthRole, string>();
  const ids = new Map<AuthRole, string>();
  const createdShipments: string[] = [];
  const createdLocations: string[] = [];
  const scenarios: string[] = [];
  type Login = { cookie: string; csrf: string };

  const send = (
    method: 'post' | 'patch' | 'delete',
    path: string,
    session?: Login,
  ) => {
    const req = request(server)
      [method]('/api/v1/' + path)
      .set('Origin', origin);
    return session
      ? req.set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf)
      : req;
  };
  async function login(role: AuthRole): Promise<Login> {
    const res = await send('post', 'auth/login')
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
  const location = (suffix: string) => ({
    code: `D10-${run}-${suffix}`,
    name: `D10 synthetic test location ${suffix}`,
    nodeType: 'icd',
    longitude: 106.1,
    latitude: 21.1,
    dataLabel: 'synthetic',
    sourceName: 'd10-integration-test',
  });
  const shipment = (originNodeId: string, destinationNodeId: string) => ({
    referenceCode: `D10-${run}-${randomUUID().slice(0, 8)}`,
    originNodeId,
    destinationNodeId,
    containers20ft: 1,
    containers40ft: 1,
    readyAt: '2026-12-20T01:00:00.000Z',
    cutoffAt: '2026-12-21T01:00:00.000Z',
    dataLabel: 'synthetic',
    sourceName: 'd10-integration-test',
  });
  const audits = (resourceId?: string) =>
    db.businessWriteAudit.findMany({
      where: {
        actorUserId: { in: [...ids.values()] },
        ...(resourceId ? { resourceId } : {}),
      },
      orderBy: { occurredAt: 'asc' },
    });

  let origin1: string, destination1: string;

  beforeAll(async () => {
    const settings = validateEnvironment({
      ...testAuthConfig(database),
      CATALOG_WRITES_ENABLED: 'true',
    });
    const module = await Test.createTestingModule({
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
    for (const role of [AuthRole.ADMIN, AuthRole.PLANNER, AuthRole.VIEWER]) {
      const username = `d10-${role.toLowerCase()}-${randomUUID()}`;
      names.set(role, username);
      ids.set(
        role,
        (
          await auth.bootstrapUser({
            username,
            displayName: 'Synthetic D10 ' + role,
            password,
            roles: [role],
          })
        ).id,
      );
    }
  });
  beforeEach(async () => {
    await db.authSession.deleteMany({
      where: { userId: { in: [...ids.values()] } },
    });
    await db.authLoginThrottle.deleteMany();
    config.set('CATALOG_WRITES_ENABLED', true);
  });
  afterAll(async () => {
    if (db) {
      await db.loHang.deleteMany({ where: { id: { in: createdShipments } } });
      await db.loHang.deleteMany({
        where: { referenceCode: { startsWith: `D10-${run}-` } },
      });
      await db.researchScenario.deleteMany({
        where: { id: { in: scenarios } },
      });
      await db.diemNut.deleteMany({ where: { id: { in: createdLocations } } });
      const actors = [...ids.values()];
      await db.businessWriteAudit.deleteMany({
        where: { actorUserId: { in: actors } },
      });
      await db.authEvent.deleteMany({
        where: {
          OR: [
            { actorUserId: { in: actors } },
            { targetUserId: { in: actors } },
          ],
        },
      });
      await db.authSession.deleteMany({ where: { userId: { in: actors } } });
      await db.authLoginThrottle.deleteMany();
      await db.authUser.deleteMany({ where: { id: { in: actors } } });
    }
    await app?.close();
  });

  it('ADMIN creates synthetic locations with an atomic audit row', async () => {
    const editor = await login(AuthRole.ADMIN);
    for (const suffix of ['O', 'D']) {
      const res = await send('post', 'locations', editor)
        .send(location(suffix))
        .expect(201);
      const id = (res.body as { id: string }).id;
      createdLocations.push(id);
      const [row] = await audits(id);
      expect(row).toMatchObject({
        actorUserId: ids.get(AuthRole.ADMIN),
        action: 'location.create',
        resourceType: 'location',
        permission: 'catalog:write',
        permissionVersion: PERMISSION_VERSION,
      });
    }
    [origin1, destination1] = createdLocations;
  });

  it.each([AuthRole.VIEWER, AuthRole.PLANNER])(
    'denies location writes to %s without writing anything',
    async (role) => {
      const before = await db.diemNut.count();
      const auditBefore = (await audits()).length;
      await send('post', 'locations', await login(role))
        .send(location('X' + role))
        .expect(403);
      expect(await db.diemNut.count()).toBe(before);
      expect((await audits()).length).toBe(auditBefore);
    },
  );

  it.each([AuthRole.ADMIN, AuthRole.VIEWER])(
    'denies shipment writes to %s',
    async (role) => {
      const before = await db.loHang.count();
      await send('post', 'shipments', await login(role))
        .send(shipment(origin1, destination1))
        .expect(403);
      expect(await db.loHang.count()).toBe(before);
    },
  );

  it('PLANNER creates, updates and deletes a synthetic shipment, each audited', async () => {
    const editor = await login(AuthRole.PLANNER);
    const created = await send('post', 'shipments', editor)
      .send(shipment(origin1, destination1))
      .expect(201);
    const id = (created.body as { id: string }).id;
    createdShipments.push(id);
    await send('patch', 'shipments/' + id, editor)
      .send({ containers20ft: 2 })
      .expect(200);
    await send('delete', 'shipments/' + id, editor).expect(204);
    expect(await db.loHang.findUnique({ where: { id } })).toBeNull();
    const rows = await audits(id);
    expect(rows.map((row) => row.action)).toEqual([
      'shipment.create',
      'shipment.update',
      'shipment.delete',
    ]);
    expect(rows[1].context).toEqual({ fields: ['containers20ft'] });
    expect(
      rows.every((row) => row.actorUserId === ids.get(AuthRole.PLANNER)),
    ).toBe(true);
  });

  it('leaves neither data nor audit when the business write fails', async () => {
    const editor = await login(AuthRole.PLANNER);
    const before = (await audits()).length;
    const shipments = await db.loHang.count();
    const res = await send('post', 'shipments', editor).send(
      shipment(randomUUID(), destination1),
    );
    expect([400, 404]).toContain(res.status);
    expect(await db.loHang.count()).toBe(shipments);
    expect((await audits()).length).toBe(before);
  });

  it('requires CSRF, exact Origin and the feature gate even for an editor', async () => {
    const editor = await login(AuthRole.PLANNER);
    await request(server)
      .post('/api/v1/shipments')
      .set('Origin', origin)
      .set('Cookie', editor.cookie)
      .send(shipment(origin1, destination1))
      .expect(403);
    await request(server)
      .post('/api/v1/shipments')
      .set('Origin', 'https://evil.example')
      .set('Cookie', editor.cookie)
      .set('X-CSRF-Token', editor.csrf)
      .send(shipment(origin1, destination1))
      .expect(403);
    await send('post', 'shipments')
      .send(shipment(origin1, destination1))
      .expect(401);
    config.set('CATALOG_WRITES_ENABLED', false);
    await send('post', 'shipments', editor)
      .send(shipment(origin1, destination1))
      .expect(403);
  });

  it('re-checks the live role inside the write transaction', async () => {
    const editor = await login(AuthRole.PLANNER);
    const userId = ids.get(AuthRole.PLANNER)!;
    await db.authUser.update({
      where: { id: userId },
      data: { roles: [AuthRole.VIEWER] },
    });
    try {
      const before = await db.loHang.count();
      await send('post', 'shipments', editor)
        .send(shipment(origin1, destination1))
        .expect(403);
      expect(await db.loHang.count()).toBe(before);
    } finally {
      await db.authUser.update({
        where: { id: userId },
        data: { roles: [AuthRole.PLANNER] },
      });
    }
  });

  it('keeps research-bound shipments and their locations immutable', async () => {
    const editor = await login(AuthRole.PLANNER);
    const created = await send('post', 'shipments', editor)
      .send(shipment(origin1, destination1))
      .expect(201);
    const id = (created.body as { id: string }).id;
    createdShipments.push(id);
    const scenarioId = `D10_TEST_${run}`;
    scenarios.push(scenarioId);
    await db.researchScenario.create({
      data: {
        id: scenarioId,
        packageId: 'd10-integration-test',
        manifestSha256: '0'.repeat(64),
        sourceSnapshot: { synthetic: true },
        uuidBindings: { shipments: { D10_SRC: id }, trips: {} },
      },
    });
    const auditBefore = (await audits()).length;
    const patch = await send('patch', 'shipments/' + id, editor)
      .send({ containers20ft: 3 })
      .expect(409);
    expect((patch.body as { code: string }).code).toBe(
      'RESEARCH_SHIPMENT_IMMUTABLE',
    );
    await send('delete', 'shipments/' + id, editor).expect(409);
    const catalog = await login(AuthRole.ADMIN);
    const loc = await send('patch', 'locations/' + origin1, catalog)
      .send({ name: 'renamed' })
      .expect(409);
    expect((loc.body as { code: string }).code).toBe(
      'LOCATION_RESEARCH_BOUND_IMMUTABLE',
    );
    expect((await audits()).length).toBe(auditBefore);
    expect(await db.loHang.findUnique({ where: { id } })).toMatchObject({
      containers20ft: 1,
    });
    await db.researchScenario.delete({ where: { id: scenarioId } });
  });

  it('refuses edits to locations that carry TV2 provenance', async () => {
    const catalog = await login(AuthRole.ADMIN);
    const created = await send('post', 'locations', catalog)
      .send(location('TV2'))
      .expect(201);
    const id = (created.body as { id: string }).id;
    createdLocations.push(id);
    await db.$executeRaw`UPDATE "diem_nut" SET "tv2_provenance" = '{"synthetic":true}'::jsonb WHERE "id" = ${id}::uuid`;
    const res = await send('delete', 'locations/' + id, catalog).expect(409);
    expect((res.body as { code: string }).code).toBe(
      'LOCATION_TV2_PROVENANCE_IMMUTABLE',
    );
    expect(await db.diemNut.findUnique({ where: { id } })).not.toBeNull();
  });

  async function workbook(references: string[]): Promise<Buffer> {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Shipments');
    sheet.addRow([
      'referenceCode',
      'originCode',
      'destinationCode',
      'containers20ft',
      'containers40ft',
      'readyAt',
      'cutoffAt',
      'dataLabel',
      'sourceName',
      'sourceUrl',
      'sourceRetrievedAt',
    ]);
    for (const reference of references)
      sheet.addRow([
        reference,
        `D10-${run}-O`,
        `D10-${run}-D`,
        1,
        0,
        '2026-12-20T01:00:00.000Z',
        '2026-12-21T01:00:00.000Z',
        'synthetic',
        'd10-integration-test',
        null,
        null,
      ]);
    return Buffer.from(await book.xlsx.writeBuffer());
  }

  it('imports a shipment workbook atomically with file provenance in the audit', async () => {
    const editor = await login(AuthRole.PLANNER);
    const reference = `D10-${run}-XL1`;
    const file = await workbook([reference]);
    const res = await send('post', 'imports/excel', editor)
      .field('dryRun', 'false')
      .attach('file', file, 'd10.xlsx');
    expect([200, 201]).toContain(res.status);
    const imported = await db.loHang.findFirstOrThrow({
      where: { referenceCode: reference },
    });
    createdShipments.push(imported.id);
    const row = (await audits()).find(
      (item) => item.action === 'excel_import.import',
    );
    expect(row).toMatchObject({
      actorUserId: ids.get(AuthRole.PLANNER),
      resourceType: 'excel_import',
      permission: 'shipment:import',
    });
    expect(row!.context).toMatchObject({
      fileName: 'd10.xlsx',
      sizeBytes: file.length,
      totalRows: 1,
    });
    expect((row!.context as { fileSha256: string }).fileSha256).toMatch(
      /^[0-9a-f]{64}$/,
    );
  });

  it('rejects in-file duplicates (400) and existing reference codes (409) without writing', async () => {
    const editor = await login(AuthRole.PLANNER);
    const before = await db.loHang.count();
    const auditBefore = (await audits()).length;
    const duplicate = `D10-${run}-DUP`;
    await send('post', 'imports/excel', editor)
      .field('dryRun', 'false')
      .attach('file', await workbook([duplicate, duplicate]), 'dup.xlsx')
      .expect(400);
    await send('post', 'imports/excel', editor)
      .field('dryRun', 'false')
      .attach(
        'file',
        await workbook([`D10-${run}-NEW`, `D10-${run}-XL1`]),
        'existing.xlsx',
      )
      .expect(409);
    expect(await db.loHang.count()).toBe(before);
    expect((await audits()).length).toBe(auditBefore);
  });

  it('rejects PLANNER workbook catalog mutations atomically', async () => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(
      (await workbook([`D10-${run}-MIXED`])) as unknown as Parameters<
        typeof book.xlsx.load
      >[0],
    );
    const locations = book.addWorksheet('Locations');
    locations.addRow([
      'code',
      'name',
      'nodeType',
      'province',
      'address',
      'longitude',
      'latitude',
      'isActive',
      'dataLabel',
      'sourceName',
      'sourceUrl',
      'sourceRetrievedAt',
    ]);
    locations.addRow([
      `D10-${run}-MIXLOC`,
      'Synthetic mixed',
      'icd',
      '',
      '',
      106.1,
      21.1,
      true,
      'synthetic',
      'v3 fixture',
      '',
      '',
    ]);
    const before = await db.diemNut.count(),
      shipments = await db.loHang.count(),
      auditBefore = (await audits()).length;
    await send('post', 'imports/excel', await login(AuthRole.PLANNER))
      .field('dryRun', 'false')
      .attach('file', Buffer.from(await book.xlsx.writeBuffer()), 'mixed.xlsx')
      .expect(403);
    expect(await db.diemNut.count()).toBe(before);
    expect(await db.loHang.count()).toBe(shipments);
    expect((await audits()).length).toBe(auditBefore);
  });
  it('denies a real import to ADMIN and VIEWER', async () => {
    for (const role of [AuthRole.ADMIN, AuthRole.VIEWER])
      await send('post', 'imports/excel', await login(role))
        .field('dryRun', 'false')
        .attach('file', await workbook([`D10-${run}-NO`]), 'no.xlsx')
        .expect(403);
  });
});
