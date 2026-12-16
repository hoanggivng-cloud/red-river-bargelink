import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
  type Server,
} from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import request from 'supertest';
import { PrismaService } from '../prisma/prisma.service';
import { setupApp } from '../setup';
import {
  F5HttpAdapter,
  NodeF5HttpTransport,
  type F5HttpRequest,
} from '../integrations/f5-http.adapter';
import { PlansController } from './plans.controller';
import { PlansService } from './plans.service';
import {
  PlanningExecutionRepository,
  type PlanningLease,
} from './planning-execution.repository';
import { PlanningWorker } from './planning.worker';
import { prepareBaseResearchRun } from './planning-research-base';
import {
  researchRoot,
  researchSelection,
} from './planning-research-base.test-fixture';

const databaseUrl = process.env.PLANNING_DURABLE_TEST_DATABASE_URL;
if (process.env.PLANNING_RESEARCH_E2E_REQUIRED === '1' && !databaseUrl)
  throw new Error('Research E2E requires PLANNING_DURABLE_TEST_DATABASE_URL.');
if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !decodeURIComponent(url.pathname).endsWith('_test')
  )
    throw new Error(
      'Research E2E requires an isolated loopback database ending in _test.',
    );
}
const databaseDescribe = databaseUrl ? describe : describe.skip;

// TIMEOUT is a controlled protocol fixture. No solver or domain allocations run.
function mockTimeout(input: F5HttpRequest) {
  return {
    contract_version: input.contract_version,
    input_schema_version: input.input_schema_version,
    request_id: input.request_id,
    plan_id: input.plan_id,
    idempotency_key: input.idempotency_key,
    input_sha256: input.input_sha256,
    solver_version: 'TEST_ONLY_NO_SOLVER',
    solve_status: 'TIMEOUT',
    termination_reason: 'TIME_LIMIT',
    assignments: [],
    opened_trip_costs: [],
    metrics: null,
    diagnostics: [
      {
        code: 'TEST_ONLY',
        message: 'Controlled HTTP fixture; no MILP execution.',
      },
    ],
  };
}

