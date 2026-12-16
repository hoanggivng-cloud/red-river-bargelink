import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import canonicalize from 'canonicalize';
import type { F5HttpTransport, F5TransportRequest } from './f5-http.adapter';
import { F5_HTTP_TRANSPORT } from './f5-http.adapter';

export const F5_V2_CONTRACT = 'planning-optimizer-http.v2' as const;
export const F5_V2_INPUT_SCHEMA = 'f5-offline.1' as const;
export const F5_V2_ROUTE = '/internal/v2/f5/solve' as const;
export const F5_V2_BASE_INPUT_SHA256 =
  '090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036';

type JsonRecord = Record<string, unknown>;
export type F5V2Mode = 'cheapest' | 'balanced' | 'green';
export type F5V2ObjectiveParams =
  Record<string, never> | { epsilon_kgco2e: number } | { delta_vnd: number };

export interface F5V2Provenance {
  data_status: 'synthetic';
  approval_status: 'APPROVED_RESEARCH_ONLY';
  scenario_id: 'TV1_BASE_CONTROL_APPROVED_20261124';
  decision_id: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124';
  input_snapshot_sha256: string;
  source_lock_sha256: string;
  precheck_evidence_sha256: string;
}

export interface F5V2SolveInput {
  plan_id: string;
  idempotency_key: string;
  optimization_mode: F5V2Mode;
  objective_params: F5V2ObjectiveParams;
  time_budget_s: number;
  provenance: F5V2Provenance;
  f5_input: JsonRecord;
}

export interface F5V2Request extends F5V2SolveInput {
  contract_version: typeof F5_V2_CONTRACT;
  input_schema_version: typeof F5_V2_INPUT_SCHEMA;
  request_id: string;
  input_sha256: string;
  request_sha256: string;
  risk_source: 'precomputed';
  risk: null;
}

export interface F5V2Response extends JsonRecord {
  contract_version: typeof F5_V2_CONTRACT;
  input_schema_version: typeof F5_V2_INPUT_SCHEMA;
  request_id: string;
  plan_id: string;
  idempotency_key: string;
  input_sha256: string;
  request_sha256: string;
  effective_input_sha256: string;
  optimization_mode: F5V2Mode;
  objective_params: F5V2ObjectiveParams;
  risk_source: 'precomputed';
  solve_status: 'OPTIMAL' | 'INFEASIBLE' | 'TIMEOUT';
  simulation_status: 'NOT_APPLICABLE';
  pipeline_status: 'COMPLETE' | 'NO_PLAN';
  termination_reason:
    'OPTIMALITY_PROVEN' | 'NO_FEASIBLE_SOLUTION' | 'TIME_LIMIT';
  total_cost_vnd: string | null;
  total_kgco2e: string | null;
}

export const F5_V2_TRANSPORT = F5_HTTP_TRANSPORT;

export class F5V2ClientError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly statusCode?: number,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class F5V2RequestValidationError extends F5V2ClientError {
  constructor(message: string) {
    super(message, 'F5_V2_INVALID_REQUEST');
  }
}
export class F5V2ConfigurationError extends F5V2ClientError {
  constructor(message: string) {
    super(message, 'F5_V2_CONFIGURATION_ERROR');
  }
}
export class F5V2NetworkError extends F5V2ClientError {
  constructor(message: string) {
    super(message, 'F5_V2_NETWORK_UNAVAILABLE');
  }
}
export class F5V2TimeoutError extends F5V2ClientError {
  constructor(message: string) {
    super(message, 'F5_V2_TIMEOUT');
  }
}
export class F5V2InvalidResponseError extends F5V2ClientError {
  constructor(message: string) {
    super(message, 'F5_V2_INVALID_RESPONSE');
  }
}
export class F5V2UpstreamError extends F5V2ClientError {
  constructor(message: string, code: string, statusCode: number) {
    super(message, code, statusCode);
  }
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(
  value: JsonRecord,
  keys: readonly string[],
  path: string,
): void {
  const expected = [...keys].sort();
  const actual = Object.keys(value).sort();
  if (
    expected.length !== actual.length ||
    expected.some((key, index) => key !== actual[index])
  )
    throw new F5V2InvalidResponseError(
      `${path} fields do not match contract v2.`,
    );
}

function sha256(value: unknown): string {
  const canonical = canonicalize(value);
  if (canonical === undefined)
    throw new F5V2RequestValidationError(
      'Value cannot be canonicalized as RFC 8785 JSON.',
    );
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function isSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(value)
  );
}

function isExactRational(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^(?:0|-?[1-9]\d*)(?:\/[1-9]\d*)?$/.test(value)
  )
    return false;
  const [numeratorText, denominatorText] = value.split('/');
  if (!denominatorText) return true;
  const numerator = BigInt(numeratorText);
  const denominator = BigInt(denominatorText);
  if (denominator <= 1n || numerator === 0n) return false;
  let left = numerator < 0n ? -numerator : numerator;
  let right = denominator;
  while (right !== 0n) [left, right] = [right, left % right];
  return left === 1n;
}

function probabilityForBasisPoints(basisPoints: number | bigint): string {
  const value =
    typeof basisPoints === 'bigint' ? basisPoints : BigInt(basisPoints);
  return `${value / 10_000n}.${String(value % 10_000n).padStart(4, '0')}`;
}

interface ExactRational {
  numerator: bigint;
  denominator: bigint;
}

