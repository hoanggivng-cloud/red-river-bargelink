import { ConflictException, Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import canonicalize from 'canonicalize';
import { Prisma } from '../generated/prisma/client';
import type {
  F5SolveResult,
  F5MappedAssignment,
} from '../integrations/f5-http.adapter';
import {
  validateF5InputBoundary,
  type F5BoundaryContext,
} from './f5-input-boundary';
import { parseExactVnd, type ExactVnd } from './planning-primitives';
import {
  assertPlanningSnapshotJsonCompatible,
  computePlanningRequestFingerprint,
  type PlanningInputSnapshotV1,
  type PlanningPreparationResult,
} from './planning-preparation';
import { PrismaService } from '../prisma/prisma.service';

const SHA256_PATTERN = /^[a-f0-9]{64}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_DECIMAL_18_0 = 999_999_999_999_999_999n;
const MAX_DECIMAL_18_3_INTEGER = 999_999_999_999_999n;
const AMBIGUOUS_EXECUTION_DIAGNOSTIC = {
  code: 'EXECUTION_OUTCOME_UNKNOWN',
  message:
    'Optimizer dispatch may have started; automatic redispatch was suppressed.',
} as const;

export interface PlanningReservationInput {
  idempotencyScope: string;
  idempotencyKey: string;
  prepared: PlanningPreparationResult;
}

export type PlanningReservationResult =
  | { kind: 'created'; planId: string; inputSnapshotSha256: string }
  | { kind: 'replay'; planId: string; status: string }
  | { kind: 'conflict' };

export interface PlanningLease {
  planId: string;
  workerId: string;
  requestId: string;
  idempotencyKey: string;
  attemptNumber: number;
  expiresAt: Date;
}

export interface PlanningDispatchSnapshot {
  inputSnapshot: Prisma.JsonValue;
  inputSnapshotSha256: string;
}

interface SnapshotBindings {
  f5Input: { contract_version?: unknown };
  uuidBindings: {
    shipments: Record<string, string>;
    trips: Record<string, string>;
  };
}

interface ValidatedReservation {
  idempotencyKeySha256: string;
  requestFingerprint: string;
  snapshotSha256: string;
  snapshotJson: string;
  snapshot: PlanningInputSnapshotV1;
}

function hash(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function canonicalJson(value: unknown, field: string): string {
  const result = canonicalize(value);
  if (result === undefined)
    throw new TypeError(`${field} must be a canonical JSON value.`);
  return result;
}

function snapshotHash(snapshot: unknown): string {
  return hash(canonicalJson(snapshot, 'inputSnapshot'));
}

function idempotencyKeyHash(key: string): string {
  return hash(key);
}

function assertSha256(value: unknown, field: string): asserts value is string {
  if (typeof value !== 'string' || !SHA256_PATTERN.test(value))
    throw new TypeError(`${field} must be lowercase SHA-256 hex.`);
}

function assertLease(lease: PlanningLease): void {
  if (
    !UUID_PATTERN.test(lease.planId) ||
    !UUID_PATTERN.test(lease.requestId) ||
    !Number.isSafeInteger(lease.attemptNumber) ||
    lease.attemptNumber < 1 ||
    typeof lease.workerId !== 'string' ||
    lease.workerId.trim().length === 0 ||
    lease.workerId.length > 128 ||
    !Number.isFinite(lease.expiresAt.getTime())
  )
    throw new TypeError('Planning lease metadata is invalid.');
}

function assertLeaseDuration(durationMs: number): void {
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0)
    throw new TypeError(
      'Lease duration must be a positive safe integer in ms.',
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sameSortedIds(left: unknown, right: string[]): boolean {
  if (
    !Array.isArray(left) ||
    left.some((value) => typeof value !== 'string' || !UUID_PATTERN.test(value))
  )
    return false;
  const normalized = (left as string[]).map((value) => value.toLowerCase());
  return (
    new Set(normalized).size === normalized.length &&
    canonicalJson([...normalized].sort(), 'request UUIDs') ===
      canonicalJson(
        right.map((value) => value.toLowerCase()).sort(),
        'snapshot UUID bindings',
      )
  );
}

function assertReservation(
  input: PlanningReservationInput,
): ValidatedReservation {
  if (
    typeof input.idempotencyScope !== 'string' ||
    input.idempotencyScope.trim().length === 0 ||
    input.idempotencyScope.length > 128
  )
    throw new TypeError('idempotencyScope must contain 1..128 characters.');
  if (
    typeof input.idempotencyKey !== 'string' ||
    input.idempotencyKey.length === 0 ||
    input.idempotencyKey.trim() !== input.idempotencyKey ||
    input.idempotencyKey.length > 255 ||
    [...input.idempotencyKey].some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127;
    })
  )
    throw new TypeError('idempotencyKey must be a non-empty safe string.');
  if (!isRecord(input.prepared) || !isRecord(input.prepared.snapshot))
    throw new TypeError('A prepared planning snapshot is required.');
  try {
    assertPlanningSnapshotJsonCompatible(input.prepared.snapshot);
  } catch {
    throw new TypeError('Prepared planning snapshot must contain plain JSON.');
  }
  const snapshotJson = canonicalJson(input.prepared.snapshot, 'inputSnapshot');
  const snapshotValue = JSON.parse(snapshotJson) as Record<string, unknown>;
  const snapshotSha256 = hash(snapshotJson);
  const requestFingerprint = snapshotValue.requestFingerprint;
  assertSha256(input.prepared.snapshotSha256, 'prepared.snapshotSha256');
  assertSha256(
    input.prepared.requestFingerprint,
    'prepared.requestFingerprint',
  );
  assertSha256(requestFingerprint, 'snapshot.requestFingerprint');
  if (
    input.prepared.snapshotJson !== snapshotJson ||
    input.prepared.snapshotSha256 !== snapshotSha256 ||
    input.prepared.requestFingerprint !== requestFingerprint ||
    snapshotValue.snapshotVersion !== 'planning-input-snapshot.v1' ||
    snapshotValue.f5InputSchemaVersion !== 'f5-offline.1' ||
    !isRecord(snapshotValue.request)
  )
    throw new TypeError(
      'Prepared snapshot structure, canonical JSON and hashes must match.',
    );
  const snapshotRequest = snapshotValue.request;
  const snapshotFields = [
    'snapshotVersion',
    'capturedAt',
    'requestFingerprint',
    'request',
    'f5InputSchemaVersion',
    'f5Input',
    'uuidBindings',
    'researchApproval',
    'sourceLineage',
    'prechecks',
    'containerLoads',
  ];
  if (
    Object.keys(snapshotValue).length !== snapshotFields.length ||
    snapshotFields.some((field) => !Object.hasOwn(snapshotValue, field)) ||
    typeof snapshotValue.capturedAt !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(
      snapshotValue.capturedAt,
    ) ||
    !Number.isFinite(Date.parse(snapshotValue.capturedAt))
  )
    throw new TypeError(
      'Prepared planning snapshot has missing or extra fields.',
    );
  const requestFields = [
    'shipmentIds',
    'bargeTripIds',
    'objectiveMode',
    'riskBeta',
    'emissionLimitKg',
    'maxCharteredTrips',
    'randomSeed',
    'windowStart',
    'windowEnd',
    'basedOnPlanId',
  ];
  if (
    Object.keys(snapshotRequest).length !== requestFields.length ||
    requestFields.some((field) => !Object.hasOwn(snapshotRequest, field))
  )
    throw new TypeError(
      'Snapshot request contains missing or unsupported fields.',
    );
  if (
    computePlanningRequestFingerprint(
      snapshotRequest as PlanningInputSnapshotV1['request'],
    ) !== requestFingerprint
  )
    throw new TypeError(
      'requestFingerprint must be the hash of the canonical snapshot request.',
    );

  const bindings = snapshotValue.uuidBindings;
  const f5Input = snapshotValue.f5Input;
  if (
    !isRecord(bindings) ||
    !isRecord(bindings.shipments) ||
    !isRecord(bindings.trips) ||
    !isRecord(f5Input) ||
    !isRecord(snapshotValue.researchApproval) ||
    !isRecord(snapshotValue.sourceLineage) ||
    !isRecord(snapshotValue.prechecks) ||
    !isRecord(snapshotValue.containerLoads)
  )
    throw new TypeError(
      'Prepared snapshot is missing bindings, approval, lineage, prechecks or loads.',
    );
  const shipmentBindings = bindings.shipments as Record<string, string>;
  const tripBindings = bindings.trips as Record<string, string>;
  if (
    Object.values(shipmentBindings).some(
      (value) => typeof value !== 'string' || !UUID_PATTERN.test(value),
    ) ||
    Object.values(tripBindings).some(
      (value) => typeof value !== 'string' || !UUID_PATTERN.test(value),
    ) ||
    !sameSortedIds(
      snapshotRequest.shipmentIds,
      Object.values(shipmentBindings),
    ) ||
    !sameSortedIds(snapshotRequest.bargeTripIds, Object.values(tripBindings))
  )
    throw new TypeError(
      'Request UUIDs must exactly match unique F5 external ID bindings.',
    );

  const boundaryContext: F5BoundaryContext = {
    usage: 'research',
    inputSource: 'planning-request',
    researchApproval:
      snapshotValue.researchApproval as F5BoundaryContext['researchApproval'],
    sourceLineage:
      snapshotValue.sourceLineage as F5BoundaryContext['sourceLineage'],
    prechecks: snapshotValue.prechecks as F5BoundaryContext['prechecks'],
    uuidBindings:
      snapshotValue.uuidBindings as F5BoundaryContext['uuidBindings'],
  };
  let boundaryResult;
  try {
    boundaryResult = validateF5InputBoundary(f5Input, boundaryContext);
  } catch {
    throw new TypeError('Prepared F5 boundary evidence is malformed.');
  }
  if (!boundaryResult.valid)
    throw new TypeError(
      `Prepared F5 input failed boundary validation: ${boundaryResult.errors.join(' ')}`,
    );
  if (
    canonicalJson(boundaryResult.containerLoads, 'containerLoads') !==
    canonicalJson(snapshotValue.containerLoads, 'snapshot.containerLoads')
  )
    throw new TypeError('Prepared container loads do not match F5 input.');

  const snapshot = snapshotValue as unknown as PlanningInputSnapshotV1;
  const request = snapshot.request;
  if (
    request.objectiveMode !== 'cheapest' ||
    request.emissionLimitKg === null ||
    !/^(0|[1-9]\d*)$/.test(request.emissionLimitKg) ||
    !Number.isSafeInteger(request.maxCharteredTrips) ||
    request.maxCharteredTrips < 0 ||
    !/^(0|[1-9]\d*)$/.test(request.randomSeed) ||
    BigInt(request.randomSeed) > 2_147_483_647n ||
    request.basedOnPlanId !== null ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(request.windowStart) ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(request.windowEnd) ||
    request.windowEnd <= request.windowStart
  )
    throw new TypeError('Prepared planning request constraints are invalid.');
  let databaseRiskBeta: Prisma.Decimal;
  let databaseEmissionCap: Prisma.Decimal;
  try {
    databaseRiskBeta = new Prisma.Decimal(request.riskBeta);
    databaseEmissionCap = new Prisma.Decimal(request.emissionLimitKg);
  } catch {
    throw new TypeError(
      'Persisted decimal fields must be exact decimal strings.',
    );
  }
  if (
    !databaseRiskBeta.eq(databaseRiskBeta.toFixed(4)) ||
    databaseRiskBeta.isNegative() ||
    databaseRiskBeta.greaterThan(1) ||
    !databaseEmissionCap.isInteger() ||
    databaseEmissionCap.isNegative() ||
    !databaseEmissionCap.eq(databaseEmissionCap.toFixed(3)) ||
    databaseEmissionCap.greaterThan('999999999999999.999')
  )
    throw new TypeError(
      'Prepared numeric values must fit exact F5 and database constraints.',
    );
  const f5Model = f5Input.model;
  const betaBps = databaseRiskBeta.mul(10_000);
  const emissionCap = BigInt(request.emissionLimitKg);
  if (
    f5Input.contract_version !== 'f5-offline.1' ||
    f5Input.data_status !== 'synthetic' ||
    f5Input.seed !== Number(request.randomSeed) ||
    !isRecord(f5Model) ||
    !betaBps.isInteger() ||
    f5Model.beta_bps !== Number(betaBps.toString()) ||
    BigInt(f5Model.emission_cap_kgco2e as number) !== emissionCap ||
    f5Model.max_chartered_trips !== request.maxCharteredTrips ||
    snapshot.researchApproval.status !== 'APPROVED_RESEARCH_ONLY' ||
    snapshot.researchApproval.scenarioId !== f5Input.scenario_id ||
    !snapshot.researchApproval.decisionId.trim()
  )
    throw new TypeError(
      'Prepared F5 constraints or synthetic research approval are inconsistent.',
    );
  const windowStart = new Date(request.windowStart);
  const windowEnd = new Date(request.windowEnd);
  if (
    !Number.isFinite(windowStart.getTime()) ||
    !Number.isFinite(windowEnd.getTime()) ||
    windowStart.toISOString() !== request.windowStart ||
    windowEnd.toISOString() !== request.windowEnd
  )
    throw new TypeError(
      'Prepared planning windows must be valid canonical UTC.',
    );
  return {
    idempotencyKeySha256: idempotencyKeyHash(input.idempotencyKey),
    requestFingerprint,
    snapshotSha256,
    snapshotJson,
    snapshot,
  };
}

function decimalFromExactVnd(value: string): Prisma.Decimal | null {
  let parsed: ExactVnd;
  try {
    parsed = parseExactVnd(value);
  } catch {
    throw new TypeError('Validated F5 VND value is not exact.');
  }
  if (
    parsed.denominator !== 1n ||
    parsed.numerator < 0n ||
    parsed.numerator > MAX_DECIMAL_18_0
  )
    return null;
  return new Prisma.Decimal(parsed.numerator.toString());
}

function decimalFromFixedScale(
  value: string,
  scale: number,
  maxInteger: bigint,
  maxFraction: bigint,
): Prisma.Decimal | null {
  let decimalValue = value;
  if (value.includes('/')) {
    let exact: ExactVnd;
    try {
      exact = parseExactVnd(value);
    } catch {
      throw new TypeError('Validated F5 decimal is malformed.');
    }
    const scaleFactor = 10n ** BigInt(scale);
    const scaledNumerator = exact.numerator * scaleFactor;
    if (scaledNumerator % exact.denominator !== 0n) return null;
    const scaledValue = scaledNumerator / exact.denominator;
    const integer = scaledValue / scaleFactor;
    const fraction = (scaledValue % scaleFactor)
      .toString()
      .padStart(scale, '0')
      .replace(/0+$/, '');
    decimalValue = fraction ? `${integer}.${fraction}` : integer.toString();
  }
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(decimalValue);
  if (!match) throw new TypeError('Validated F5 decimal is malformed.');
  const fraction = match[2] ?? '';
  if (fraction.length > scale) return null;
  const integer = BigInt(match[1]);
  if (
    integer > maxInteger ||
    (integer === maxInteger && BigInt(fraction || '0') > maxFraction)
  )
    return null;
  return new Prisma.Decimal(decimalValue);
}

function assignmentsFromSnapshot(snapshot: unknown): SnapshotBindings | null {
  if (
    typeof snapshot !== 'object' ||
    snapshot === null ||
    Array.isArray(snapshot)
  )
    return null;
  const value = snapshot as Record<string, unknown>;
  const bindings = value.uuidBindings as
    SnapshotBindings['uuidBindings'] | undefined;
  if (
    !bindings ||
    !bindings.shipments ||
    !bindings.trips ||
    typeof bindings.shipments !== 'object' ||
    typeof bindings.trips !== 'object' ||
    !value.f5Input ||
    typeof value.f5Input !== 'object'
  )
    return null;
  return value as unknown as SnapshotBindings;
}

function validateResult(
  result: F5SolveResult,
  plan: {
    id: string;
    activeRequestId: string | null;
    inputSnapshot: Prisma.JsonValue;
    inputSnapshotSha256: string | null;
  },
): void {
  const snapshot = assignmentsFromSnapshot(plan.inputSnapshot);
  if (!snapshot)
    throw new TypeError(
      'Stored input snapshot has no verifiable UUID bindings.',
    );
  if (
    !plan.inputSnapshotSha256 ||
    snapshotHash(plan.inputSnapshot) !== plan.inputSnapshotSha256
  )
    throw new TypeError(
      'Stored input snapshot hash does not match its contents.',
    );
  if (
    result.planId !== plan.id ||
    !UUID_PATTERN.test(result.requestId) ||
    result.contractVersion !== 'planning-optimizer-http.v1' ||
    result.inputSchemaVersion !== 'f5-offline.1' ||
    result.inputSha256 !== hash(canonicalJson(snapshot.f5Input, 'f5Input'))
  )
    throw new TypeError(
      'F5 result does not match the plan or frozen input snapshot.',
    );
  const expectedStatus = {
    OPTIMAL: 'succeeded',
    FEASIBLE: 'feasible',
    INFEASIBLE: 'infeasible',
    TIMEOUT: 'timed_out',
  }[result.solveStatus];
  if (result.planStatus !== expectedStatus || !result.solverVersion.trim())
    throw new TypeError('F5 result status or solver version is inconsistent.');

  const shipmentIds = Object.values(snapshot.uuidBindings.shipments);
  const tripIds = new Set(Object.values(snapshot.uuidBindings.trips));
  if (
    shipmentIds.some((id) => !UUID_PATTERN.test(id)) ||
    tripIds.size !== Object.keys(snapshot.uuidBindings.trips).length ||
    [...tripIds].some((id) => !UUID_PATTERN.test(id))
  )
    throw new TypeError(
      'Stored snapshot UUID bindings are invalid or duplicated.',
    );
  const seen = new Set<string>();
  for (const assignment of result.assignments) {
    validateAssignment(assignment, shipmentIds, tripIds);
    if (seen.has(assignment.shipmentId))
      throw new TypeError('F5 result contains duplicate shipment assignments.');
    seen.add(assignment.shipmentId);
  }
  if (result.solveStatus === 'OPTIMAL' || result.solveStatus === 'FEASIBLE') {
    if (
      seen.size !== shipmentIds.length ||
      shipmentIds.some((id) => !seen.has(id))
    )
      throw new TypeError(
        'Feasible F5 result must assign every shipment once.',
      );
    if (!result.metrics)
      throw new TypeError('Feasible F5 result requires metrics.');
  } else if (result.assignments.length !== 0 || result.metrics !== null) {
    throw new TypeError(
      'Infeasible/timeout result cannot contain assignments or metrics.',
    );
  }
  const openedTrips = new Set<string>();
  for (const opened of result.openedTripCosts) {
    if (!tripIds.has(opened.tripId) || openedTrips.has(opened.tripId))
      throw new TypeError(
        'F5 result contains an invalid or duplicate opened trip.',
      );
    openedTrips.add(opened.tripId);
  }
}

function validateAssignment(
  assignment: F5MappedAssignment,
  shipmentIds: string[],
  tripIds: Set<string>,
): void {
  if (!shipmentIds.includes(assignment.shipmentId))
    throw new TypeError('F5 result references an unknown shipment UUID.');
  if (assignment.assignmentMode === 'truck') {
    if (assignment.tripId !== null || assignment.missProbability !== null)
      throw new TypeError(
        'Truck assignments must not bind a trip or probability.',
      );
  } else if (
    assignment.assignmentMode !== 'barge' ||
    !assignment.tripId ||
    !tripIds.has(assignment.tripId) ||
    assignment.missProbability === null
  ) {
    throw new TypeError(
      'Barge assignment has an invalid trip/probability binding.',
    );
  }
}

@Injectable()
export class PlanningExecutionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async claimNext(
    workerId: string,
    leaseDurationMs: number,
  ): Promise<PlanningLease | null> {
    if (
      typeof workerId !== 'string' ||
      workerId.trim().length === 0 ||
      workerId.trim() !== workerId ||
      workerId.length > 128
    )
      throw new TypeError('workerId must contain 1..128 characters.');
    assertLeaseDuration(leaseDurationMs);

    return this.prisma.$transaction(async (tx) => {
      await this.finalizeAmbiguousAttempts(tx);
      const candidates = await tx.$queryRaw<
        Array<{ id: string; previous_request_id: string | null }>
      >`
        SELECT p.id::text, p.active_request_id::text AS previous_request_id
        FROM ke_hoach p
        WHERE (
          p.trang_thai = 'queued'
          AND p.lease_owner IS NULL
          AND p.finalized_at IS NULL
          AND p.idempotency_scope IS NOT NULL
          AND p.request_fingerprint IS NOT NULL
          AND p.snapshot_dau_vao_sha256 ~ '^[a-f0-9]{64}$'
        ) OR (
          p.trang_thai = 'running'
          AND p.lease_owner IS NOT NULL
          AND p.lease_expires_at <= clock_timestamp()
          AND EXISTS (
            SELECT 1
            FROM ke_hoach_attempt a
            WHERE a.ke_hoach_id = p.id
              AND a.request_id = p.active_request_id
              AND a.worker_id = p.lease_owner
              AND a.trang_thai = 'running'
              AND a.dispatch_started_at IS NULL
          )
        )
        ORDER BY p.tao_luc, p.id
        LIMIT 1
        FOR UPDATE OF p SKIP LOCKED
      `;
      if (candidates.length !== 1) return null;
      const planId = candidates[0].id;
      const previousRequestId = candidates[0].previous_request_id;
      const requestId = randomUUID();
      const claimed = await tx.$queryRaw<
        Array<{ attempt_count: number; lease_expires_at: Date }>
      >`
        UPDATE ke_hoach
        SET trang_thai = 'running',
            lease_owner = ${workerId},
            lease_expires_at = clock_timestamp() + (${leaseDurationMs} * INTERVAL '1 millisecond'),
            active_request_id = ${requestId}::uuid,
            attempt_count = attempt_count + 1,
            cap_nhat_luc = clock_timestamp()
        WHERE id = ${planId}::uuid
          AND (
            (trang_thai = 'queued' AND lease_owner IS NULL)
            OR (
              trang_thai = 'running'
              AND lease_expires_at <= clock_timestamp()
              AND active_request_id IS NOT DISTINCT FROM ${previousRequestId}::uuid
              AND EXISTS (
                SELECT 1
                FROM ke_hoach_attempt a
                WHERE a.ke_hoach_id = ke_hoach.id
                  AND a.request_id = ke_hoach.active_request_id
                  AND a.worker_id = ke_hoach.lease_owner
                  AND a.trang_thai = 'running'
                  AND a.dispatch_started_at IS NULL
              )
            )
          )
        RETURNING attempt_count, lease_expires_at
      `;
      if (claimed.length !== 1) return null;
      const plan = claimed[0];
      if (previousRequestId !== null) {
        const abandoned = await tx.$executeRaw`
          UPDATE ke_hoach_attempt
          SET trang_thai = 'abandoned',
              ket_thuc_luc = clock_timestamp(),
              ma_loi = 'LEASE_EXPIRED_BEFORE_DISPATCH'
          WHERE ke_hoach_id = ${planId}::uuid
            AND request_id = ${previousRequestId}::uuid
            AND trang_thai = 'running'
            AND dispatch_started_at IS NULL
        `;
        if (abandoned !== 1)
          throw new ConflictException(
            'Undispatched expired planning attempt was not found.',
          );
      }
      await tx.keHoachAttempt.create({
        data: {
          planId,
          attemptNumber: plan.attempt_count,
          requestId,
          workerId,
          status: 'running',
          leaseExpiresAt: plan.lease_expires_at,
        },
      });
      return {
        planId,
        workerId,
        requestId,
        idempotencyKey: `plan-${planId}-attempt-${plan.attempt_count}`,
        attemptNumber: plan.attempt_count,
        expiresAt: plan.lease_expires_at,
      };
    });
  }

  private async finalizeAmbiguousAttempts(
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const diagnosticJson = canonicalJson(
      AMBIGUOUS_EXECUTION_DIAGNOSTIC,
      'ambiguousExecutionDiagnostic',
    );
    const diagnosticHash = hash(diagnosticJson);
    const ambiguous = await tx.$queryRaw<
      Array<{
        plan_id: string;
        active_request_id: string | null;
        attempt_id: string | null;
      }>
    >`
      SELECT p.id::text AS plan_id,
             p.active_request_id::text AS active_request_id,
             a.id::text AS attempt_id
      FROM ke_hoach p
      LEFT JOIN ke_hoach_attempt a
        ON a.ke_hoach_id = p.id
       AND a.request_id = p.active_request_id
              AND a.worker_id = p.lease_owner
       AND a.trang_thai = 'running'
      WHERE p.trang_thai = 'running'
        AND (
          p.lease_owner IS NULL
          OR (
            p.lease_expires_at <= clock_timestamp()
            AND (a.id IS NULL OR a.dispatch_started_at IS NOT NULL)
          )
        )
      ORDER BY p.tao_luc, p.id
      LIMIT 50
      FOR UPDATE OF p SKIP LOCKED
    `;

    for (const row of ambiguous) {
      const finalized = await tx.$queryRaw<Array<{ finalized_at: Date }>>`
        UPDATE ke_hoach
        SET trang_thai = 'failed',
            snapshot_dau_ra = ${diagnosticJson}::jsonb,
            tong_chi_phi_vnd = NULL,
            tong_co2e_kg = NULL,
            phien_ban_solver = NULL,
            finalized_at = clock_timestamp(),
            lease_owner = NULL,
            lease_expires_at = NULL,
            active_request_id = NULL,
            cap_nhat_luc = clock_timestamp()
        WHERE id = ${row.plan_id}::uuid
          AND trang_thai = 'running'
          AND (
            lease_owner IS NULL
            OR (
              lease_expires_at <= clock_timestamp()
              AND active_request_id IS NOT DISTINCT FROM ${row.active_request_id}::uuid
            )
          )
        RETURNING finalized_at
      `;
      if (finalized.length !== 1) continue;
      if (row.attempt_id !== null) {
        const attempt = await tx.keHoachAttempt.updateMany({
          where: { id: row.attempt_id, status: 'running' },
          data: {
            status: 'failed',
            finishedAt: finalized[0].finalized_at,
            errorCode: AMBIGUOUS_EXECUTION_DIAGNOSTIC.code,
            resultSnapshotSha256: diagnosticHash,
          },
        });
        if (attempt.count !== 1)
          throw new ConflictException(
            'Ambiguous planning attempt changed during recovery.',
          );
      }
    }
  }

  async markDispatchStarted(lease: PlanningLease): Promise<boolean> {
    assertLease(lease);
    const marked = await this.prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE ke_hoach_attempt a
      SET dispatch_started_at = clock_timestamp()
      FROM ke_hoach p
      WHERE a.ke_hoach_id = p.id
        AND a.ke_hoach_id = ${lease.planId}::uuid
        AND a.request_id = ${lease.requestId}::uuid
        AND a.worker_id = ${lease.workerId}
        AND a.trang_thai = 'running'
        AND a.dispatch_started_at IS NULL
        AND p.trang_thai = 'running'
        AND p.lease_owner = ${lease.workerId}
        AND p.active_request_id = ${lease.requestId}::uuid
        AND p.lease_expires_at > clock_timestamp()
        AND p.finalized_at IS NULL
      RETURNING a.id::text
    `;
    return marked.length === 1;
  }

  async loadSnapshotForLease(
    lease: PlanningLease,
  ): Promise<PlanningDispatchSnapshot | null> {
    assertLease(lease);
    const rows = await this.prisma.$queryRaw<
      Array<{
        input_snapshot: Prisma.JsonValue;
        input_snapshot_sha256: string | null;
      }>
    >`
      SELECT snapshot_dau_vao AS input_snapshot,
             snapshot_dau_vao_sha256 AS input_snapshot_sha256
      FROM ke_hoach
      WHERE id = ${lease.planId}::uuid
        AND trang_thai = 'running'
        AND lease_owner = ${lease.workerId}
        AND active_request_id = ${lease.requestId}::uuid
        AND lease_expires_at > clock_timestamp()
        AND finalized_at IS NULL
    `;
    if (rows.length !== 1) return null;
    const row = rows[0];
    if (
      typeof row.input_snapshot_sha256 !== 'string' ||
      snapshotHash(row.input_snapshot) !== row.input_snapshot_sha256
    )
      throw new TypeError('Stored planning snapshot failed integrity check.');
    return {
      inputSnapshot: row.input_snapshot,
      inputSnapshotSha256: row.input_snapshot_sha256,
    };
  }

  async reserve(
    input: PlanningReservationInput,
  ): Promise<PlanningReservationResult> {
    const values = assertReservation(input);
    try {
      const plan = await this.prisma.keHoach.create({
        data: {
          status: 'queued',
          objectiveMode: values.snapshot.request.objectiveMode,
          riskBeta: values.snapshot.request.riskBeta,
          emissionLimitKg: values.snapshot.request.emissionLimitKg,
          windowStart: new Date(values.snapshot.request.windowStart),
          windowEnd: new Date(values.snapshot.request.windowEnd),
          randomSeed: BigInt(values.snapshot.request.randomSeed),
          basedOnPlanId: values.snapshot.request.basedOnPlanId,
          inputSnapshot: JSON.parse(
            values.snapshotJson,
          ) as Prisma.InputJsonValue,
          inputSnapshotSha256: values.snapshotSha256,
          idempotencyScope: input.idempotencyScope,
          idempotencyKeySha256: values.idempotencyKeySha256,
          requestFingerprint: values.requestFingerprint,
        },
        select: { id: true },
      });
      return {
        kind: 'created',
        planId: plan.id,
        inputSnapshotSha256: values.snapshotSha256,
      };
    } catch (error) {
      if (
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== 'P2002'
      )
        throw error;
      const existing = await this.prisma.keHoach.findUnique({
        where: {
          idempotencyScope_idempotencyKeySha256: {
            idempotencyScope: input.idempotencyScope,
            idempotencyKeySha256: values.idempotencyKeySha256,
          },
        },
        select: { id: true, status: true, requestFingerprint: true },
      });
      if (!existing) throw error;
      if (existing.requestFingerprint !== values.requestFingerprint)
        return { kind: 'conflict' };
      return { kind: 'replay', planId: existing.id, status: existing.status };
    }
  }

  async claim(
    planId: string,
    workerId: string,
    leaseDurationMs: number,
  ): Promise<PlanningLease | null> {
    if (!UUID_PATTERN.test(planId))
      throw new TypeError('planId must be a UUID.');
    if (
      typeof workerId !== 'string' ||
      workerId.trim().length === 0 ||
      workerId.trim() !== workerId ||
      workerId.length > 128
    )
      throw new TypeError('workerId must contain 1..128 characters.');
    assertLeaseDuration(leaseDurationMs);

    return this.prisma.$transaction(async (tx) => {
      const requestId = randomUUID();
      const claimed = await tx.$queryRaw<
        Array<{ attempt_count: number; lease_expires_at: Date }>
      >`
        UPDATE ke_hoach
        SET trang_thai = 'running',
            lease_owner = ${workerId},
            lease_expires_at = clock_timestamp() + (${leaseDurationMs} * INTERVAL '1 millisecond'),
            active_request_id = ${requestId}::uuid,
            attempt_count = attempt_count + 1,
            cap_nhat_luc = clock_timestamp()
        WHERE id = ${planId}::uuid
          AND finalized_at IS NULL
          AND idempotency_scope IS NOT NULL
          AND request_fingerprint IS NOT NULL
          AND snapshot_dau_vao_sha256 ~ '^[a-f0-9]{64}$'
          AND (
            (trang_thai = 'queued' AND lease_owner IS NULL)
            OR (
              trang_thai = 'running'
              AND lease_expires_at <= clock_timestamp()
              AND EXISTS (
                SELECT 1
                FROM ke_hoach_attempt a
                WHERE a.ke_hoach_id = ke_hoach.id
                  AND a.request_id = ke_hoach.active_request_id
                  AND a.worker_id = ke_hoach.lease_owner
                  AND a.trang_thai = 'running'
                  AND a.dispatch_started_at IS NULL
              )
            )
          )
        RETURNING attempt_count, lease_expires_at
      `;
      if (claimed.length !== 1) return null;
      const plan = claimed[0];
      await tx.$executeRaw`
        UPDATE ke_hoach_attempt
        SET trang_thai = 'abandoned',
            ket_thuc_luc = clock_timestamp(),
            ma_loi = 'LEASE_EXPIRED_BEFORE_DISPATCH'
        WHERE ke_hoach_id = ${planId}::uuid AND trang_thai = 'running'
          AND dispatch_started_at IS NULL
      `;
      await tx.keHoachAttempt.create({
        data: {
          planId,
          attemptNumber: plan.attempt_count,
          requestId,
          workerId,
          status: 'running',
          leaseExpiresAt: plan.lease_expires_at,
        },
      });
      return {
        planId,
        workerId,
        requestId,
        idempotencyKey: `plan-${planId}-attempt-${plan.attempt_count}`,
        attemptNumber: plan.attempt_count,
        expiresAt: plan.lease_expires_at,
      };
    });
  }

  async renewLease(
    lease: PlanningLease,
    leaseDurationMs: number,
  ): Promise<boolean> {
    assertLease(lease);
    assertLeaseDuration(leaseDurationMs);
    const renewed = await this.prisma.$transaction(async (tx) => {
      const result = await tx.$queryRaw<Array<{ lease_expires_at: Date }>>`
        UPDATE ke_hoach
        SET lease_expires_at = GREATEST(
              lease_expires_at,
              clock_timestamp() + (${leaseDurationMs} * INTERVAL '1 millisecond')
            ),
            cap_nhat_luc = clock_timestamp()
        WHERE id = ${lease.planId}::uuid
          AND trang_thai = 'running'
          AND lease_owner = ${lease.workerId}
          AND active_request_id = ${lease.requestId}::uuid
          AND finalized_at IS NULL
          AND lease_expires_at > clock_timestamp()
        RETURNING lease_expires_at
      `;
      if (result.length !== 1) return false;
      const attempt = await tx.keHoachAttempt.updateMany({
        where: {
          requestId: lease.requestId,
          workerId: lease.workerId,
          status: 'running',
        },
        data: { leaseExpiresAt: result[0].lease_expires_at },
      });
      if (attempt.count !== 1)
        throw new ConflictException('Active planning attempt was not found.');
      return true;
    });
    return renewed;
  }

  async finalizeSolverResult(
    lease: PlanningLease,
    result: F5SolveResult,
  ): Promise<boolean> {
    assertLease(lease);
    const resultJson = canonicalJson(result, 'solverResult');
    const resultHash = hash(resultJson);
    return this.prisma.$transaction(async (tx) => {
      const plans = await tx.$queryRaw<
        Array<{
          id: string;
          active_request_id: string;
          input_snapshot: Prisma.JsonValue;
          input_snapshot_sha256: string | null;
        }>
      >`
        SELECT id::text, active_request_id::text, snapshot_dau_vao AS input_snapshot,
               snapshot_dau_vao_sha256 AS input_snapshot_sha256
        FROM ke_hoach
        WHERE id = ${lease.planId}::uuid
          AND trang_thai = 'running'
          AND lease_owner = ${lease.workerId}
          AND active_request_id = ${lease.requestId}::uuid
          AND lease_expires_at > clock_timestamp()
          AND finalized_at IS NULL
          AND EXISTS (
            SELECT 1
            FROM ke_hoach_attempt a
            WHERE a.ke_hoach_id = ke_hoach.id
              AND a.request_id = ke_hoach.active_request_id
              AND a.worker_id = ke_hoach.lease_owner
              AND a.trang_thai = 'running'
              AND a.dispatch_started_at IS NOT NULL
          )
        FOR UPDATE
      `;
      if (plans.length !== 1) return false;
      const row = plans[0];
      const plan = {
        id: row.id,
        activeRequestId: row.active_request_id,
        inputSnapshot: row.input_snapshot,
        inputSnapshotSha256: row.input_snapshot_sha256,
      };
      validateResult(result, plan);
      if (result.idempotencyKey !== lease.idempotencyKey)
        throw new TypeError(
          'F5 result idempotency key does not match the active attempt.',
        );

      const nextStatus = result.planStatus;
      const totalCostVnd =
        result.metrics === null
          ? null
          : decimalFromExactVnd(result.metrics.totalCostVnd);
      const totalCo2eKg =
        result.metrics === null
          ? null
          : decimalFromFixedScale(
              result.metrics.totalCo2eKg,
              3,
              MAX_DECIMAL_18_3_INTEGER,
              999n,
            );
      const finalized = await tx.$queryRaw<Array<{ finalized_at: Date }>>`
        UPDATE ke_hoach
        SET trang_thai = ${nextStatus}::plan_status,
            snapshot_dau_ra = ${resultJson}::jsonb,
            tong_chi_phi_vnd = ${totalCostVnd?.toString() ?? null}::numeric,
            tong_co2e_kg = ${totalCo2eKg?.toString() ?? null}::numeric,
            phien_ban_solver = ${result.solverVersion},
            finalized_at = clock_timestamp(),
            lease_owner = NULL,
            lease_expires_at = NULL,
            active_request_id = NULL,
            cap_nhat_luc = clock_timestamp()
        WHERE id = ${plan.id}::uuid
          AND trang_thai = 'running'
          AND lease_owner = ${lease.workerId}
          AND active_request_id = ${lease.requestId}::uuid
          AND lease_expires_at > clock_timestamp()
          AND finalized_at IS NULL
        RETURNING finalized_at
      `;
      if (finalized.length !== 1) return false;

      if (result.assignments.length > 0) {
        await tx.phanBo.createMany({
          data: result.assignments.map((assignment) => ({
            planId: plan.id,
            shipmentId: assignment.shipmentId,
            mode: assignment.assignmentMode,
            bargeTripId: assignment.tripId,
            costVnd: decimalFromExactVnd(assignment.assignmentCostVnd),
            co2eKg: decimalFromFixedScale(
              assignment.co2eKg,
              3,
              MAX_DECIMAL_18_3_INTEGER,
              999n,
            ),
            missProbability:
              assignment.missProbability === null
                ? null
                : decimalFromFixedScale(
                    assignment.missProbability,
                    4,
                    1n,
                    9999n,
                  ),
          })),
        });
      }

      const attempt = await tx.keHoachAttempt.updateMany({
        where: {
          planId: plan.id,
          requestId: lease.requestId,
          workerId: lease.workerId,
          status: 'running',
        },
        data: {
          status: nextStatus,
          finishedAt: finalized[0].finalized_at,
          responseRequestId: result.requestId,
          resultSnapshotSha256: resultHash,
        },
      });
      if (attempt.count !== 1)
        throw new ConflictException('Active planning attempt was not found.');
      return true;
    });
  }

  async finalizeTransportFailure(
    lease: PlanningLease,
    status: 'failed' | 'timed_out',
    errorCode: string,
    errorSnapshot?: Prisma.InputJsonValue,
  ): Promise<boolean> {
    assertLease(lease);
    if (status !== 'failed' && status !== 'timed_out')
      throw new TypeError(
        'Transport/execution failures may only finalize as failed or timed_out.',
      );
    if (!/^[A-Z0-9_]{1,80}$/.test(errorCode))
      throw new TypeError('errorCode must be a sanitized uppercase code.');
    const errorJson =
      errorSnapshot === undefined
        ? null
        : canonicalJson(errorSnapshot, 'errorSnapshot');
    const resultHash = errorJson === null ? null : hash(errorJson);

    return this.prisma.$transaction(async (tx) => {
      const finalized = await tx.$queryRaw<Array<{ finalized_at: Date }>>`
        UPDATE ke_hoach
        SET trang_thai = ${status}::plan_status,
            snapshot_dau_ra = ${errorJson}::jsonb,
            finalized_at = clock_timestamp(),
            lease_owner = NULL,
            lease_expires_at = NULL,
            active_request_id = NULL,
            cap_nhat_luc = clock_timestamp()
        WHERE id = ${lease.planId}::uuid
          AND trang_thai = 'running'
          AND lease_owner = ${lease.workerId}
          AND active_request_id = ${lease.requestId}::uuid
          AND lease_expires_at > clock_timestamp()
          AND finalized_at IS NULL
        RETURNING finalized_at
      `;
      if (finalized.length !== 1) return false;
      const attempt = await tx.keHoachAttempt.updateMany({
        where: {
          planId: lease.planId,
          requestId: lease.requestId,
          workerId: lease.workerId,
          status: 'running',
        },
        data: {
          status,
          finishedAt: finalized[0].finalized_at,
          errorCode,
          resultSnapshotSha256: resultHash,
        },
      });
      if (attempt.count !== 1)
        throw new ConflictException('Active planning attempt was not found.');
      return true;
    });
  }
}
