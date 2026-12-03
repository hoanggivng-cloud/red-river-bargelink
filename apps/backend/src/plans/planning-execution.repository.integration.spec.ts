import { createHash, randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import canonicalize from 'canonicalize';
import { PrismaClient } from '../generated/prisma/client';
import type { F5SolveResult } from '../integrations/f5-http.adapter';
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
const migrationName = '20261203000000_planning_durable_execution_v1';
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
    hasFullShipmentSchema = shipmentSchema[0]?.count === 3n;
    if (
      columns[0]?.count !== 9n ||
      triggers[0]?.count !== 1n ||
      indexes[0]?.count !== 2n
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
    ).toMatchObject({ status: 'abandoned', errorCode: 'LEASE_EXPIRED' });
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