function bigintGcd(left: bigint, right: bigint): bigint {
  let a = left < 0n ? -left : left;
  let b = right < 0n ? -right : right;
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function rational(numerator: bigint, denominator = 1n): ExactRational {
  if (denominator === 0n) throw new Error('zero denominator');
  const sign = denominator < 0n ? -1n : 1n;
  const divisor = bigintGcd(numerator, denominator);
  return {
    numerator: (numerator / divisor) * sign,
    denominator: (denominator / divisor) * sign,
  };
}

function addRational(left: ExactRational, right: ExactRational): ExactRational {
  return rational(
    left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

function multiplyRational(
  value: ExactRational,
  multiplier: bigint,
): ExactRational {
  return rational(value.numerator * multiplier, value.denominator);
}

function rationalFromString(value: string): ExactRational {
  const [numerator, denominator] = value.split('/');
  return rational(BigInt(numerator), denominator ? BigInt(denominator) : 1n);
}

function rationalToString(value: ExactRational): string {
  return value.denominator === 1n
    ? value.numerator.toString()
    : `${value.numerator}/${value.denominator}`;
}

function compareRational(left: ExactRational, right: ExactRational): number {
  const difference =
    left.numerator * right.denominator - right.numerator * left.denominator;
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

function requireSafeInteger(value: unknown, field: string): bigint {
  if (typeof value !== 'number' || !Number.isSafeInteger(value))
    throw new F5V2InvalidResponseError(
      `Pinned input field ${field} is not an exact integer.`,
    );
  return BigInt(value);
}

function jsonIntegerEqualsBigInt(value: unknown, expected: bigint): boolean {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    BigInt(value) === expected
  );
}

function equalRationalStrings(left: string, right: string): boolean {
  return (
    compareRational(rationalFromString(left), rationalFromString(right)) === 0
  );
}

export function addF5V2ExactVndAmounts(left: string, right: string): string {
  if (!isExactRational(left) || !isExactRational(right))
    throw new TypeError(
      'VND amounts must be canonical exact rational strings.',
    );
  return rationalToString(
    addRational(rationalFromString(left), rationalFromString(right)),
  );
}

const BASE_CONTROL_MIN_COST_VND = '151915200';
const EMISSION_SCOPE =
  'f5-offline.1 pre-allocated per-lot coefficients: truck_kgco2e (ROAD) and pairs[].kgco2e (MULTIMODAL); no trip-level, handling or factor-based term';
const ZERO_RULE_STATUS =
  "PENDING_APPROVAL: a supplied 0 is accepted as the producer's value and listed; DATA-20A proposes 'a rounded 0 is BLOCKED_BY_DATA', not yet decided";

function validateOptimalPlanMathematics(
  request: F5V2Request,
  value: JsonRecord,
  constraints: JsonRecord,
  risk: JsonRecord,
): void {
  const model = request.f5_input.model as JsonRecord;
  const shipments = model.shipments as JsonRecord[];
  const trips = model.trips as JsonRecord[];
  const pairs = model.pairs as JsonRecord[];
  const shipmentById = new Map(shipments.map((row) => [String(row.id), row]));
  const tripById = new Map(trips.map((row) => [String(row.id), row]));
  const pairByKey = new Map(
    pairs.map((row) => [
      `${String(row.shipment)}\u0000${String(row.trip)}`,
      row,
    ]),
  );
  const assignments = value.assignments as JsonRecord[];
  const openedTrips = value.opened_trips as JsonRecord[];
  const usedShipments = new Set<string>();
  const usedTrips = new Set<string>();
  const openedTripIds = new Set<string>();
  const tripTeu = new Map<string, bigint>();
  let assignmentCost = rational(0n);
  let assignmentCo2e = 0n;
  let roadCo2e = 0n;
  let bargeCo2e = 0n;
  let roadTeu = 0n;
  let bargeTeu = 0n;
  let roadLots = 0n;
  let bargeLots = 0n;
  let expectedPenalty = rational(0n);
  let maxAssignedProbability: bigint | null = null;
  const betaBps = requireSafeInteger(model.beta_bps, 'model.beta_bps');

  for (const row of assignments) {
    const shipmentId = String(row.shipment_id);
    const shipment = shipmentById.get(shipmentId);
    if (!shipment || usedShipments.has(shipmentId))
      throw new F5V2InvalidResponseError(
        'Optimal assignments contain an unknown or duplicate shipment.',
      );
    usedShipments.add(shipmentId);
    const n20 = requireSafeInteger(shipment.n20, 'shipment.n20');
    const n40 = requireSafeInteger(shipment.n40, 'shipment.n40');
    const containerCount = n20 + n40;
    const shipmentTeu = n20 + 2n * n40;
    let expectedCost: ExactRational;
    let expectedCo2e: bigint;

    if (row.option === 'ROAD') {
      if (row.trip_id !== null || row.miss_probability !== null)
        throw new F5V2InvalidResponseError(
          'ROAD assignments must not contain trip or probability data.',
        );
      expectedCost = rational(
        containerCount *
          requireSafeInteger(
            shipment.truck_vnd_per_container,
            'shipment.truck_vnd_per_container',
          ),
      );
      expectedCo2e = requireSafeInteger(
        shipment.truck_kgco2e,
        'shipment.truck_kgco2e',
      );
      roadCo2e += expectedCo2e;
      roadTeu += shipmentTeu;
      roadLots += 1n;
    } else if (row.option === 'MULTIMODAL' && typeof row.trip_id === 'string') {
      const tripId = row.trip_id;
      const trip = tripById.get(tripId);
      const pair = pairByKey.get(`${shipmentId}\u0000${tripId}`);
      if (!trip || !pair)
        throw new F5V2InvalidResponseError(
          'MULTIMODAL assignment must reference a matching input trip and pair.',
        );
      const pBps = requireSafeInteger(pair.p_bps, 'pair.p_bps');
      if (pBps > betaBps)
        throw new F5V2InvalidResponseError(
          'MULTIMODAL assignment violates the input beta risk limit.',
        );
      if (row.miss_probability !== probabilityForBasisPoints(pBps))
        throw new F5V2InvalidResponseError(
          'MULTIMODAL miss_probability does not match the input pair basis points.',
        );
      const departure = Date.parse(String(trip.departure_at));
      const arrival = Date.parse(String(trip.arrival_at));
      const ready = Date.parse(String(shipment.ready_at));
      const cutoff = Date.parse(String(shipment.cutoff_at));
      const drayageMs =
        requireSafeInteger(pair.drayage_h, 'pair.drayage_h') * 3_600_000n;
      const bufferMs =
        requireSafeInteger(pair.terminal_buffer_h, 'pair.terminal_buffer_h') *
        3_600_000n;
      if (
        shipment.terminal !== trip.terminal ||
        trip.icd !== model.icd ||
        !Number.isFinite(departure) ||
        !Number.isFinite(arrival) ||
        !Number.isFinite(ready) ||
        !Number.isFinite(cutoff) ||
        BigInt(ready) + drayageMs > BigInt(departure) ||
        BigInt(arrival) + bufferMs > BigInt(cutoff)
      )
        throw new F5V2InvalidResponseError(
          'MULTIMODAL assignment violates the input trip relationship or schedule.',
        );
      const penalty = requireSafeInteger(
        shipment.penalty_vnd_per_container,
        'shipment.penalty_vnd_per_container',
      );
      const pairCost = rational(
        requireSafeInteger(
          pair.multimodal_vnd_per_container,
          'pair.multimodal_vnd_per_container',
        ),
      );
      const penaltyCost = rational(penalty * pBps, 10_000n);
      expectedCost = multiplyRational(
        addRational(pairCost, penaltyCost),
        containerCount,
      );
      expectedPenalty = addRational(
        expectedPenalty,
        multiplyRational(rational(penalty * pBps, 10_000n), containerCount),
      );
      expectedCo2e = requireSafeInteger(pair.kgco2e, 'pair.kgco2e');
      usedTrips.add(tripId);
      tripTeu.set(tripId, (tripTeu.get(tripId) ?? 0n) + shipmentTeu);
      bargeCo2e += expectedCo2e;
      bargeTeu += shipmentTeu;
      bargeLots += 1n;
      if (maxAssignedProbability === null || pBps > maxAssignedProbability)
        maxAssignedProbability = pBps;
    } else {
      throw new F5V2InvalidResponseError(
        'Assignment option and trip fields are inconsistent.',
      );
    }

    if (
      !equalRationalStrings(
        String(row.assignment_cost_vnd),
        rationalToString(expectedCost),
      ) ||
      BigInt(String(row.co2e_kg)) !== expectedCo2e
    )
      throw new F5V2InvalidResponseError(
        'Assignment cost or CO2e does not match the exact input coefficients.',
      );
    assignmentCost = addRational(assignmentCost, expectedCost);
    assignmentCo2e += expectedCo2e;
  }

  if (usedShipments.size !== shipments.length)
    throw new F5V2InvalidResponseError(
      'Optimal assignments do not cover every input shipment exactly once.',
    );

  for (const [tripId, loadTeu] of tripTeu) {
    const trip = tripById.get(tripId)!;
    const containers40 = assignments
      .filter((row) => row.option === 'MULTIMODAL' && row.trip_id === tripId)
      .reduce((sum, row) => {
        const shipment = shipmentById.get(String(row.shipment_id))!;
        return sum + requireSafeInteger(shipment.n40, 'shipment.n40');
      }, 0n);
    if (
      loadTeu > requireSafeInteger(trip.capacity_teu, 'trip.capacity_teu') ||
      containers40 >
        requireSafeInteger(trip.capacity_teu, 'trip.capacity_teu') / 2n
    )
      throw new F5V2InvalidResponseError(
        'MULTIMODAL assignments exceed an input trip capacity.',
      );
  }
  const charteredTrips = [...usedTrips].reduce(
    (count, tripId) =>
      count + (tripById.get(tripId)?.chartered === true ? 1n : 0n),
    0n,
  );
  if (
    charteredTrips >
    requireSafeInteger(model.max_chartered_trips, 'model.max_chartered_trips')
  )
    throw new F5V2InvalidResponseError(
      'MULTIMODAL assignments exceed the input charter limit.',
    );

  let totalCost = assignmentCost;
  for (const row of openedTrips) {
    const tripId = String(row.trip_id);
    const trip = tripById.get(tripId);
    if (!trip || !usedTrips.has(tripId) || openedTripIds.has(tripId))
      throw new F5V2InvalidResponseError(
        'opened_trips must contain each used trip exactly once.',
      );
    openedTripIds.add(tripId);
    const fixedCost = rational(
      requireSafeInteger(trip.fixed_vnd, 'trip.fixed_vnd'),
    );
    if (
      compareRational(rationalFromString(String(row.cost_vnd)), fixedCost) !== 0
    )
      throw new F5V2InvalidResponseError(
        'opened_trips cost does not match the input trip fixed cost.',
      );
    totalCost = addRational(totalCost, fixedCost);
  }
  if (openedTripIds.size !== usedTrips.size)
    throw new F5V2InvalidResponseError(
      'opened_trips is missing a used multimodal trip.',
    );

  const reportedTotalCost = String(value.total_cost_vnd);
  const reportedTotalCo2e = String(value.total_kgco2e);
  if (
    compareRational(rationalFromString(reportedTotalCost), totalCost) !== 0 ||
    BigInt(reportedTotalCo2e) !== assignmentCo2e
  )
    throw new F5V2InvalidResponseError(
      'Plan totals do not reconcile with assignments and opened-trip costs.',
    );

  const expectedPenaltyString = rationalToString(expectedPenalty);
  if (
    risk.beta_bps !== model.beta_bps ||
    (maxAssignedProbability === null
      ? risk.max_assigned_p_bps !== null
      : !jsonIntegerEqualsBigInt(
          risk.max_assigned_p_bps,
          maxAssignedProbability,
        )) ||
    risk.expected_penalty_vnd !== expectedPenaltyString
  )
    throw new F5V2InvalidResponseError(
      'Risk summary does not reconcile with the assigned input pairs.',
    );

  const emission = value.emission_summary as JsonRecord;
  const assertSummaryInteger = (key: string, expected: bigint): void => {
    if (
      typeof emission[key] !== 'number' ||
      !Number.isSafeInteger(emission[key]) ||
      BigInt(emission[key]) !== expected
    )
      throw new F5V2InvalidResponseError(
        `Emission summary ${key} does not reconcile with assignments.`,
      );
  };
  const totalTeu = roadTeu + bargeTeu;
  if (
    emission.unit !== 'kgCO2e' ||
    emission.scope !== EMISSION_SCOPE ||
    emission.zero_rule_status !== ZERO_RULE_STATUS ||
    !isRecord(emission.provenance) ||
    emission.provenance.data_status !== request.f5_input.data_status ||
    emission.provenance.model_status !== model.status ||
    emission.provenance.reason !== model.reason
  )
    throw new F5V2InvalidResponseError(
      'Emission summary provenance or scope does not match the input contract.',
    );
  assertSummaryInteger('road_kgco2e', roadCo2e);
  assertSummaryInteger('barge_kgco2e', bargeCo2e);
  assertSummaryInteger('road_teu', roadTeu);
  assertSummaryInteger('barge_teu', bargeTeu);
  assertSummaryInteger('road_lots', roadLots);
  assertSummaryInteger('barge_lots', bargeLots);
  const expectedKgPerTeu = rationalToString(rational(assignmentCo2e, totalTeu));
  if (emission.kgco2e_per_teu !== expectedKgPerTeu)
    throw new F5V2InvalidResponseError(
      'Emission summary kgco2e_per_teu does not reconcile with assignments.',
    );
  const expectedZeroTruck = shipments
    .filter((row) => row.truck_kgco2e === 0)
    .map((row) => String(row.id));
  const expectedZeroPairs = pairs
    .filter((row) => row.kgco2e === 0)
    .map((row) => `${String(row.shipment)}/${String(row.trip)}`);
  const sortedStrings = (items: unknown): string[] | null =>
    Array.isArray(items) && items.every((item) => typeof item === 'string')
      ? [...items].sort()
      : null;
  if (
    JSON.stringify(sortedStrings(emission.zero_truck_kgco2e_shipments)) !==
      JSON.stringify([...expectedZeroTruck].sort()) ||
    JSON.stringify(sortedStrings(emission.zero_pair_kgco2e)) !==
      JSON.stringify([...expectedZeroPairs].sort())
  )
    throw new F5V2InvalidResponseError(
      'Emission summary zero-coefficient audit does not match the input.',
    );

  const stages = value.stages as JsonRecord[];
  const stageEmissionCaps = stages.map((stage) => stage.emission_cap_kgco2e);
  const stageCostCaps = stages.map((stage) => stage.cost_cap_vnd);
  const totalCostString = rationalToString(totalCost);
  if (request.optimization_mode === 'cheapest') {
    if (
      constraints.emission_cap_applied_kgco2e !== null ||
      constraints.cost_cap_applied_vnd !== null ||
      constraints.c_min_vnd !== null ||
      JSON.stringify(stageEmissionCaps) !== JSON.stringify([null, null]) ||
      JSON.stringify(stageCostCaps) !== JSON.stringify([null, totalCostString])
    )
      throw new F5V2InvalidResponseError(
        'Cheapest stage bounds do not match TV1 contract semantics.',
      );
  } else if (request.optimization_mode === 'balanced') {
    const epsilon = BigInt(
      (request.objective_params as { epsilon_kgco2e: number }).epsilon_kgco2e,
    );
    if (
      assignmentCo2e > epsilon ||
      !jsonIntegerEqualsBigInt(
        constraints.emission_cap_applied_kgco2e,
        epsilon,
      ) ||
      constraints.cost_cap_applied_vnd !== null ||
      constraints.c_min_vnd !== null ||
      !stageEmissionCaps.every((cap) =>
        jsonIntegerEqualsBigInt(cap, epsilon),
      ) ||
      JSON.stringify(stageCostCaps) !== JSON.stringify([null, totalCostString])
    )
      throw new F5V2InvalidResponseError(
        'Balanced result violates its explicit epsilon or stage bounds.',
      );
  } else {
    if (
      typeof constraints.c_min_vnd !== 'string' ||
      typeof constraints.cost_cap_applied_vnd !== 'string'
    )
      throw new F5V2InvalidResponseError(
        'Green response is missing its required reference cost or applied cap.',
      );
    const cMin = rationalFromString(constraints.c_min_vnd);
    const delta = rational(
      BigInt((request.objective_params as { delta_vnd: number }).delta_vnd),
    );
    const expectedCap = addRational(cMin, delta);
    const reportedCap = rationalFromString(constraints.cost_cap_applied_vnd);
    if (
      rationalToString(cMin) !== BASE_CONTROL_MIN_COST_VND ||
      constraints.emission_cap_applied_kgco2e !== null ||
      compareRational(reportedCap, expectedCap) !== 0 ||
      compareRational(totalCost, cMin) < 0 ||
      compareRational(totalCost, expectedCap) > 0 ||
      stageEmissionCaps[0] !== null ||
      stageEmissionCaps[1] !== null ||
      !jsonIntegerEqualsBigInt(stageEmissionCaps[2], assignmentCo2e) ||
      JSON.stringify(stageCostCaps) !==
        JSON.stringify([
          null,
          rationalToString(expectedCap),
          rationalToString(expectedCap),
        ])
    )
      throw new F5V2InvalidResponseError(
        'Green result violates the pinned reference cost or delta bound.',
      );
  }
}

function validateInput(input: F5V2SolveInput): void {
  if (!isUuid(input.plan_id))
    throw new F5V2RequestValidationError('plan_id must be a UUID.');
  if (!input.idempotency_key.trim())
    throw new F5V2RequestValidationError('idempotency_key is required.');
  if (
    !Number.isSafeInteger(input.time_budget_s) ||
    input.time_budget_s < 1 ||
    input.time_budget_s > 60
  )
    throw new F5V2RequestValidationError(
      'time_budget_s must be an integer from 1 through 60.',
    );
  const expectedParams: Record<F5V2Mode, string[]> = {
    cheapest: [],
    balanced: ['epsilon_kgco2e'],
    green: ['delta_vnd'],
  };
  if (!Object.hasOwn(expectedParams, input.optimization_mode))
    throw new F5V2RequestValidationError('optimization_mode is unsupported.');
  const params = input.objective_params as JsonRecord;
  const paramKeys = Object.keys(params).sort();
  if (paramKeys.join(',') !== expectedParams[input.optimization_mode].join(','))
    throw new F5V2RequestValidationError(
      'objective_params must explicitly match the selected mode.',
    );
  for (const value of Object.values(params))
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
      throw new F5V2RequestValidationError(
        'objective_params values must be non-negative safe integers.',
      );
  if (
    input.provenance.data_status !== 'synthetic' ||
    input.provenance.approval_status !== 'APPROVED_RESEARCH_ONLY' ||
    input.provenance.scenario_id !== 'TV1_BASE_CONTROL_APPROVED_20261124' ||
    input.provenance.decision_id !==
      'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124' ||
    ![
      input.provenance.input_snapshot_sha256,
      input.provenance.source_lock_sha256,
      input.provenance.precheck_evidence_sha256,
    ].every(isSha256)
  )
    throw new F5V2RequestValidationError(
      'Only the pinned synthetic BASE CONTROL provenance is supported.',
    );
  if (!isRecord(input.f5_input))
    throw new F5V2RequestValidationError('f5_input must be an object.');
  if (
    input.f5_input.contract_version !== F5_V2_INPUT_SCHEMA ||
    input.f5_input.scenario_id !== input.provenance.scenario_id ||
    input.f5_input.data_status !== 'synthetic' ||
    sha256(input.f5_input) !== F5_V2_BASE_INPUT_SHA256
  )
    throw new F5V2RequestValidationError(
      'f5_input is not the pinned approved BASE CONTROL fixture.',
    );
  const model = input.f5_input.model;
  if (
    !isRecord(model) ||
    (Array.isArray(model.locks) && model.locks.length > 0)
  )
    throw new F5V2RequestValidationError(
      'BASE CONTROL model is invalid or has unsupported locks.',
    );
}

export function createF5V2Request(
  input: F5V2SolveInput,
  requestId = randomUUID(),
): F5V2Request {
  validateInput(input);
  if (!isUuid(requestId))
    throw new F5V2RequestValidationError('request_id must be a UUID.');
  const body: F5V2Request = {
    contract_version: F5_V2_CONTRACT,
    input_schema_version: F5_V2_INPUT_SCHEMA,
    request_id: requestId,
    plan_id: input.plan_id,
    idempotency_key: input.idempotency_key,
    input_sha256: sha256(input.f5_input),
    request_sha256: '',
    optimization_mode: input.optimization_mode,
    objective_params: input.objective_params,
    risk_source: 'precomputed',
    risk: null,
    time_budget_s: input.time_budget_s,
    provenance: input.provenance,
    f5_input: input.f5_input,
  };
  body.request_sha256 = sha256(
    Object.fromEntries(
      Object.entries(body).filter(
        ([key]) => key !== 'request_id' && key !== 'request_sha256',
      ),
    ),
  );
  return body;
}

const RESPONSE_KEYS = [
  'contract_version',
  'input_schema_version',
  'request_id',
  'plan_id',
  'idempotency_key',
  'input_sha256',
  'request_sha256',
  'effective_input_sha256',
  'optimization_mode',
  'objective_params',
  'risk_source',
  'solve_status',
  'simulation_status',
  'pipeline_status',
  'termination_reason',
  'failed_stage',
  'stages',
  'constraints',
  'total_cost_vnd',
  'total_kgco2e',
  'assignments',
  'opened_trips',
  'risk_summary',
  'emission_summary',
  'budget',
  'data_status',
  'solver_version',
  'diagnostics',
] as const;

function validateResponse(value: unknown, request: F5V2Request): F5V2Response {
  if (!isRecord(value))
    throw new F5V2InvalidResponseError('Response must be a JSON object.');
  exactKeys(value, RESPONSE_KEYS, '$');
  if (
    value.contract_version !== F5_V2_CONTRACT ||
    value.input_schema_version !== F5_V2_INPUT_SCHEMA
  )
    throw new F5V2InvalidResponseError(
      'Unsupported response contract or input schema version.',
    );
  for (const key of [
    'request_id',
    'plan_id',
    'idempotency_key',
    'input_sha256',
    'request_sha256',
  ] as const)
    if (value[key] !== request[key])
      throw new F5V2InvalidResponseError(
        `Response ${key} does not correlate with request.`,
      );
  if (value.effective_input_sha256 !== request.input_sha256)
    throw new F5V2InvalidResponseError(
      'Response effective_input_sha256 does not match the precomputed input.',
    );
  if (
    value.optimization_mode !== request.optimization_mode ||
    JSON.stringify(value.objective_params) !==
      JSON.stringify(request.objective_params) ||
    value.risk_source !== 'precomputed' ||
    value.data_status !== 'synthetic' ||
    typeof value.solver_version !== 'string' ||
    !value.solver_version.trim()
  )
    throw new F5V2InvalidResponseError(
      'Response mode, provenance, or solver metadata is invalid.',
    );
  if (
    !['OPTIMAL', 'INFEASIBLE', 'TIMEOUT'].includes(String(value.solve_status))
  )
    throw new F5V2InvalidResponseError('Response solve_status is invalid.');
  const status = value.solve_status;
  const reasonByStatus = {
    OPTIMAL: 'OPTIMALITY_PROVEN',
    INFEASIBLE: 'NO_FEASIBLE_SOLUTION',
    TIMEOUT: 'TIME_LIMIT',
  };
  const pipelineByStatus = {
    OPTIMAL: 'COMPLETE',
    INFEASIBLE: 'NO_PLAN',
    TIMEOUT: 'NO_PLAN',
  };
  if (
    value.simulation_status !== 'NOT_APPLICABLE' ||
    value.termination_reason !==
      reasonByStatus[status as keyof typeof reasonByStatus] ||
    value.pipeline_status !==
      pipelineByStatus[status as keyof typeof pipelineByStatus]
  )
    throw new F5V2InvalidResponseError(
      'Response state fields are inconsistent.',
    );
  if (
    !Array.isArray(value.stages) ||
    !isRecord(value.constraints) ||
    !Array.isArray(value.assignments) ||
    !Array.isArray(value.opened_trips) ||
    !isRecord(value.risk_summary) ||
    !isRecord(value.budget) ||
    !Array.isArray(value.diagnostics) ||
    (value.emission_summary !== null && !isRecord(value.emission_summary))
  )
    throw new F5V2InvalidResponseError(
      'Response nested fields have invalid types.',
    );
  const stageNames: Record<F5V2Mode, string[]> = {
    cheapest: ['min_cost', 'tie_break_min_co2e'],
    balanced: ['min_cost', 'tie_break_min_co2e'],
    green: ['c_min', 'min_co2e', 'tie_break_min_cost'],
  };
  for (const [index, stage] of value.stages.entries()) {
    if (!isRecord(stage))
      throw new F5V2InvalidResponseError(`stages[${index}] must be an object.`);
    exactKeys(
      stage,
      [
        'stage',
        'role',
        'minimize',
        'emission_cap_kgco2e',
        'cost_cap_vnd',
        'solve_status',
        'solver_invoked',
        'time_budget_s',
      ],
      `stages[${index}]`,
    );
    if (
      typeof stage.stage !== 'string' ||
      !['primary', 'reference', 'tie_break'].includes(String(stage.role)) ||
      !['cost', 'emissions'].includes(String(stage.minimize)) ||
      !['OPTIMAL', 'INFEASIBLE', 'TIMEOUT'].includes(
        String(stage.solve_status),
      ) ||
      typeof stage.solver_invoked !== 'boolean' ||
      (stage.emission_cap_kgco2e !== null &&
        (!Number.isSafeInteger(stage.emission_cap_kgco2e) ||
          Number(stage.emission_cap_kgco2e) < 0)) ||
      (stage.cost_cap_vnd !== null && !isExactRational(stage.cost_cap_vnd)) ||
      (stage.time_budget_s !== null &&
        (!Number.isSafeInteger(stage.time_budget_s) ||
          Number(stage.time_budget_s) < 1))
    )
      throw new F5V2InvalidResponseError(
        `stages[${index}] has invalid contract values.`,
      );
  }
  if (
    status === 'OPTIMAL' &&
    JSON.stringify(value.stages.map((stage) => (stage as JsonRecord).stage)) !==
      JSON.stringify(stageNames[request.optimization_mode])
  )
    throw new F5V2InvalidResponseError(
      'Response stages do not match the selected optimization mode.',
    );
  if (
    status === 'OPTIMAL' &&
    value.stages.some(
      (stage) => (stage as JsonRecord).solve_status !== 'OPTIMAL',
    )
  )
    throw new F5V2InvalidResponseError(
      'An optimal response must have proven-optimal stages.',
    );
  if (status !== 'OPTIMAL') {
    const expectedStages = stageNames[request.optimization_mode];
    const returnedStages = value.stages as JsonRecord[];
    const returnedNames = returnedStages.map((stage) => stage.stage);
    const failedIndex = expectedStages.indexOf(String(value.failed_stage));
    const prefixMatches =
      returnedNames.length > 0 &&
      returnedNames.every((stage, index) => stage === expectedStages[index]);
    const failureStagesMatch =
      prefixMatches &&
      returnedStages.length === failedIndex + 1 &&
      failedIndex >= 0 &&
      returnedStages.at(-1)?.stage === value.failed_stage &&
      returnedStages.at(-1)?.solve_status === status &&
      returnedStages
        .slice(0, -1)
        .every((stage) => stage.solve_status === 'OPTIMAL');
    if (!failureStagesMatch || (status === 'INFEASIBLE' && failedIndex !== 0))
      throw new F5V2InvalidResponseError(
        'Non-optimal response stage sequence violates TV1 failure semantics.',
      );
  }
  const constraints = value.constraints;
  exactKeys(
    constraints,
    [
      'payload_emission_cap_kgco2e',
      'payload_emission_cap_applied',
      'emission_cap_applied_kgco2e',
      'cost_cap_applied_vnd',
      'c_min_vnd',
    ],
    '$.constraints',
  );
  if (
    !Number.isSafeInteger(constraints.payload_emission_cap_kgco2e) ||
    Number(constraints.payload_emission_cap_kgco2e) < 0 ||
    constraints.payload_emission_cap_applied !== false ||
    (constraints.emission_cap_applied_kgco2e !== null &&
      (!Number.isSafeInteger(constraints.emission_cap_applied_kgco2e) ||
        Number(constraints.emission_cap_applied_kgco2e) < 0)) ||
    (constraints.cost_cap_applied_vnd !== null &&
      !isExactRational(constraints.cost_cap_applied_vnd)) ||
    (constraints.c_min_vnd !== null && !isExactRational(constraints.c_min_vnd))
  )
    throw new F5V2InvalidResponseError('Response constraints are invalid.');
  const f5Model = request.f5_input.model as JsonRecord;
  if (
    constraints.payload_emission_cap_kgco2e !== f5Model.emission_cap_kgco2e ||
    constraints.emission_cap_applied_kgco2e !==
      (request.optimization_mode === 'balanced'
        ? (request.objective_params as { epsilon_kgco2e: number })
            .epsilon_kgco2e
        : null) ||
    (request.optimization_mode !== 'green' &&
      (constraints.c_min_vnd !== null ||
        constraints.cost_cap_applied_vnd !== null))
  )
    throw new F5V2InvalidResponseError(
      'Response constraints do not agree with request mode and input payload.',
    );
  if (request.optimization_mode === 'green') {
    const hasReference = typeof constraints.c_min_vnd === 'string';
    const hasCostCap = typeof constraints.cost_cap_applied_vnd === 'string';
    if (hasReference !== hasCostCap)
      throw new F5V2InvalidResponseError(
        'Green response reference cost and applied cap must be present together.',
      );
    if (hasReference && hasCostCap) {
      const cMin = rationalFromString(constraints.c_min_vnd as string);
      const expectedCMin = rational(BigInt(BASE_CONTROL_MIN_COST_VND));
      const delta = rational(
        BigInt((request.objective_params as { delta_vnd: number }).delta_vnd),
      );
      if (
        compareRational(cMin, expectedCMin) !== 0 ||
        compareRational(
          rationalFromString(constraints.cost_cap_applied_vnd as string),
          addRational(cMin, delta),
        ) !== 0
      )
        throw new F5V2InvalidResponseError(
          'Green response reference cost or delta cap is inconsistent.',
        );
    }
  }
  const risk = value.risk_summary;
  exactKeys(
    risk,
    [
      'risk_source',
      'beta_bps',
      'max_assigned_p_bps',
      'expected_penalty_vnd',
      'pre_risk',
      'post_evaluation',
    ],
    '$.risk_summary',
  );
  if (
    risk.risk_source !== 'precomputed' ||
    risk.beta_bps !== (request.f5_input.model as JsonRecord).beta_bps ||
    !Number.isSafeInteger(risk.beta_bps) ||
    Number(risk.beta_bps) < 0 ||
    Number(risk.beta_bps) > 10000 ||
    risk.pre_risk !== null ||
    risk.post_evaluation !== null ||
    (risk.max_assigned_p_bps !== null &&
      (!Number.isSafeInteger(risk.max_assigned_p_bps) ||
        Number(risk.max_assigned_p_bps) < 0 ||
        Number(risk.max_assigned_p_bps) > 10000)) ||
    (risk.expected_penalty_vnd !== null &&
      !isExactRational(risk.expected_penalty_vnd))
  )
    throw new F5V2InvalidResponseError('Response risk_summary is invalid.');
  if (
    status !== 'OPTIMAL' &&
    (risk.max_assigned_p_bps !== null || risk.expected_penalty_vnd !== null)
  )
    throw new F5V2InvalidResponseError(
      'A non-optimal response must not report plan risk values.',
    );
  if (value.budget) {
    const budget = value.budget;
    exactKeys(
      budget,
      ['total_s', 'elapsed_s', 'status', 'exhausted_at', 'timing_s'],
      '$.budget',
    );
    if (
      !Number.isSafeInteger(budget.total_s) ||
      budget.total_s !== request.time_budget_s ||
      typeof budget.elapsed_s !== 'number' ||
      !Number.isFinite(budget.elapsed_s) ||
      !['WITHIN_BUDGET', 'EXCEEDED'].includes(String(budget.status)) ||
      ![null, 'BEFORE_SOLVE', 'DURING_SOLVE', 'BEFORE_POST'].includes(
        budget.exhausted_at as string | null,
      ) ||
      !isRecord(budget.timing_s)
    )
      throw new F5V2InvalidResponseError('Response budget is invalid.');
    exactKeys(
      budget.timing_s,
      ['validation', 'pre_monte_carlo', 'solve', 'post_monte_carlo'],
      '$.budget.timing_s',
    );
    if (
      Object.values(budget.timing_s).some(
        (item) =>
          typeof item !== 'number' || !Number.isFinite(item) || item < 0,
      )
    )
      throw new F5V2InvalidResponseError(
        'Response budget timing values are invalid.',
      );
  }
  for (const [index, row] of value.assignments.entries()) {
    if (!isRecord(row))
      throw new F5V2InvalidResponseError(
        `assignments[${index}] must be an object.`,
      );
    exactKeys(
      row,
      [
        'shipment_id',
        'option',
        'trip_id',
        'assignment_cost_vnd',
        'co2e_kg',
        'miss_probability',
      ],
      `assignments[${index}]`,
    );
    if (
      typeof row.shipment_id !== 'string' ||
      !row.shipment_id ||
      !['ROAD', 'MULTIMODAL'].includes(String(row.option)) ||
      (row.trip_id !== null && typeof row.trip_id !== 'string') ||
      !isExactRational(row.assignment_cost_vnd) ||
      typeof row.co2e_kg !== 'string' ||
      !/^\d+$/.test(row.co2e_kg) ||
      (row.miss_probability !== null &&
        (typeof row.miss_probability !== 'string' ||
          !/^\d+\.\d{4}$/.test(row.miss_probability) ||
          Number(row.miss_probability) < 0 ||
          Number(row.miss_probability) > 1))
    )
      throw new F5V2InvalidResponseError(
        `assignments[${index}] values are invalid.`,
      );
  }
  for (const [index, row] of value.opened_trips.entries()) {
    if (!isRecord(row))
      throw new F5V2InvalidResponseError(
        `opened_trips[${index}] must be an object.`,
      );
    exactKeys(row, ['trip_id', 'cost_vnd'], `opened_trips[${index}]`);
    if (
      typeof row.trip_id !== 'string' ||
      !row.trip_id ||
      !isExactRational(row.cost_vnd)
    )
      throw new F5V2InvalidResponseError(
        `opened_trips[${index}] values are invalid.`,
      );
  }
  for (const [index, item] of value.diagnostics.entries()) {
    if (!isRecord(item))
      throw new F5V2InvalidResponseError(
        `diagnostics[${index}] must be an object.`,
      );
    exactKeys(item, ['code', 'message'], `diagnostics[${index}]`);
    if (
      typeof item.code !== 'string' ||
      !item.code ||
      typeof item.message !== 'string'
    )
      throw new F5V2InvalidResponseError(
        `diagnostics[${index}] values are invalid.`,
      );
  }
  if (status === 'OPTIMAL') {
    const inputModel = request.f5_input.model as {
      shipments: Array<{ id: string }>;
      trips: Array<{ id: string }>;
      pairs: Array<{ shipment: string; trip: string; p_bps: number }>;
    };
    const expectedShipmentIds = inputModel.shipments
      .map((shipment) => shipment.id)
      .sort();
    const responseShipmentIds = (value.assignments as JsonRecord[])
      .map((assignment) => assignment.shipment_id)
      .sort();
    if (
      JSON.stringify(expectedShipmentIds) !==
      JSON.stringify(responseShipmentIds)
    )
      throw new F5V2InvalidResponseError(
        'Optimal response must contain exactly one assignment per input shipment.',
      );
    const tripIds = new Set(inputModel.trips.map((trip) => trip.id));
    const opened = new Set<string>();
    for (const row of value.opened_trips as JsonRecord[]) {
      if (!tripIds.has(String(row.trip_id)) || opened.has(String(row.trip_id)))
        throw new F5V2InvalidResponseError(
          'opened_trips contains an unknown or duplicate trip.',
        );
      opened.add(String(row.trip_id));
    }
    for (const row of value.assignments as JsonRecord[]) {
      if (
        row.option === 'ROAD' &&
        (row.trip_id !== null || row.miss_probability !== null)
      )
        throw new F5V2InvalidResponseError(
          'ROAD assignment must not contain trip or miss-probability data.',
        );
      if (
        row.option === 'MULTIMODAL' &&
        (typeof row.trip_id !== 'string' ||
          !tripIds.has(row.trip_id) ||
          typeof row.miss_probability !== 'string')
      )
        throw new F5V2InvalidResponseError(
          'MULTIMODAL assignment must reference an input trip and probability.',
        );
      if (row.option === 'MULTIMODAL') {
        const pair = inputModel.pairs.find(
          (candidate) =>
            candidate.shipment === row.shipment_id &&
            candidate.trip === row.trip_id,
        );
        if (
          !pair ||
          row.miss_probability !== probabilityForBasisPoints(pair.p_bps)
        )
          throw new F5V2InvalidResponseError(
            'MULTIMODAL miss_probability does not match the input pair basis points.',
          );
      }
    }
    const emission = value.emission_summary as JsonRecord;
    exactKeys(
      emission,
      [
        'unit',
        'scope',
        'road_kgco2e',
        'barge_kgco2e',
        'road_teu',
        'barge_teu',
        'road_lots',
        'barge_lots',
        'kgco2e_per_teu',
        'zero_truck_kgco2e_shipments',
        'zero_pair_kgco2e',
        'provenance',
        'zero_rule_status',
      ],
      '$.emission_summary',
    );
    if (
      emission.unit !== 'kgCO2e' ||
      typeof emission.scope !== 'string' ||
      !emission.scope ||
      !isRecord(emission.provenance)
    )
      throw new F5V2InvalidResponseError(
        'Response emission_summary is invalid.',
      );
    exactKeys(
      emission.provenance,
      ['data_status', 'model_status', 'reason'],
      '$.emission_summary.provenance',
    );
    if (
      typeof emission.provenance.data_status !== 'string' ||
      typeof emission.provenance.model_status !== 'string' ||
      typeof emission.provenance.reason !== 'string'
    )
      throw new F5V2InvalidResponseError(
        'Response emission provenance is invalid.',
      );
    for (const key of [
      'road_kgco2e',
      'barge_kgco2e',
      'road_teu',
      'barge_teu',
      'road_lots',
      'barge_lots',
    ] as const)
      if (!Number.isSafeInteger(emission[key]) || Number(emission[key]) < 0)
        throw new F5V2InvalidResponseError(
          `Response emission_summary.${key} is invalid.`,
        );
    if (
      typeof emission.kgco2e_per_teu !== 'string' ||
      !isExactRational(emission.kgco2e_per_teu) ||
      !Array.isArray(emission.zero_truck_kgco2e_shipments) ||
      emission.zero_truck_kgco2e_shipments.some(
        (id) => typeof id !== 'string',
      ) ||
      !Array.isArray(emission.zero_pair_kgco2e) ||
      emission.zero_pair_kgco2e.some((id) => typeof id !== 'string') ||
      typeof emission.zero_rule_status !== 'string'
    )
      throw new F5V2InvalidResponseError(
        'Response emission summary precision or provenance fields are invalid.',
      );
  }
  if (status === 'OPTIMAL') {
    if (
      !isExactRational(value.total_cost_vnd) ||
      typeof value.total_kgco2e !== 'string' ||
      !/^\d+$/.test(value.total_kgco2e) ||
      value.emission_summary === null
    )
      throw new F5V2InvalidResponseError(
        'Optimal response totals must preserve exact numeric strings.',
      );
    if (value.failed_stage !== null)
      throw new F5V2InvalidResponseError(
        'Optimal response failed_stage must be null.',
      );
    validateOptimalPlanMathematics(request, value, constraints, risk);
  } else if (
    value.total_cost_vnd !== null ||
    value.total_kgco2e !== null ||
    value.emission_summary !== null ||
    value.assignments.length !== 0 ||
    value.opened_trips.length !== 0 ||
    typeof value.failed_stage !== 'string' ||
    value.stages.length === 0
  )
    throw new F5V2InvalidResponseError(
      'Non-optimal response must not contain a plan.',
    );
  return value as F5V2Response;
}

@Injectable()
export class F5V2OptimizerClient {
  private readonly tls?: NonNullable<F5TransportRequest['tls']>;

  constructor(
    private readonly config: ConfigService,
    @Inject(F5_V2_TRANSPORT) private readonly transport: F5HttpTransport,
  ) {
    const baseUrl = this.config.get<string>(
      'OPTIMIZER_URL',
      'http://localhost:8001',
    );
    let parsed: URL;
    try {
      parsed = new URL(baseUrl);
    } catch {
      throw new F5V2ConfigurationError('OPTIMIZER_URL is invalid.');
    }
    if (parsed.protocol === 'https:') {
      const certPath = this.config.get<string>('OPTIMIZER_CLIENT_CERT_FILE');
      const keyPath = this.config.get<string>('OPTIMIZER_CLIENT_KEY_FILE');
      const caPath = this.config.get<string>('OPTIMIZER_CA_FILE');
      if (!certPath || !keyPath || !caPath)
        throw new F5V2ConfigurationError(
          'Optimizer mTLS files are required for HTTPS.',
        );
      try {
        this.tls = {
          cert: readFileSync(certPath),
          key: readFileSync(keyPath),
          ca: readFileSync(caPath),
        };
      } catch {
        throw new F5V2ConfigurationError(
          'Configured optimizer mTLS files are unavailable.',
        );
      }
    }
  }

  async solve(input: F5V2SolveInput): Promise<F5V2Response> {
    const request = createF5V2Request(input);
    const baseUrl = this.config.get<string>(
      'OPTIMIZER_URL',
      'http://localhost:8001',
    );
    let url: URL;
    try {
      url = new URL(F5_V2_ROUTE, baseUrl);
    } catch {
      throw new F5V2ConfigurationError('OPTIMIZER_URL is invalid.');
    }
    if (url.username || url.password || url.search || url.hash)
      throw new F5V2ConfigurationError(
        'OPTIMIZER_URL must not contain credentials, query parameters, or fragments.',
      );
    const loopbackHttp =
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      this.config.get<boolean>('OPTIMIZER_ALLOW_INSECURE_LOOPBACK', false);
    if (url.protocol !== 'https:' && !loopbackHttp)
      throw new F5V2ConfigurationError(
        'Optimizer must use HTTPS; HTTP is allowed only for explicitly enabled loopback development.',
      );
    try {
      const response = await this.transport.post({
        url,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(request),
        timeoutMs: input.time_budget_s * 1000 + 15_000,
        ...(this.tls ? { tls: this.tls } : {}),
      });
      if (response.statusCode === 200) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(response.body) as unknown;
        } catch {
          throw new F5V2InvalidResponseError(
            'Optimizer returned invalid JSON.',
          );
        }
        return validateResponse(parsed, request);
      }
      this.throwUpstream(response.statusCode, response.body, request);
    } catch (error) {
      if (error instanceof F5V2ClientError) throw error;
      if (error instanceof Error && /TIMEOUT|timed out/i.test(error.message))
        throw new F5V2TimeoutError('Optimizer request timed out.');
      throw new F5V2NetworkError('Optimizer network request failed.');
    }
  }

  private throwUpstream(
    statusCode: number,
    body: string,
    request: F5V2Request,
  ): never {
    let value: unknown;
    try {
      value = JSON.parse(body) as unknown;
    } catch {
      throw new F5V2InvalidResponseError(
        'Optimizer error response is not valid JSON.',
      );
    }
    if (!isRecord(value) || !isRecord(value.error))
      throw new F5V2InvalidResponseError(
        'Optimizer error response has no error envelope.',
      );
    exactKeys(
      value,
      [
        'contract_version',
        'request_id',
        'plan_id',
        'idempotency_key',
        'input_schema_version',
        'input_sha256',
        'error',
      ],
      '$error',
    );
    exactKeys(
      value.error,
      ['code', 'message', 'retryable', 'details'],
      '$error.error',
    );
    if (
      value.contract_version !== F5_V2_CONTRACT ||
      value.input_schema_version !== F5_V2_INPUT_SCHEMA
    )
      throw new F5V2InvalidResponseError(
        'Unsupported optimizer error contract version.',
      );
    for (const key of [
      'request_id',
      'plan_id',
      'idempotency_key',
      'input_sha256',
    ] as const)
      if (value[key] !== request[key])
        throw new F5V2InvalidResponseError(
          `Optimizer error ${key} does not correlate with request.`,
        );
    const err = value.error;
    if (
      typeof err.code !== 'string' ||
      typeof err.message !== 'string' ||
      typeof err.retryable !== 'boolean' ||
      !Array.isArray(err.details)
    )
      throw new F5V2InvalidResponseError('Optimizer error fields are invalid.');
    const expectedCodes: Record<number, string[]> = {
      400: [
        'INVALID_ENVELOPE',
        'INVALID_F5_INPUT',
        'UNSUPPORTED_SCHEMA_VERSION',
      ],
      401: ['UNAUTHENTICATED'],
      403: ['FORBIDDEN'],
      422: [
        'UNSUPPORTED_OBJECTIVE',
        'PROVENANCE_NOT_ALLOWED',
        'UNSUPPORTED_F5_FEATURE',
        'INSUFFICIENT_DATA',
        'INVALID_TIME_MODEL',
      ],
      429: ['OPTIMIZER_BUSY'],
      500: ['SOLVER_INTERNAL_ERROR'],
      503: ['OPTIMIZER_UNAVAILABLE'],
      504: ['OPTIMIZER_DEADLINE_EXCEEDED'],
    };
    if (!Object.hasOwn(expectedCodes, statusCode))
      throw new F5V2InvalidResponseError(
        'Optimizer returned an undocumented HTTP error status.',
      );
    if (
      expectedCodes[statusCode] &&
      !expectedCodes[statusCode].includes(err.code)
    )
      throw new F5V2InvalidResponseError(
        'Optimizer error code does not match HTTP status.',
      );
    for (const [index, detail] of err.details.entries()) {
      if (!isRecord(detail))
        throw new F5V2InvalidResponseError(
          `Optimizer error details[${index}] is invalid.`,
        );
      exactKeys(detail, ['path', 'message'], `$.error.details[${index}]`);
      if (
        (detail.path !== null && typeof detail.path !== 'string') ||
        typeof detail.message !== 'string'
      )
        throw new F5V2InvalidResponseError(
          `Optimizer error details[${index}] values are invalid.`,
        );
    }
    throw new F5V2UpstreamError(
      `Optimizer rejected F5 v2 request (${err.code}).`,
      err.code,
      statusCode,
    );
  }
}
