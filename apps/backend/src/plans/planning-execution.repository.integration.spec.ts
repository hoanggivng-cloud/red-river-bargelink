import { createHash, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import canonicalize from 'canonicalize';
import { PrismaClient } from '../generated/prisma/client';
import type {
  F5HttpRequest,
  F5SolveResult,
} from '../integrations/f5-http.adapter';
import {
  PlanningExecutionRepository,
  type PlanningLease,
  type PlanningReservationInput,
} from './planning-execution.repository';
import {
  computePlanningRequestFingerprint,
  type PlanningInputSnapshotV1,
  type PlanningPreparationResult,
} from './planning-preparation';
import { preparedPlanningSnapshot } from './planning-preparation.test-fixture';
import { prepareBaseResearchRun } from './planning-research-base';
import {
  researchRoot,
  researchSelection,
} from './planning-research-base.test-fixture';
import { PlanningWorker } from './planning.worker';

const databaseUrl = process.env.PLANNING_DURABLE_TEST_DATABASE_URL;
const enabled = databaseUrl !== undefined;

if (databaseUrl) {
  const target = new URL(databaseUrl);
  const databaseName = decodeURIComponent(target.pathname.slice(1));
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) ||
    !databaseName.endsWith('_test')
  )
    throw new Error(
      'PLANNING_DURABLE_TEST_DATABASE_URL must point to a loopback database ending in _test.',
    );
}

const describePostgres = enabled ? describe : describe.skip;
const migrationName = '20261204000000_planning_dispatch_safety_v1';
const testConnectionString =
  databaseUrl ?? 'postgresql://127.0.0.1:1/disabled_planning_durable_test';
const sha256 = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex');

function reservation(
  key = `key-${randomUUID()}`,
  windowEnd?: string,
): PlanningReservationInput {
  return {
    idempotencyScope: 'planning-durable-integration-test',
    idempotencyKey: key,
    prepared: preparedPlanningSnapshot(windowEnd, true),
  };
}

function resealSnapshot(
  prepared: PlanningPreparationResult,
  mutate: (snapshot: Record<string, unknown>) => void,
  updateRequestFingerprint = false,
): PlanningPreparationResult {
  const snapshot = structuredClone(prepared.snapshot) as unknown as Record<
    string,
    unknown
  >;
  mutate(snapshot);
  const typedSnapshot = snapshot as unknown as PlanningInputSnapshotV1;
  let requestFingerprint = prepared.requestFingerprint;
  if (updateRequestFingerprint) {
    requestFingerprint = computePlanningRequestFingerprint(
      typedSnapshot.request,
    );
    snapshot.requestFingerprint = requestFingerprint;
  }
  const snapshotJson = canonicalize(snapshot);
  if (snapshotJson === undefined) throw new Error('Test snapshot is not JSON.');
  return {
    snapshot: typedSnapshot,
    snapshotJson,
    snapshotSha256: sha256(snapshotJson),
    requestFingerprint,
  };
}

function infeasibleResult(lease: PlanningLease): F5SolveResult {
  const f5Input = preparedPlanningSnapshot().snapshot.f5Input;
  return {
    requestId: randomUUID(),
    planId: lease.planId,
    idempotencyKey: lease.idempotencyKey,
    inputSha256: sha256(canonicalize(f5Input)!),
    contractVersion: 'planning-optimizer-http.v1',
    inputSchemaVersion: 'f5-offline.1',
    solverVersion: 'TEST_FIXTURE_ONLY',
    solveStatus: 'INFEASIBLE',
    planStatus: 'infeasible',
    assignments: [],
    openedTripCosts: [],
    metrics: null,
    diagnostics: [],
  };
}

function feasibleResult(
  lease: PlanningLease,
  input: PlanningReservationInput,
): F5SolveResult {
  const f5Input = input.prepared.snapshot.f5Input;
  return {
    requestId: randomUUID(),
    planId: lease.planId,
    idempotencyKey: lease.idempotencyKey,
    inputSha256: sha256(canonicalize(f5Input)!),
    contractVersion: 'planning-optimizer-http.v1',
    inputSchemaVersion: 'f5-offline.1',
    solverVersion: 'TEST_FIXTURE_ONLY',
    solveStatus: 'OPTIMAL',
    planStatus: 'succeeded',
    assignments: Object.values(
      input.prepared.snapshot.uuidBindings.shipments,
    ).map((shipmentId) => ({
      shipmentId,
      assignmentMode: 'truck',
      tripId: null,
      assignmentCostVnd: '0',
      co2eKg: '0',
      missProbability: null,
    })),
    openedTripCosts: [],
    metrics: { totalCostVnd: '0', totalCo2eKg: '0' },
    diagnostics: [],
  };
}