databaseDescribe('Approved BASE research E2E (isolated PostGIS)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let repository: PlanningExecutionRepository;
  let worker: PlanningWorker;
  let prepared: Awaited<ReturnType<typeof prepareBaseResearchRun>>['prepared'];
  const scope = 'TEST_ONLY_RESEARCH_E2E_' + randomUUID();
  const requests: F5HttpRequest[] = [];
  const serverErrors: unknown[] = [];
  let responseMode: 'timeout' | 'reset' | 'invalid' | 'expire' = 'timeout';
  let fencedLease: PlanningLease | null = null;
  const server = createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => {
      serverErrors.push(error);
      res.statusCode = 500;
      res.end();
    });
  });

  async function expire(planId: string) {
    await prisma.$executeRaw`UPDATE ke_hoach SET lease_expires_at = clock_timestamp() - INTERVAL '1 second' WHERE id = ${planId}::uuid`;
  }
  async function handle(req: IncomingMessage, res: ServerResponse) {
    expect(req.method).toBe('POST');
    expect(req.url).toBe('/internal/v1/f5/solve');
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const input = JSON.parse(
      Buffer.concat(chunks).toString('utf8'),
    ) as F5HttpRequest;
    requests.push(input);
    expect(input.f5_input).toEqual(prepared.snapshot.f5Input);
    // A separate DB connection observes the marker committed before HTTP begins.
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: input.request_id },
    });
    expect(attempt.dispatchStartedAt).toBeInstanceOf(Date);
    expect(attempt.status).toBe('running');
    if (responseMode === 'reset') {
      req.socket.destroy();
      return;
    }
    if (responseMode === 'expire') {
      fencedLease = {
        planId: input.plan_id,
        requestId: input.request_id,
        workerId: attempt.workerId,
        attemptNumber: attempt.attemptNumber,
        expiresAt: attempt.leaseExpiresAt,
        idempotencyKey: input.idempotency_key,
      };
      await expire(input.plan_id);
      expect(
        await repository.claimNext('TEST_ONLY_RECOVERY', 90_000),
      ).toBeNull();
    }
    res.setHeader('content-type', 'application/json');
    res.end(
      JSON.stringify(responseMode === 'invalid' ? {} : mockTimeout(input)),
    );
  }

  beforeAll(async () => {
    prisma = new PrismaService(
      new ConfigService({ DATABASE_URL: databaseUrl }),
    );
    await prisma.$connect();
    ({ prepared } = await prepareBaseResearchRun(
      researchRoot,
      researchSelection(),
    ));
    repository = new PlanningExecutionRepository(prisma);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string')
      throw new Error('Mock server port unavailable.');
    const config = new ConfigService({
      OPTIMIZER_URL: 'http://127.0.0.1:' + address.port,
      OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
      PLANNING_WORKER_ENABLED: true,
      OPTIMIZER_INTEGRATION_VERIFIED: true,
      PLANNING_WORKER_ID: 'TEST_ONLY_RESEARCH_WORKER',
      FRONTEND_ORIGINS: ['http://localhost'],
    });
    // Gates apply to this controlled mock only. runOnce never starts a polling loop.
    worker = new PlanningWorker(
      config,
      repository,
      new F5HttpAdapter(config, new NodeF5HttpTransport()),
    );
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

  beforeEach(() => {
    requests.length = 0;
    serverErrors.length = 0;
    responseMode = 'timeout';
    fencedLease = null;
  });
  afterEach(async () => {
    const rows = await prisma.keHoach.findMany({
      where: { idempotencyScope: scope },
      select: { id: true },
    });
    const ids = rows.map((p) => p.id);
    await prisma.$transaction([
      prisma.phanBo.deleteMany({ where: { planId: { in: ids } } }),
      prisma.keHoachAttempt.deleteMany({ where: { planId: { in: ids } } }),
      prisma.keHoach.deleteMany({ where: { id: { in: ids } } }),
    ]);
    expect(
      await prisma.keHoach.count({ where: { idempotencyScope: scope } }),
    ).toBe(0);
    expect(
      await prisma.keHoachAttempt.count({ where: { planId: { in: ids } } }),
    ).toBe(0);
    expect(await prisma.phanBo.count({ where: { planId: { in: ids } } })).toBe(
      0,
    );
    expect(serverErrors).toEqual([]);
  });
  afterAll(async () => {
    await worker?.stop();
    server.closeAllConnections();
    if (server.listening)
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    await app?.close();
    await prisma?.$disconnect();
  });

  async function reserve(key = randomUUID()) {
    const result = await repository.reserve({
      idempotencyScope: scope,
      idempotencyKey: key,
      prepared,
    });
    if (result.kind === 'conflict')
      throw new Error('Unexpected fixture conflict');
    return result;
  }

  it('reserves concurrently, replays, and rejects a changed request fingerprint', async () => {
    const key = randomUUID();
    const reservations = await Promise.all([reserve(key), reserve(key)]);
    expect(reservations.map((r) => r.kind).sort()).toEqual([
      'created',
      'replay',
    ]);
    expect(reservations[0].planId).toBe(reservations[1].planId);
    const selection = researchSelection();
    selection.request.windowEnd = '2026-11-27T05:00:00.000Z';
    const changed = await prepareBaseResearchRun(researchRoot, selection);
    expect(
      (
        await repository.reserve({
          idempotencyScope: scope,
          idempotencyKey: key,
          prepared: changed.prepared,
        })
      ).kind,
    ).toBe('conflict');
  });

  it('dispatches once, atomically stores mock TIMEOUT, and reads it through GET', async () => {
    const { planId } = await reserve();
    expect(await worker.runOnce()).toBe(true);
    expect(requests).toHaveLength(1);
    const plan = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    expect(plan.status).toBe('timed_out');
    expect(plan.finalizedAt).toBeInstanceOf(Date);
    expect(plan.inputSnapshot).toEqual(prepared.snapshot);
    expect(plan.inputSnapshotSha256).toBe(prepared.snapshotSha256);
    const attempt = await prisma.keHoachAttempt.findFirstOrThrow({
      where: { planId },
    });
    expect(attempt.status).toBe('timed_out');
    expect(attempt.resultSnapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    const lease = {
      planId,
      requestId: attempt.requestId,
      workerId: attempt.workerId,
      attemptNumber: attempt.attemptNumber,
      expiresAt: attempt.leaseExpiresAt,
      idempotencyKey: requests[0].idempotency_key,
    };
    expect(
      await repository.finalizeTransportFailure(
        lease,
        'failed',
        'TEST_DUPLICATE',
      ),
    ).toBe(false);
    expect(await worker.runOnce()).toBe(false);
    expect(requests).toHaveLength(1);
    const read = await request(app.getHttpServer() as Server)
      .get('/api/v1/plans/' + planId)
      .expect(200);
    expect(read.body).toMatchObject({
      id: planId,
      status: 'timed_out',
      solverVersion: 'TEST_ONLY_NO_SOLVER',
      totalCostVnd: null,
      totalCo2eKg: null,
      inputSnapshot: prepared.snapshot,
      assignments: [],
    });
    await request(app.getHttpServer() as Server)
      .get('/api/v1/plans/' + planId + '/allocations')
      .expect(200);
  });

  it.each(['reset', 'invalid'] as const)(
    'finalizes %s as failure without redispatch',
    async (mode) => {
      responseMode = mode;
      const { planId } = await reserve();
      await worker.runOnce();
      expect(requests).toHaveLength(1);
      expect(
        (await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }))
          .status,
      ).toBe('failed');
      expect(await worker.runOnce()).toBe(false);
      expect(requests).toHaveLength(1);
    },
  );

  it('recovers a crash before the marker and fences the abandoned worker', async () => {
    const { planId } = await reserve();
    const old = await repository.claim(planId, 'TEST_CRASH_BEFORE', 90_000);
    expect(old).not.toBeNull();
    await expire(planId);
    await worker.runOnce();
    expect(requests).toHaveLength(1);
    expect(await repository.renewLease(old!, 90_000)).toBe(false);
    expect(
      await repository.finalizeTransportFailure(old!, 'failed', 'TEST_STALE'),
    ).toBe(false);
    expect(
      (await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }))
        .attemptCount,
    ).toBe(2);
  });

  it('records ambiguity after a marker without sending another HTTP request', async () => {
    const { planId } = await reserve();
    const lease = await repository.claim(planId, 'TEST_CRASH_AFTER', 90_000);
    expect(await repository.markDispatchStarted(lease!)).toBe(true);
    await expire(planId);
    expect(await worker.runOnce()).toBe(false);
    expect(await worker.runOnce()).toBe(false);
    expect(requests).toHaveLength(0);
    expect(
      await prisma.keHoachAttempt.findFirstOrThrow({ where: { planId } }),
    ).toMatchObject({ errorCode: 'EXECUTION_OUTCOME_UNKNOWN' });
    const read = await request(app.getHttpServer() as Server)
      .get('/api/v1/plans/' + planId)
      .expect(200);
    expect(read.body).toMatchObject({
      status: 'failed',
      assignments: [],
      inputSnapshot: prepared.snapshot,
    });
  });

  it('fences a response arriving after DB-time expiry and recovery', async () => {
    responseMode = 'expire';
    const { planId } = await reserve();
    await worker.runOnce();
    expect(requests).toHaveLength(1);
    expect(fencedLease).not.toBeNull();
    expect(await repository.renewLease(fencedLease!, 90_000)).toBe(false);
    expect(await worker.runOnce()).toBe(false);
    expect(
      (await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }))
        .status,
    ).toBe('failed');
    expect(
      await prisma.keHoachAttempt.findFirstOrThrow({ where: { planId } }),
    ).toMatchObject({ errorCode: 'EXECUTION_OUTCOME_UNKNOWN' });
  });
});
