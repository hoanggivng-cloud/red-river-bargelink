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

const databaseUrl = process.env.PLANNING_DURABLE_TEST_DATABASE_URL;
const required = process.env.PLANNING_REAL_F5_E2E_REQUIRED === '1';
if (required && !databaseUrl)
  throw new Error('Real F5 E2E requires PLANNING_DURABLE_TEST_DATABASE_URL.');
if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !decodeURIComponent(url.pathname).endsWith('_test')
  )
    throw new Error(
      'Real F5 E2E requires an isolated loopback database ending in _test.',
    );
}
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
      ({ prepared } = await prepareBaseResearchRun(
        researchRoot,
        researchSelection(),
      ));
      repository = new PlanningExecutionRepository(prisma);
      const config = new ConfigService({
        OPTIMIZER_URL: optimizerUrl,
        OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
        PLANNING_WORKER_ENABLED: true,
        OPTIMIZER_INTEGRATION_VERIFIED: true,
        PLANNING_WORKER_ID: 'TEST_ONLY_REAL_F5_WORKER',
        PLANNING_WORKER_LEASE_MS: 90_000,
        PLANNING_SOLVER_TIME_BUDGET_S: 45,
        FRONTEND_ORIGIN: 'http://localhost',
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
    });

    it('runs the real Python HTTP + SCIP solve and safely rolls back unbindable allocations', async () => {
      if (!databaseUrl) return;
      const finalizationErrors: string[] = [];
      const finalizeSolverResult =
        repository.finalizeSolverResult.bind(repository);
      jest
        .spyOn(repository, 'finalizeSolverResult')
        .mockImplementation(async (...args) => {
          try {
            return await finalizeSolverResult(...args);
          } catch (error) {
            finalizationErrors.push(
              error instanceof Error ? error.message : String(error),
            );
            throw error;
          }
        });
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
      expect(finalizationErrors).toHaveLength(1);
      expect(finalizationErrors[0]).toMatch(/Foreign key constraint/i);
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
        result.assignments.some(
          (assignment) => assignment.assignmentMode === 'barge',
        ),
      ).toBe(true);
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
      expect(attempt.status).toBe('failed');
      expect(attempt.dispatchStartedAt).toBeInstanceOf(Date);
      expect(attempt.requestId).toBe(result.requestId);
      expect(attempt.errorCode).toBe('WORKER_EXECUTION_FAILED');
      expect(attempt.resultSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);

      // Approved research does not establish the required ChuyenSaLan.season or
      // matching operational LoHang/Tuyen rows. FK rejection must roll back every
      // assignment and the provisional successful plan finalization atomically.
      expect(
        await prisma.phanBo.count({ where: { planId: reservation.planId } }),
      ).toBe(0);
      const stored = await prisma.keHoach.findUniqueOrThrow({
        where: { id: reservation.planId },
      });
      expect(stored).toMatchObject({
        status: 'failed',
        solverVersion: null,
        totalCostVnd: null,
        totalCo2eKg: null,
        inputSnapshot: prepared.snapshot,
        inputSnapshotSha256: prepared.snapshotSha256,
      });

      const read = await request(app.getHttpServer() as Server)
        .get(`/api/v1/plans/${reservation.planId}`)
        .expect(200);
      expect(read.body).toMatchObject({
        id: reservation.planId,
        status: 'failed',
        inputSnapshot: prepared.snapshot,
        assignments: [],
      });
      const allocations = await request(app.getHttpServer() as Server)
        .get(`/api/v1/plans/${reservation.planId}/allocations`)
        .expect(200);
      expect(JSON.stringify(allocations.body)).toContain('"data":[]');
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