describePostgres('PlanningExecutionRepository PostgreSQL integration', () => {
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: testConnectionString }),
  });
  const repository = new PlanningExecutionRepository(prisma as never);
  const createdPlanIds = new Set<string>();
  const createdIdempotencyKeys = new Set<string>();
  const createdShipmentIds = new Set<string>();
  const createdNodeIds = new Set<string>();
  let hasFullShipmentSchema = false;

  beforeAll(async () => {
    await prisma.$connect();
    const databases = await prisma.$queryRaw<Array<{ name: string }>>`
      SELECT current_database() AS name
    `;
    if (!databases[0]?.name.endsWith('_test'))
      throw new Error(
        'Connected PostgreSQL database is not an isolated *_test database.',
      );
    const columns = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'ke_hoach'
        AND column_name IN (
          'snapshot_dau_vao_sha256', 'idempotency_scope', 'idempotency_key_sha256',
          'request_fingerprint', 'attempt_count', 'lease_owner', 'lease_expires_at',
          'active_request_id', 'finalized_at'
        )
    `;
    const triggers = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM pg_trigger
      WHERE tgname = 'ke_hoach_immutable_snapshots_trg'
        AND NOT tgisinternal
    `;
    const indexes = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM pg_indexes
      WHERE schemaname = current_schema()
        AND indexname IN (
          'ke_hoach_idempotency_scope_key_sha256_key',
          'ke_hoach_attempt_one_running_per_plan_key'
        )
    `;
    const shipmentSchema = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'lo_hang'
        AND column_name IN ('diem_di_id', 'diem_den_id', 'container_20ft')
    `;
    const dispatchMarker = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = 'ke_hoach_attempt'
        AND column_name = 'dispatch_started_at'
    `;
    const dispatchTrigger = await prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT count(*)::bigint AS count
      FROM pg_trigger
      WHERE tgname = 'ke_hoach_attempt_dispatch_marker_trg'
        AND NOT tgisinternal
    `;
    hasFullShipmentSchema = shipmentSchema[0]?.count === 3n;
    if (
      columns[0]?.count !== 9n ||
      triggers[0]?.count !== 1n ||
      indexes[0]?.count !== 2n ||
      dispatchMarker[0]?.count !== 1n ||
      dispatchTrigger[0]?.count !== 1n
    )
      throw new Error(`Required migration ${migrationName} is not applied.`);
  });

  afterEach(async () => {
    const planIds = [...createdPlanIds];
    if (planIds.length) {
      await prisma.keHoachAttempt.deleteMany({
        where: { planId: { in: planIds } },
      });
      await prisma.phanBo.deleteMany({ where: { planId: { in: planIds } } });
      await prisma.keHoach.deleteMany({ where: { id: { in: planIds } } });
    }
    for (const idempotencyKey of createdIdempotencyKeys) {
      await prisma.keHoach.deleteMany({
        where: {
          idempotencyScope: 'planning-durable-integration-test',
          idempotencyKeySha256: sha256(idempotencyKey),
        },
      });
    }
    for (const shipmentId of createdShipmentIds)
      await prisma.$executeRaw`DELETE FROM lo_hang WHERE id = ${shipmentId}::uuid`;
    for (const nodeId of createdNodeIds)
      await prisma.$executeRaw`DELETE FROM diem_nut WHERE id = ${nodeId}::uuid`;
    createdPlanIds.clear();
    createdIdempotencyKeys.clear();
    createdShipmentIds.clear();
    createdNodeIds.clear();
  });

  afterAll(async () => prisma.$disconnect());

  async function reserveAndTrack(input = reservation()): Promise<string> {
    createdIdempotencyKeys.add(input.idempotencyKey);
    const reserved = await repository.reserve(input);
    if (reserved.kind !== 'created')
      throw new Error(
        `Expected a new plan reservation, received ${reserved.kind}.`,
      );
    createdPlanIds.add(reserved.planId);
    return reserved.planId;
  }

  async function claim(
    planId: string,
    workerId: string,
    leaseDurationMs = 60_000,
  ): Promise<PlanningLease> {
    const lease = await repository.claim(planId, workerId, leaseDurationMs);
    if (!lease)
      throw new Error('Expected the queued/expired plan to be claimable.');
    return lease;
  }

  async function expireLease(planId: string): Promise<void> {
    await prisma.$executeRaw`
      UPDATE ke_hoach
      SET lease_expires_at = clock_timestamp() - INTERVAL '1 second'
      WHERE id = ${planId}::uuid
    `;
  }

  async function insertShipmentRows(shipmentIds: string[]): Promise<void> {
    shipmentIds.forEach((id) => createdShipmentIds.add(id));
    if (!hasFullShipmentSchema) {
      for (const shipmentId of shipmentIds)
        await prisma.$executeRaw`
          INSERT INTO lo_hang (id) VALUES (${shipmentId}::uuid)
          ON CONFLICT (id) DO NOTHING
        `;
      return;
    }
    const originId = randomUUID();
    const destinationId = randomUUID();
    createdNodeIds.add(originId);
    createdNodeIds.add(destinationId);
    await prisma.$executeRaw`
      INSERT INTO diem_nut
        (id, ma, ten, loai, geom, dang_hoat_dong, nhan_du_lieu, ten_nguon)
      VALUES
        (${originId}::uuid, ${`TEST-${originId}`}, 'Test origin', 'industrial_cluster',
         ST_SetSRID(ST_MakePoint(106.0, 21.0), 4326), true, 'synthetic', 'integration test'),
        (${destinationId}::uuid, ${`TEST-${destinationId}`}, 'Test destination', 'seaport',
         ST_SetSRID(ST_MakePoint(106.1, 21.1), 4326), true, 'synthetic', 'integration test')
    `;
    for (const shipmentId of shipmentIds)
      await prisma.$executeRaw`
        INSERT INTO lo_hang
          (id, diem_di_id, diem_den_id, container_20ft, container_40ft,
           san_sang_luc, cutoff_luc, nhan_du_lieu, ten_nguon)
        VALUES
          (${shipmentId}::uuid, ${originId}::uuid, ${destinationId}::uuid,
           1, 0, clock_timestamp(), clock_timestamp() + INTERVAL '1 day',
           'synthetic', 'integration test')
        ON CONFLICT (id) DO NOTHING
      `;
  }

  it('reserves and replays the verified BASE research snapshot in the isolated database', async () => {
    const { prepared } = await prepareBaseResearchRun(
      researchRoot,
      researchSelection(),
    );
    const input = {
      prepared,
      idempotencyKey: randomUUID(),
      idempotencyScope: 'planning-durable-integration-test',
    };
    const planId = await reserveAndTrack(input);
    const replay = await repository.reserve(input);
    expect(replay).toMatchObject({ planId, kind: 'replay' });
    const stored = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    expect(stored.inputSnapshot).toEqual(prepared.snapshot);
    expect(stored.inputSnapshotSha256).toBe(prepared.snapshotSha256);
    expect(stored.attemptCount).toBe(0);
  });

  it('accepts a valid snapshot produced by Planning Preparation', async () => {
    const input = reservation();
    const planId = await reserveAndTrack(input);
    const stored = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    expect(stored.requestFingerprint).toBe(input.prepared.requestFingerprint);
    expect(stored.inputSnapshotSha256).toBe(input.prepared.snapshotSha256);
    expect(stored.inputSnapshot).toEqual(input.prepared.snapshot);
  });

  it('claims the oldest queued plan through the worker queue boundary', async () => {
    const planId = await reserveAndTrack();
    const lease = await repository.claimNext('queue-worker', 60_000);
    expect(lease).toMatchObject({ planId, workerId: 'queue-worker' });
    expect(lease?.attemptNumber).toBe(1);
    expect(await repository.markDispatchStarted(lease!)).toBe(true);
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: lease!.requestId },
    });
    expect(attempt.dispatchStartedAt).toBeInstanceOf(Date);
  });

  it('does not claim legacy queued rows without a frozen snapshot digest', async () => {
    const planId = randomUUID();
    createdPlanIds.add(planId);
    await prisma.$executeRaw`
      INSERT INTO ke_hoach
        (id, trang_thai, muc_tieu, risk_beta, cua_so_tu, cua_so_den, snapshot_dau_vao)
      VALUES
        (${planId}::uuid, 'queued', 'cheapest', 0,
         clock_timestamp(), clock_timestamp() + INTERVAL '1 hour', '{}'::jsonb)
    `;
    await expect(
      repository.claimNext('queue-worker', 60_000),
    ).resolves.toBeNull();
  });

  it('does not expose the same queued plan to concurrent queue workers', async () => {
    const firstPlanId = await reserveAndTrack();
    await reserveAndTrack();
    const claims = await Promise.all([
      repository.claimNext('queue-worker-a', 60_000),
      repository.claimNext('queue-worker-b', 60_000),
    ]);
    expect(claims).toHaveLength(2);
    expect(claims.every((claim) => claim !== null)).toBe(true);
    expect(new Set(claims.map((claim) => claim?.planId)).size).toBe(2);
    expect(claims.some((claim) => claim?.planId === firstPlanId)).toBe(true);
  });

  it('does not redispatch an expired dispatched attempt from the queue scanner', async () => {
    const planId = await reserveAndTrack();
    const activeLease = await claim(planId, 'active-worker');
    expect(await repository.markDispatchStarted(activeLease)).toBe(true);
    await expireLease(planId);
    await expect(
      repository.claimNext('recovery-worker', 60_000),
    ).resolves.toBeNull();
    expect(await repository.renewLease(activeLease, 60_000)).toBe(false);
    const plan = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: activeLease.requestId },
    });
    expect(plan).toMatchObject({ status: 'failed', attemptCount: 1 });
    expect(plan.outputSnapshot).toMatchObject({
      code: 'EXECUTION_OUTCOME_UNKNOWN',
    });
    expect(attempt.dispatchStartedAt).toBeInstanceOf(Date);
  });

  it('rejects dispatch after lease expiry without writing a marker', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'dispatch-expired-worker');
    await expireLease(planId);
    expect(await repository.markDispatchStarted(lease)).toBe(false);
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: lease.requestId },
    });
    expect(attempt.dispatchStartedAt).toBeNull();
  });

  it('safely reclaims a crashed attempt that never crossed the dispatch marker', async () => {
    const input = reservation();
    const planId = await reserveAndTrack(input);
    const oldLease = await claim(planId, 'crashed-before-dispatch');
    const before = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    await expireLease(planId);
    const recovered = await repository.claimNext('recovery-worker', 60_000);
    expect(recovered).toMatchObject({
      planId,
      workerId: 'recovery-worker',
      attemptNumber: oldLease.attemptNumber + 1,
    });
    const previousAttempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: oldLease.requestId },
    });
    const after = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    expect(previousAttempt).toMatchObject({
      status: 'abandoned',
      errorCode: 'LEASE_EXPIRED_BEFORE_DISPATCH',
      dispatchStartedAt: null,
    });
    expect(after.inputSnapshot).toEqual(before.inputSnapshot);
    expect(after.inputSnapshotSha256).toBe(before.inputSnapshotSha256);
  });

  it('finalizes an expired dispatched attempt as ambiguous without creating a retry', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'dispatched-worker');
    expect(await repository.markDispatchStarted(lease)).toBe(true);
    await expireLease(planId);
    await expect(
      repository.claim(planId, 'unsafe-direct-recovery', 60_000),
    ).resolves.toBeNull();
    await expect(repository.claimNext('recovery-worker', 60_000)).resolves.toBe(
      null,
    );
    const plan = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: lease.requestId },
    });
    expect(plan).toMatchObject({ status: 'failed', attemptCount: 1 });
    expect(plan.outputSnapshot).toMatchObject({
      code: 'EXECUTION_OUTCOME_UNKNOWN',
    });
    expect(attempt).toMatchObject({
      status: 'failed',
      errorCode: 'EXECUTION_OUTCOME_UNKNOWN',
    });
    expect(attempt.dispatchStartedAt).toBeInstanceOf(Date);
  });

  it('records legacy running rows without lease history as ambiguous failures', async () => {
    const planId = randomUUID();
    createdPlanIds.add(planId);
    await prisma.$executeRaw`
      INSERT INTO ke_hoach
        (id, trang_thai, muc_tieu, risk_beta, cua_so_tu, cua_so_den, snapshot_dau_vao)
      VALUES
        (${planId}::uuid, 'running', 'cheapest', 0,
         clock_timestamp(), clock_timestamp() + INTERVAL '1 hour', '{}'::jsonb)
    `;
    await expect(repository.claimNext('recovery-worker', 60_000)).resolves.toBe(
      null,
    );
    const plan = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    expect(plan).toMatchObject({ status: 'failed', attemptCount: 0 });
    expect(plan.outputSnapshot).toMatchObject({
      code: 'EXECUTION_OUTCOME_UNKNOWN',
    });
  });

  it('allows only one worker to recover the same undispatched expired attempt', async () => {
    const planId = await reserveAndTrack();
    await claim(planId, 'crashed-worker');
    await expireLease(planId);
    const claims = await Promise.all([
      repository.claimNext('recovery-worker-a', 60_000),
      repository.claimNext('recovery-worker-b', 60_000),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(claims.filter((value) => value === null)).toHaveLength(1);
    expect(await prisma.keHoachAttempt.count({ where: { planId } })).toBe(2);
  });

  it('fences old lease operations after safe undispatched recovery', async () => {
    const planId = await reserveAndTrack();
    const oldLease = await claim(planId, 'worker-old');
    await expireLease(planId);
    const newLease = await repository.claimNext('worker-new', 60_000);
    expect(newLease).not.toBeNull();
    expect(await repository.renewLease(oldLease, 60_000)).toBe(false);
    expect(await repository.markDispatchStarted(oldLease)).toBe(false);
    expect(
      await repository.finalizeTransportFailure(oldLease, 'failed', 'STALE'),
    ).toBe(false);
    expect(newLease?.requestId).not.toBe(oldLease.requestId);
  });

  it('rejects mutation or clearing of a committed dispatch marker', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'marker-worker');
    expect(await repository.markDispatchStarted(lease)).toBe(true);
    await expect(
      prisma.keHoachAttempt.update({
        where: { requestId: lease.requestId },
        data: { dispatchStartedAt: null },
      }),
    ).rejects.toThrow(/dispatch marker is immutable/i);
  });

  it('rolls back all dispatch transition writes when the lease guard rejects the marker', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'rollback-marker-worker');
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          UPDATE ke_hoach
          SET lease_expires_at = clock_timestamp() - INTERVAL '1 second'
          WHERE id = ${planId}::uuid
        `;
        await tx.$executeRaw`
          UPDATE ke_hoach_attempt
          SET dispatch_started_at = clock_timestamp()
          WHERE request_id = ${lease.requestId}::uuid
        `;
      }),
    ).rejects.toThrow(/active unexpired lease/i);
    const plan = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: lease.requestId },
    });
    expect(plan.leaseExpiresAt!.getTime()).toBeGreaterThan(Date.now());
    expect(attempt.dispatchStartedAt).toBeNull();
  });

  it('does not dispatch a second solve after restart while the first HTTP call is ambiguous', async () => {
    const planId = await reserveAndTrack();
    let solveRequest!: F5HttpRequest;
    let resolveSolve!: (value: F5SolveResult) => void;
    let signalStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    const solve = jest.fn(
      (request: F5HttpRequest) =>
        new Promise<F5SolveResult>((resolve) => {
          solveRequest = request;
          resolveSolve = resolve;
          signalStarted();
        }),
    );
    const config = new ConfigService({
      PLANNING_WORKER_ENABLED: true,
      OPTIMIZER_INTEGRATION_VERIFIED: true,
      PLANNING_WORKER_ID: 'crash-window-worker',
      PLANNING_WORKER_LEASE_MS: 90_000,
      PLANNING_WORKER_POLL_INTERVAL_MS: 1_000,
      PLANNING_SOLVER_TIME_BUDGET_S: 45,
    });
    const worker = new PlanningWorker(config, repository, { solve } as never);
    const firstRun = worker.runOnce();
    await started;
    await expireLease(planId);
    await expect(repository.claimNext('recovery-worker', 60_000)).resolves.toBe(
      null,
    );
    expect(solve).toHaveBeenCalledTimes(1);
    resolveSolve({
      requestId: solveRequest.request_id,
      planId: solveRequest.plan_id,
      idempotencyKey: solveRequest.idempotency_key,
      inputSha256: sha256(canonicalize(solveRequest.f5_input)!),
      contractVersion: 'planning-optimizer-http.v1',
      inputSchemaVersion: 'f5-offline.1',
      solverVersion: 'TEST_FIXTURE_ONLY',
      solveStatus: 'INFEASIBLE',
      planStatus: 'infeasible',
      assignments: [],
      openedTripCosts: [],
      metrics: null,
      diagnostics: [],
    });
    await firstRun;
    expect(solve).toHaveBeenCalledTimes(1);
    expect(
      await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }),
    ).toMatchObject({ status: 'failed', attemptCount: 1 });
  });

  it.each([
    [
      'missing provenance',
      (snapshot: Record<string, unknown>) => delete snapshot.sourceLineage,
      false,
    ],
    [
      'missing research approval',
      (snapshot: Record<string, unknown>) => delete snapshot.researchApproval,
      false,
    ],
    [
      'missing prechecks',
      (snapshot: Record<string, unknown>) => delete snapshot.prechecks,
      false,
    ],
    [
      'invalid UUID binding',
      (snapshot: Record<string, unknown>) => {
        const bindings = snapshot.uuidBindings as {
          shipments: Record<string, string>;
        };
        bindings.shipments[Object.keys(bindings.shipments)[0]] = 'invalid';
      },
      false,
    ],
    [
      'unbound F5 external ID',
      (snapshot: Record<string, unknown>) => {
        const bindings = snapshot.uuidBindings as {
          shipments: Record<string, string>;
        };
        bindings.shipments.UNKNOWN_SHIPMENT = randomUUID();
      },
      false,
    ],
    [
      'fractional emission cap',
      (snapshot: Record<string, unknown>) => {
        (snapshot.request as Record<string, unknown>).emissionLimitKg =
          '3024.5';
      },
      true,
    ],
    [
      'F5 request constraint mismatch',
      (snapshot: Record<string, unknown>) => {
        const f5Input = snapshot.f5Input as {
          model: { beta_bps: number };
        };
        f5Input.model.beta_bps += 1;
      },
      false,
    ],
    [
      'out-of-range F5 bps value',
      (snapshot: Record<string, unknown>) => {
        const f5Input = snapshot.f5Input as {
          model: { beta_bps: number };
        };
        f5Input.model.beta_bps = 10_001;
      },
      false,
    ],
  ])('rejects %s before inserting a plan', async (_label, mutate, updateFp) => {
    const input = reservation();
    const prepared = resealSnapshot(input.prepared, mutate, updateFp);
    const invalid = { ...input, prepared };
    createdIdempotencyKeys.add(invalid.idempotencyKey);
    await expect(repository.reserve(invalid)).rejects.toThrow();
    expect(
      await prisma.keHoach.count({
        where: {
          idempotencyScope: invalid.idempotencyScope,
          idempotencyKeySha256: sha256(invalid.idempotencyKey),
        },
      }),
    ).toBe(0);
  });

  it('rejects a direct repository bypass that supplies raw rather than prepared input', async () => {
    const input = reservation();
    const direct = {
      idempotencyScope: input.idempotencyScope,
      idempotencyKey: input.idempotencyKey,
      snapshot: input.prepared.snapshot,
    } as unknown as PlanningReservationInput;
    createdIdempotencyKeys.add(input.idempotencyKey);
    await expect(repository.reserve(direct)).rejects.toThrow(
      /prepared planning snapshot/i,
    );
    expect(
      await prisma.keHoach.count({
        where: {
          idempotencyScope: input.idempotencyScope,
          idempotencyKeySha256: sha256(input.idempotencyKey),
        },
      }),
    ).toBe(0);
  });

  it('replays identical prepared requests and conflicts on changed request fingerprints', async () => {
    const input = reservation();
    const first = await repository.reserve(input);
    expect(first.kind).toBe('created');
    if (first.kind !== 'created') return;
    createdPlanIds.add(first.planId);
    createdIdempotencyKeys.add(input.idempotencyKey);
    expect(await repository.reserve(input)).toEqual({
      kind: 'replay',
      planId: first.planId,
      status: 'queued',
    });
    const changed = reservation(
      input.idempotencyKey,
      '2026-11-27T05:00:00.000Z',
    );
    expect(await repository.reserve(changed)).toEqual({ kind: 'conflict' });
    expect(
      await prisma.keHoach.count({
        where: {
          idempotencyScope: input.idempotencyScope,
          idempotencyKeySha256: sha256(input.idempotencyKey),
        },
      }),
    ).toBe(1);
  });

  it('serializes concurrent duplicate reservations through the unique database key', async () => {
    const input = reservation();
    createdIdempotencyKeys.add(input.idempotencyKey);
    const results = await Promise.all([
      repository.reserve(input),
      repository.reserve(input),
    ]);
    results.forEach((result) => {
      if (result.kind === 'created' || result.kind === 'replay')
        createdPlanIds.add(result.planId);
    });
    expect(results.filter((result) => result.kind === 'created')).toHaveLength(
      1,
    );
    expect(results.filter((result) => result.kind === 'replay')).toHaveLength(
      1,
    );
    expect(
      await prisma.keHoach.count({
        where: {
          idempotencyScope: input.idempotencyScope,
          idempotencyKeySha256: sha256(input.idempotencyKey),
        },
      }),
    ).toBe(1);
  });

  it('allows only one concurrent worker claim and records one attempt', async () => {
    const planId = await reserveAndTrack();
    const claims = await Promise.all([
      repository.claim(planId, 'worker-a', 60_000),
      repository.claim(planId, 'worker-b', 60_000),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(
      (await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }))
        .attemptCount,
    ).toBe(1);
    expect(
      await prisma.keHoachAttempt.count({
        where: { planId, status: 'running' },
      }),
    ).toBe(1);
  });

  it('renews a valid lease from PostgreSQL time and synchronizes the attempt', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'worker-renew', 30_000);
    expect(await repository.renewLease(lease, 60_000)).toBe(true);
    const plan = await prisma.keHoach.findUniqueOrThrow({
      where: { id: planId },
    });
    const attempt = await prisma.keHoachAttempt.findUniqueOrThrow({
      where: { requestId: lease.requestId },
    });
    expect(plan.leaseExpiresAt!.getTime()).toBeGreaterThan(
      lease.expiresAt.getTime(),
    );
    expect(attempt.leaseExpiresAt).toEqual(plan.leaseExpiresAt);
  });

  it('rejects renewal and finalization after database-time lease expiry', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'worker-expired');
    await expireLease(planId);
    expect(await repository.renewLease(lease, 60_000)).toBe(false);
    expect(
      await repository.finalizeSolverResult(lease, infeasibleResult(lease)),
    ).toBe(false);
    expect(
      await repository.finalizeTransportFailure(lease, 'failed', 'EXPIRED'),
    ).toBe(false);
  });

  it('ignores a historical timestamp passed by a legacy caller when finalizing', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'worker-expired');
    await expireLease(planId);
    const legacyFinalize = repository.finalizeSolverResult.bind(repository) as (
      lease: PlanningLease,
      result: F5SolveResult,
      historicalTimestamp: Date,
    ) => Promise<boolean>;
    expect(
      await legacyFinalize(
        lease,
        infeasibleResult(lease),
        new Date('2000-01-01T00:00:00.000Z'),
      ),
    ).toBe(false);
  });

  it('reclaims an expired lease and permanently fences the old worker', async () => {
    const planId = await reserveAndTrack();
    const oldLease = await claim(planId, 'worker-old');
    await expireLease(planId);
    expect(await repository.renewLease(oldLease, 60_000)).toBe(false);
    const newLease = await claim(planId, 'worker-new');
    expect(newLease.attemptNumber).toBe(oldLease.attemptNumber + 1);
    expect(newLease.requestId).not.toBe(oldLease.requestId);
    expect(newLease.idempotencyKey).not.toBe(oldLease.idempotencyKey);
    expect(
      await repository.finalizeTransportFailure(oldLease, 'failed', 'STALE'),
    ).toBe(false);
    expect(
      await prisma.keHoachAttempt.findUniqueOrThrow({
        where: { requestId: oldLease.requestId },
      }),
    ).toMatchObject({
      status: 'abandoned',
      errorCode: 'LEASE_EXPIRED_BEFORE_DISPATCH',
    });
  });

  it('does not reclaim legacy running rows without lease metadata or finalized plans', async () => {
    const planId = await reserveAndTrack();
    const lease = await claim(planId, 'worker-a');
    expect(
      await repository.finalizeTransportFailure(lease, 'failed', 'STOPPED'),
    ).toBe(true);
    expect(await repository.claim(planId, 'worker-b', 60_000)).toBeNull();
  });

  it('keeps input snapshot and inputSnapshotSha256 immutable', async () => {
    const planId = await reserveAndTrack();
    await expect(
      prisma.keHoach.update({
        where: { id: planId },
        data: { inputSnapshot: { replaced: true } },
      }),
    ).rejects.toThrow(/immutable/i);
    await expect(
      prisma.keHoach.update({
        where: { id: planId },
        data: { inputSnapshotSha256: 'f'.repeat(64) },
      }),
    ).rejects.toThrow(/immutable/i);
  });

  it('atomically finalizes all test-only assignments once without duplicating rows', async () => {
    const input = reservation();
    const planId = await reserveAndTrack(input);
    const shipmentIds = Object.values(
      input.prepared.snapshot.uuidBindings.shipments,
    );
    await insertShipmentRows(shipmentIds);
    const lease = await claim(planId, 'worker-a');
    expect(await repository.markDispatchStarted(lease)).toBe(true);
    const result = feasibleResult(lease, input);
    expect(await repository.finalizeSolverResult(lease, result)).toBe(true);
    expect(await repository.finalizeSolverResult(lease, result)).toBe(false);
    expect(
      await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }),
    ).toMatchObject({ status: 'succeeded', leaseOwner: null });
    expect(await prisma.keHoachAttempt.count({ where: { planId } })).toBe(1);
    expect(await prisma.phanBo.count({ where: { planId } })).toBe(
      shipmentIds.length,
    );
  });

  it('rolls plan finalization and allocation writes back together on a foreign-key failure', async () => {
    const input = reservation();
    const planId = await reserveAndTrack(input);
    const lease = await claim(planId, 'worker-a');
    expect(await repository.markDispatchStarted(lease)).toBe(true);
    const shipmentId = Object.values(
      input.prepared.snapshot.uuidBindings.shipments,
    )[0];
    const f5Input = input.prepared.snapshot.f5Input;
    const result: F5SolveResult = {
      requestId: randomUUID(),
      planId,
      idempotencyKey: lease.idempotencyKey,
      inputSha256: sha256(canonicalize(f5Input)!),
      contractVersion: 'planning-optimizer-http.v1',
      inputSchemaVersion: 'f5-offline.1',
      solverVersion: 'TEST_FIXTURE_ONLY',
      solveStatus: 'OPTIMAL',
      planStatus: 'succeeded',
      assignments: [
        {
          shipmentId,
          assignmentMode: 'truck',
          tripId: null,
          assignmentCostVnd: '0',
          co2eKg: '0',
          missProbability: null,
        },
      ],
      openedTripCosts: [],
      metrics: { totalCostVnd: '0', totalCo2eKg: '0' },
      diagnostics: [],
    };

    await expect(
      repository.finalizeSolverResult(lease, result),
    ).rejects.toThrow();
    expect(await prisma.phanBo.count({ where: { planId } })).toBe(0);
    expect(
      await prisma.keHoach.findUniqueOrThrow({ where: { id: planId } }),
    ).toMatchObject({
      status: 'running',
      finalizedAt: null,
      activeRequestId: lease.requestId,
    });
    expect(
      await prisma.keHoachAttempt.count({
        where: { planId, status: 'running' },
      }),
    ).toBe(1);
  });
});
