import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { spawn, type ChildProcess } from 'node:child_process';
import type { Server } from 'node:http';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import canonicalize from 'canonicalize';
import request from 'supertest';
import {
  F5HttpAdapter,
  NodeF5HttpTransport,
  type F5SolveInput,
  type F5SolveResult,
  type F5TransportRequest,
  type F5TransportResponse,
} from '../integrations/f5-http.adapter';
import { PrismaService } from '../prisma/prisma.service';
import { setupApp } from '../setup';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import { PlanningExecutionRepository } from './planning-execution.repository';
import { prepareBaseResearchRun } from './planning-research-base';
import {
  researchRoot,
  researchSelection,
} from './planning-research-base.test-fixture';
import { PlanningWorker } from './planning.worker';
import {
  assertPlanningDomainFixtureDatabaseUrl,
  cleanupApprovedBasePlanningDomainFixture,
  loadApprovedBasePlanningDomainFixture,
  PLANNING_DOMAIN_FIXTURE_SOURCE,
  type PlanningDomainFixturePackage,
} from './planning-domain-fixture';

const databaseUrl = process.env.PLANNING_DOMAIN_FIXTURE_DATABASE_URL;
const required = process.env.PLANNING_REAL_F5_E2E_REQUIRED === '1';
if (required && !databaseUrl)
  throw new Error('Real F5 E2E requires PLANNING_DOMAIN_FIXTURE_DATABASE_URL.');
if (required && process.env.PLANNING_DOMAIN_FIXTURE_ENABLE !== '1')
  throw new Error('Real F5 E2E requires PLANNING_DOMAIN_FIXTURE_ENABLE=1.');
if (databaseUrl) assertPlanningDomainFixtureDatabaseUrl();
const databaseDescribe = databaseUrl ? describe : describe.skip;

function isHealthResponse(value: unknown): value is { status: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'status' in value &&
    typeof value.status === 'string'
  );
}

async function availablePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string')
    throw new Error('Could not allocate a loopback port for Python service.');
  const { port } = address;
  await new Promise<void>((resolveClose, reject) =>
    server.close((error) => (error ? reject(error) : resolveClose())),
  );
  return port;
}

class CapturingF5HttpAdapter extends F5HttpAdapter {
  readonly results: F5SolveResult[] = [];

  override async solve(input: F5SolveInput): Promise<F5SolveResult> {
    const result = await super.solve(input);
    this.results.push(result);
    return result;
  }
}

class CapturingF5HttpTransport extends NodeF5HttpTransport {
  readonly statusCodes: number[] = [];

  override async post(input: F5TransportRequest): Promise<F5TransportResponse> {
    const response = await super.post(input);
    this.statusCodes.push(response.statusCode);
    return response;
  }
}

databaseDescribe(
  'Real BASE CONTROL Planning Worker E2E (PostGIS + SCIP)',
  () => {
    jest.setTimeout(120_000);

    let app: INestApplication;
    let prisma: PrismaService;
    let repository: PlanningExecutionRepository;
    let worker: PlanningWorker;
    let adapter: CapturingF5HttpAdapter;
    let transport: CapturingF5HttpTransport;
    let optimizer: ChildProcess;
    let optimizerLogs = '';
    let prepared: Awaited<
      ReturnType<typeof prepareBaseResearchRun>
    >['prepared'];
    let fixturePackage: PlanningDomainFixturePackage | undefined;
    let optimizerUrl: string;
    const scope = 'TEST_ONLY_REAL_F5_E2E_' + randomUUID();

    beforeAll(async () => {
      if (!databaseUrl) return;
      const python = process.env.PLANNING_REAL_F5_PYTHON || 'python3';
      const serviceRoot = resolve(researchRoot, 'services/optimizer');
      const port = await availablePort();
      optimizerUrl = `http://127.0.0.1:${port}`;
      optimizer = spawn(
        python,
        [
          '-m',
          'uvicorn',
          'bargelink_optimizer.app:app',
          '--host',
          '127.0.0.1',
          '--port',
          String(port),
          '--no-access-log',
        ],
        {
          cwd: serviceRoot,
          env: {
            ...process.env,
            PYTHONPATH: resolve(serviceRoot, 'src'),
            F5_RESEARCH_ROOT: researchRoot,
            F5_MAX_CONCURRENT_SOLVES: '1',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      optimizer.stdout?.on('data', (chunk: Buffer) => {
        optimizerLogs += chunk.toString('utf8');
      });
      optimizer.stderr?.on('data', (chunk: Buffer) => {
        optimizerLogs += chunk.toString('utf8');
      });

      let healthy = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (optimizer.exitCode !== null)
          throw new Error(`Python optimizer exited early:\n${optimizerLogs}`);
        try {
          const response = await fetch(`${optimizerUrl}/health`);
          const body: unknown = await response.json();
          healthy =
            response.ok && isHealthResponse(body) && body.status === 'ok';
          if (healthy) break;
        } catch {
          // The process may need a short startup window before binding its socket.
        }
        await new Promise((resolveWait) => setTimeout(resolveWait, 100));
      }
      if (!healthy)
        throw new Error(
          `Python optimizer health check timed out:\n${optimizerLogs}`,
        );

      prisma = new PrismaService(
        new ConfigService({ DATABASE_URL: databaseUrl }),
      );
      await prisma.$connect();
      const conflictingNodeId = randomUUID();
      try {
        await prisma.$executeRaw`
          INSERT INTO diem_nut
            (id, ma, ten, loai, geom, dang_hoat_dong, nhan_du_lieu, ten_nguon)
          VALUES
            (${conflictingNodeId}::uuid, 'KCN001', 'TEST_ONLY_CONFLICT',
             'industrial_cluster'::node_type,
             ST_SetSRID(ST_MakePoint(0, 0), 4326)::geometry(Point, 4326),
             TRUE, 'synthetic'::data_label, 'TEST_ONLY_FIXTURE_CONFLICT')
        `;
        await expect(
          loadApprovedBasePlanningDomainFixture(
            prisma,
            researchRoot,
            researchSelection(),
          ),
        ).rejects.toThrow(/Existing node KCN001 row conflicts/);
        expect(
          await prisma.diemNut.count({
            where: { sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE },
          }),
        ).toBe(0);
        expect(
          await prisma.tuyen.count({
            where: { sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE },
          }),
        ).toBe(0);
        expect(
          await prisma.loHang.count({
            where: { sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE },
          }),
        ).toBe(0);
        expect(
          await prisma.chuyenSaLan.count({
            where: { sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE },
          }),
        ).toBe(0);
      } finally {
        await prisma.$executeRaw`
          DELETE FROM diem_nut
          WHERE id = ${conflictingNodeId}::uuid
            AND ten_nguon = 'TEST_ONLY_FIXTURE_CONFLICT'
        `;
      }
      const loadedFixture = await loadApprovedBasePlanningDomainFixture(
        prisma,
        researchRoot,
        researchSelection(),
      );
      prepared = loadedFixture.prepared;
      fixturePackage = loadedFixture.fixture;
      expect(loadedFixture.inserted).toEqual({
        nodes: 12,
        routes: 1,
        shipments: 16,
        trips: 2,
      });
      const replay = await loadApprovedBasePlanningDomainFixture(
        prisma,
        researchRoot,
        researchSelection(),
      );
      expect(replay.inserted).toEqual({
        nodes: 0,
        routes: 0,
        shipments: 0,
        trips: 0,
      });
      repository = new PlanningExecutionRepository(prisma);
      const config = new ConfigService({
        OPTIMIZER_URL: optimizerUrl,
        OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
        PLANNING_WORKER_ENABLED: true,
        OPTIMIZER_INTEGRATION_VERIFIED: true,
        PLANNING_WORKER_ID: 'TEST_ONLY_REAL_F5_WORKER',
        PLANNING_WORKER_LEASE_MS: 90_000,
        PLANNING_SOLVER_TIME_BUDGET_S: 45,
        FRONTEND_ORIGINS: ['http://localhost'],
      });
      transport = new CapturingF5HttpTransport();
      adapter = new CapturingF5HttpAdapter(config, transport);
      worker = new PlanningWorker(config, repository, adapter);
      const module = await Test.createTestingModule({
        controllers: [PlansController],
        providers: [
          PlansService,
          { provide: PrismaService, useValue: prisma },
          { provide: ConfigService, useValue: config },
        ],
      }).compile();
      app = module.createNestApplication();
      setupApp(app);
      await app.init();
    });

    afterAll(async () => {
      await worker?.stop();
      try {
        if (prisma && fixturePackage)
          await cleanupApprovedBasePlanningDomainFixture(
            prisma,
            fixturePackage,
          );
      } finally {
        await app?.close();
        await prisma?.$disconnect();
        if (optimizer && optimizer.exitCode === null) {
          const exited = once(optimizer, 'exit');
          optimizer.kill('SIGTERM');
          let timeout: NodeJS.Timeout | undefined;
          await Promise.race([
            exited,
            new Promise<void>((resolveWait) => {
              timeout = setTimeout(resolveWait, 5_000);
            }),
          ]);
          if (timeout) clearTimeout(timeout);
          if (optimizer.exitCode === null) optimizer.kill('SIGKILL');
        }
      }
    });

    it('runs the approved BASE CONTROL through real Python SCIP and persists all allocations', async () => {
      if (!databaseUrl) return;
      const reservation = await repository.reserve({
        idempotencyScope: scope,
        idempotencyKey: randomUUID(),
        prepared,
      });
      expect(reservation.kind).toBe('created');
      if (reservation.kind !== 'created')
        throw new Error('Expected a new research-only plan reservation.');

      expect(await worker.runOnce()).toBe(true);
      expect(transport.statusCodes).toEqual([200]);
      expect(adapter.results).toHaveLength(1);
      const result = adapter.results[0];
      expect(typeof result.requestId).toBe('string');
      expect(result.planId).toBe(reservation.planId);
      expect(result.contractVersion).toBe('planning-optimizer-http.v1');
      expect(result.inputSchemaVersion).toBe('f5-offline.1');
      expect(result.solverVersion).toBe(
        'ortools 9.15.6755; SCIP 10.0.0 [LP solver: SoPlex 8.0.0]',
      );
      expect(result.solveStatus).toBe('OPTIMAL');
      expect(result.planStatus).toBe('succeeded');
      expect(result.metrics).toEqual({
        totalCostVnd: '152556800',
        totalCo2eKg: '3000',
      });
      const canonicalInput = canonicalize(prepared.snapshot.f5Input);
      expect(canonicalInput).toBeDefined();
      expect(result.inputSha256).toBe(
        createHash('sha256').update(canonicalInput!, 'utf8').digest('hex'),
      );
      expect(result.assignments).toHaveLength(16);
      expect(
        result.assignments.filter(
          ({ assignmentMode }) => assignmentMode === 'truck',
        ),
      ).toHaveLength(9);
      expect(
        result.assignments.filter(
          ({ assignmentMode }) => assignmentMode === 'barge',
        ),
      ).toHaveLength(7);
      expect(
        new Set(result.assignments.map((assignment) => assignment.shipmentId)),
      ).toEqual(
        new Set(Object.values(prepared.snapshot.uuidBindings.shipments)),
      );
      expect(
        result.assignments.every((assignment) =>
          assignment.assignmentMode === 'truck'
            ? assignment.tripId === null
            : Object.values(prepared.snapshot.uuidBindings.trips).includes(
                assignment.tripId || '',
              ),
        ),
      ).toBe(true);

      const attempt = await prisma.keHoachAttempt.findFirstOrThrow({
        where: { planId: reservation.planId },
      });
      expect(attempt.status).toBe('succeeded');
      expect(attempt.dispatchStartedAt).toBeInstanceOf(Date);
      expect(attempt.requestId).toBe(result.requestId);
      expect(attempt.errorCode).toBeNull();
      expect(attempt.resultSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);

      expect(
        await prisma.phanBo.count({ where: { planId: reservation.planId } }),
      ).toBe(16);
      const stored = await prisma.keHoach.findUniqueOrThrow({
        where: { id: reservation.planId },
      });
      expect(stored.status).toBe('succeeded');
      expect(stored.solverVersion).toBe(result.solverVersion);
      expect(stored.totalCostVnd?.toString()).toBe('152556800');
      expect(stored.totalCo2eKg?.toString()).toBe('3000');
      expect(stored.inputSnapshot).toEqual(prepared.snapshot);
      expect(stored.inputSnapshotSha256).toBe(prepared.snapshotSha256);
      const persisted = await prisma.phanBo.findMany({
        where: { planId: reservation.planId },
        include: { shipment: true, bargeTrip: true },
      });
      expect(persisted).toHaveLength(16);
      expect(persisted.filter(({ mode }) => mode === 'truck')).toHaveLength(9);
      expect(persisted.filter(({ mode }) => mode === 'barge')).toHaveLength(7);
      expect(
        persisted.every(({ shipment }) => shipment.dataLabel === 'synthetic'),
      ).toBe(true);
      expect(
        persisted.filter(({ bargeTrip }) => bargeTrip !== null),
      ).toHaveLength(7);

      const read = await request(app.getHttpServer() as Server)
        .get(`/api/v1/plans/${reservation.planId}`)
        .expect(200);
      const readBody = read.body as unknown as {
        id: string;
        status: string;
        inputSnapshot: unknown;
        assignments: Array<{ mode: string }>;
      };
      expect(readBody).toMatchObject({
        id: reservation.planId,
        status: 'succeeded',
        inputSnapshot: prepared.snapshot,
      });
      expect(readBody.assignments).toHaveLength(16);
      expect(
        readBody.assignments.filter((row) => row.mode === 'truck'),
      ).toHaveLength(9);
      expect(
        readBody.assignments.filter((row) => row.mode === 'barge'),
      ).toHaveLength(7);
      const allocations = await request(app.getHttpServer() as Server)
        .get(`/api/v1/plans/${reservation.planId}/allocations`)
        .expect(200);
      const allocationsBody = allocations.body as unknown as {
        data: unknown[];
        meta: { total: number };
      };
      expect(allocationsBody.meta.total).toBe(16);
      expect(allocationsBody.data).toHaveLength(16);
      expect(await worker.runOnce()).toBe(false);
    });

    afterEach(async () => {
      if (!prisma) return;
      const plans = await prisma.keHoach.findMany({
        where: { idempotencyScope: scope },
        select: { id: true },
      });
      const ids = plans.map(({ id }) => id);
      if (ids.length) {
        await prisma.$transaction([
          prisma.phanBo.deleteMany({ where: { planId: { in: ids } } }),
          prisma.keHoachAttempt.deleteMany({ where: { planId: { in: ids } } }),
          prisma.keHoach.deleteMany({ where: { id: { in: ids } } }),
        ]);
      }
      expect(
        await prisma.keHoach.count({ where: { idempotencyScope: scope } }),
      ).toBe(0);
    });
  },
);
