import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { URL } from 'node:url';
import canonicalize from 'canonicalize';
import {
  validateF5InputBoundary,
  type F5BoundaryContext,
} from '../plans/f5-input-boundary';
import type { F5InputV1 } from '../plans/f5-input-mapper';
import { parseExactVnd, type ExactVnd } from '../plans/planning-primitives';

export const F5_HTTP_TRANSPORT = Symbol('F5_HTTP_TRANSPORT');
export const F5_HTTP_CONTRACT_VERSION = 'planning-optimizer-http.v1';
export const F5_INPUT_SCHEMA_VERSION = 'f5-offline.1';

type JsonRecord = Record<string, unknown>;
type SolveStatus = 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'TIMEOUT';
type AssignmentMode = 'truck' | 'barge';
type PlanStatus = 'succeeded' | 'feasible' | 'infeasible' | 'timed_out';

export interface F5Provenance {
  data_status: 'synthetic';
  approval_status: 'APPROVED_RESEARCH_ONLY';
  scenario_id: string;
  decision_id: string;
  input_snapshot_sha256: string;
  source_lock_sha256: string;
  precheck_evidence_sha256: string;
}

export interface F5SolveInput {
  request_id: string;
  plan_id: string;
  idempotency_key: string;
  time_budget_s?: number;
  objective_mode: 'cheapest';
  provenance: F5Provenance;
  f5_input: F5InputV1;
  boundary_context: F5BoundaryContext;
  uuid_bindings: {
    shipments: Record<string, string>;
    trips: Record<string, string>;
  };
}

export interface F5HttpRequest {
  contract_version: typeof F5_HTTP_CONTRACT_VERSION;
  input_schema_version: typeof F5_INPUT_SCHEMA_VERSION;
  request_id: string;
  plan_id: string;
  idempotency_key: string;
  input_sha256: string;
  objective_mode: 'cheapest';
  time_budget_s: number;
  provenance: F5Provenance;
  f5_input: F5InputV1;
}

export interface F5MappedAssignment {
  shipmentId: string;
  assignmentMode: AssignmentMode;
  tripId: string | null;
  assignmentCostVnd: string;
  co2eKg: string;
  missProbability: string | null;
}

export interface F5SolveResult {
  requestId: string;
  planId: string;
  idempotencyKey: string;
  inputSha256: string;
  contractVersion: typeof F5_HTTP_CONTRACT_VERSION;
  inputSchemaVersion: typeof F5_INPUT_SCHEMA_VERSION;
  solverVersion: string;
  solveStatus: SolveStatus;
  planStatus: PlanStatus;
  assignments: F5MappedAssignment[];
  openedTripCosts: Array<{ tripId: string; costVnd: string }>;
  metrics: { totalCostVnd: string; totalCo2eKg: string } | null;
  diagnostics: Array<{ code: string; message: string }>;
}

export interface F5TransportRequest {
  url: URL;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  tls?: { cert: Buffer; key: Buffer; ca: Buffer };
}

export interface F5TransportResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

export interface F5HttpTransport {
  post(request: F5TransportRequest): Promise<F5TransportResponse>;
}

export class F5AdapterError extends Error {
  constructor(
    message: string,
    readonly diagnostics: string[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}
export class F5NetworkUnavailableError extends F5AdapterError {}
export class F5HttpTimeoutError extends F5AdapterError {}
export class F5RetryableNotAcceptedError extends F5AdapterError {}
export class F5HttpNonRetryableError extends F5AdapterError {
  constructor(
    message: string,
    readonly statusCode: number,
    diagnostics: string[] = [],
  ) {
    super(message, diagnostics);
  }
}
export class F5InvalidResponseError extends F5AdapterError {}
export class F5UnsupportedContractVersionError extends F5AdapterError {}
export class F5RequestValidationError extends F5AdapterError {}
export class F5AdapterConfigurationError extends F5AdapterError {}

function record(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function exactKeys(
  value: JsonRecord,
  required: string[],
  optional: string[] = [],
  path = '$',
): string[] {
  const errors = required
    .filter((key) => !Object.hasOwn(value, key))
    .map((key) => `${path}.${key} is required.`);
  for (const key of Object.keys(value))
    if (!required.includes(key) && !optional.includes(key))
      errors.push(`${path}.${key} is not allowed.`);
  return errors;
}

function assertJsonValue(value: unknown, path = '$'): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value))
      throw new F5RequestValidationError(
        `${path} is not a finite JSON number.`,
      );
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonValue(item, `${path}[${index}]`));
    return;
  }
  const prototype = record(value)
    ? (Object.getPrototypeOf(value) as object | null)
    : undefined;
  const prototypeConstructor = prototype
    ? (Object.getOwnPropertyDescriptor(prototype, 'constructor')
        ?.value as unknown)
    : undefined;
  const prototypeConstructorName =
    typeof prototypeConstructor === 'function'
      ? (prototypeConstructor as { name?: string }).name
      : undefined;
  const plainPrototype =
    prototype === null ||
    (prototype !== undefined &&
      Object.getPrototypeOf(prototype) === null &&
      prototypeConstructorName === 'Object');
  if (!record(value) || !plainPrototype)
    throw new F5RequestValidationError(
      `${path} must contain plain JSON values.`,
    );
  if (Object.getOwnPropertySymbols(value).length)
    throw new F5RequestValidationError(`${path} must not contain symbol keys.`);
  for (const [key, descriptor] of Object.entries(
    Object.getOwnPropertyDescriptors(value),
  )) {
    if (!('value' in descriptor))
      throw new F5RequestValidationError(
        `${path}.${key} must not be an accessor.`,
      );
    if (descriptor.value === undefined)
      throw new F5RequestValidationError(
        `${path}.${key} must not be undefined.`,
      );
    assertJsonValue(descriptor.value, `${path}.${key}`);
  }
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function isSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

function add(left: ExactVnd, right: ExactVnd): ExactVnd {
  const numerator =
    left.numerator * right.denominator + right.numerator * left.denominator;
  const denominator = left.denominator * right.denominator;
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}

function equalExact(left: ExactVnd, right: ExactVnd): boolean {
  return (
    left.numerator * right.denominator === right.numerator * left.denominator
  );
}

function parseMoney(value: unknown, path: string): ExactVnd {
  if (typeof value !== 'string')
    throw new F5InvalidResponseError(`${path} must be an exact VND string.`);
  try {
    const parsed = parseExactVnd(value);
    if (rationalString(parsed) !== value)
      throw new TypeError('Rational amount must use reduced canonical form.');
    return parsed;
  } catch (error) {
    throw new F5InvalidResponseError(
      `${path} is not a valid exact VND amount.`,
      [error instanceof Error ? error.message : 'invalid VND amount'],
    );
  }
}

function parseDecimal(value: unknown, path: string, scale: number): ExactVnd {
  if (typeof value !== 'string')
    throw new F5InvalidResponseError(`${path} must be a decimal string.`);
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match || (match[2]?.length ?? 0) > scale)
    throw new F5InvalidResponseError(`${path} has invalid decimal precision.`);
  const fractional = match[2] ?? '';
  const denominator = 10n ** BigInt(fractional.length);
  return {
    numerator: BigInt(match[1]) * denominator + BigInt(fractional || '0'),
    denominator,
  };
}

function rationalString(value: ExactVnd): string {
  return value.denominator === 1n
    ? value.numerator.toString()
    : `${value.numerator}/${value.denominator}`;
}

function mapPlanStatus(status: SolveStatus): PlanStatus {
  switch (status) {
    case 'OPTIMAL':
      return 'succeeded';
    case 'FEASIBLE':
      return 'feasible';
    case 'INFEASIBLE':
      return 'infeasible';
    case 'TIMEOUT':
      return 'timed_out';
  }
}

function validateRequest(input: F5SolveInput): F5HttpRequest {
  if (!record(input))
    throw new F5RequestValidationError('Solve input must be an object.');
  const requestKeys = exactKeys(
    input,
    [
      'request_id',
      'plan_id',
      'idempotency_key',
      'objective_mode',
      'provenance',
      'f5_input',
      'boundary_context',
      'uuid_bindings',
    ],
    ['time_budget_s'],
  );
  if (requestKeys.length)
    throw new F5RequestValidationError(
      'Solve input has unsupported fields.',
      requestKeys,
    );
  if (!record(input.f5_input) || !record(input.f5_input.model))
    throw new F5RequestValidationError(
      'f5_input and f5_input.model must be objects.',
    );
  if (input.f5_input.contract_version !== F5_INPUT_SCHEMA_VERSION)
    throw new F5UnsupportedContractVersionError(
      'Unsupported F5 input schema version.',
    );
  if (
    !record(input.boundary_context) ||
    !record(input.uuid_bindings) ||
    !record(input.uuid_bindings.shipments) ||
    !record(input.uuid_bindings.trips)
  )
    throw new F5RequestValidationError(
      'Boundary context and explicit UUID bindings are required.',
    );
  assertJsonValue(input.f5_input, '$.f5_input');
  if (!isUuid(input.request_id) || !isUuid(input.plan_id))
    throw new F5RequestValidationError('request_id and plan_id must be UUIDs.');
  if (
    typeof input.idempotency_key !== 'string' ||
    input.idempotency_key.trim().length === 0
  )
    throw new F5RequestValidationError('idempotency_key is required.');
  if (input.objective_mode !== 'cheapest')
    throw new F5RequestValidationError('Only cheapest objective is supported.');
  const timeBudget = input.time_budget_s ?? 45;
  if (!Number.isInteger(timeBudget) || timeBudget < 1 || timeBudget > 60)
    throw new F5RequestValidationError(
      'time_budget_s must be an integer in [1, 60].',
    );
  if (!record(input.provenance))
    throw new F5RequestValidationError('provenance must be an object.');
  const provenanceErrors = exactKeys(
    input.provenance,
    [
      'data_status',
      'approval_status',
      'scenario_id',
      'decision_id',
      'input_snapshot_sha256',
      'source_lock_sha256',
      'precheck_evidence_sha256',
    ],
    [],
    '$.provenance',
  );
  if (provenanceErrors.length)
    throw new F5RequestValidationError(
      'Invalid provenance envelope.',
      provenanceErrors,
    );
  if (
    input.provenance.data_status !== 'synthetic' ||
    input.provenance.approval_status !== 'APPROVED_RESEARCH_ONLY' ||
    input.provenance.scenario_id !== input.f5_input.scenario_id ||
    input.provenance.scenario_id !==
      input.boundary_context.researchApproval?.scenarioId ||
    input.provenance.decision_id !==
      input.boundary_context.researchApproval?.decisionId ||
    ![
      input.provenance.input_snapshot_sha256,
      input.provenance.source_lock_sha256,
      input.provenance.precheck_evidence_sha256,
    ].every(isSha256)
  )
    throw new F5RequestValidationError(
      'Synthetic provenance must match approved boundary evidence and contain SHA-256 digests.',
    );
  const context: F5BoundaryContext = {
    ...input.boundary_context,
    inputSource: 'planning-request',
    uuidBindings: input.uuid_bindings,
  };
  let boundary: ReturnType<typeof validateF5InputBoundary>;
  try {
    boundary = validateF5InputBoundary(input.f5_input, context);
  } catch (error) {
    throw new F5RequestValidationError('F5 boundary evidence is malformed.', [
      error instanceof Error ? error.message : 'invalid boundary evidence',
    ]);
  }
  if (!boundary.valid)
    throw new F5RequestValidationError(
      'f5_input failed boundary validation.',
      boundary.errors,
    );
  if (input.f5_input.model.locks?.length)
    throw new F5RequestValidationError(
      'Non-empty model.locks are not supported until lock semantics are confirmed for HTTP v1.',
    );
  assertJsonValue(input.f5_input, '$.f5_input');
  const canonical = canonicalize(input.f5_input);
  if (canonical === undefined)
    throw new F5RequestValidationError('f5_input could not be canonicalized.');
  const digest = createHash('sha256').update(canonical, 'utf8').digest('hex');
  return {
    contract_version: F5_HTTP_CONTRACT_VERSION,
    input_schema_version: F5_INPUT_SCHEMA_VERSION,
    request_id: input.request_id,
    plan_id: input.plan_id,
    idempotency_key: input.idempotency_key,
    input_sha256: digest,
    objective_mode: 'cheapest',
    time_budget_s: timeBudget,
    provenance: { ...input.provenance },
    f5_input: input.f5_input,
  };
}

function validateIdBindings(
  input: F5InputV1,
  bindings: F5SolveInput['uuid_bindings'],
): void {
  for (const [kind, ids] of [
    ['shipments', input.model.shipments.map((shipment) => shipment.id)],
    ['trips', input.model.trips.map((trip) => trip.id)],
  ] as const) {
    const mapping = bindings[kind];
    const known = new Set(ids);
    if (Object.keys(mapping).length !== known.size)
      throw new F5RequestValidationError(
        `uuid_bindings.${kind} must bind every and only F5 ID.`,
      );
    const databaseIds = new Set<string>();
    for (const id of known) {
      const databaseId = mapping[id];
      if (!isUuid(databaseId) || databaseIds.has(databaseId.toLowerCase()))
        throw new F5RequestValidationError(
          `uuid_bindings.${kind}.${id} is missing, invalid, or duplicated.`,
        );
      databaseIds.add(databaseId.toLowerCase());
    }
    for (const id of Object.keys(mapping))
      if (!known.has(id))
        throw new F5RequestValidationError(
          `uuid_bindings.${kind}.${id} is not present in f5_input.`,
        );
  }
}

function expectedAssignmentCost(
  input: F5InputV1,
  shipmentId: string,
  option: string,
  tripId: string | null,
): { cost: ExactVnd; co2: bigint; probability: ExactVnd | null } {
  const shipment = input.model.shipments.find(
    (item) => item.id === shipmentId,
  )!;
  const count = BigInt(shipment.n20 + shipment.n40);
  if (option === 'ROAD')
    return {
      cost: {
        numerator: BigInt(shipment.truck_vnd_per_container) * count,
        denominator: 1n,
      },
      co2: BigInt(shipment.truck_kgco2e),
      probability: null,
    };
  const pair = input.model.pairs.find(
    (item) => item.shipment === shipmentId && item.trip === tripId,
  );
  if (!pair)
    throw new F5InvalidResponseError('Assignment has no matching input pair.');
  const penaltyNumerator =
    BigInt(shipment.penalty_vnd_per_container) * BigInt(pair.p_bps) * count;
  const cost = add(
    {
      numerator: BigInt(pair.multimodal_vnd_per_container) * count,
      denominator: 1n,
    },
    { numerator: penaltyNumerator, denominator: 10000n },
  );
  return {
    cost,
    co2: BigInt(pair.kgco2e),
    probability: { numerator: BigInt(pair.p_bps), denominator: 10000n },
  };
}

function validateResponse(
  value: unknown,
  request: F5HttpRequest,
  input: F5SolveInput,
): F5SolveResult {
  if (!record(value))
    throw new F5InvalidResponseError('Response must be a JSON object.');
  const fields = [
    'contract_version',
    'input_schema_version',
    'request_id',
    'plan_id',
    'idempotency_key',
    'input_sha256',
    'solver_version',
    'solve_status',
    'termination_reason',
    'assignments',
    'opened_trip_costs',
    'metrics',
    'diagnostics',
  ];
  const errors = exactKeys(value, fields, [], '$');
  if (errors.length)
    throw new F5InvalidResponseError(
      'Response fields do not match v1.',
      errors,
    );
  if (value.contract_version !== F5_HTTP_CONTRACT_VERSION)
    throw new F5UnsupportedContractVersionError(
      'Unsupported response contract_version.',
    );
  if (value.input_schema_version !== F5_INPUT_SCHEMA_VERSION)
    throw new F5UnsupportedContractVersionError(
      'Unsupported response input_schema_version.',
    );
  for (const key of [
    'request_id',
    'plan_id',
    'idempotency_key',
    'input_sha256',
  ] as const)
    if (value[key] !== request[key])
      throw new F5InvalidResponseError(
        `Response ${key} does not match the request.`,
      );
  if (typeof value.solver_version !== 'string' || !value.solver_version.trim())
    throw new F5InvalidResponseError('solver_version is required.');
  const statuses: SolveStatus[] = [
    'OPTIMAL',
    'FEASIBLE',
    'INFEASIBLE',
    'TIMEOUT',
  ];
  if (!statuses.includes(value.solve_status as SolveStatus))
    throw new F5InvalidResponseError('solve_status is invalid.');
  const status = value.solve_status as SolveStatus;
  const reasonByStatus: Record<SolveStatus, string> = {
    OPTIMAL: 'OPTIMALITY_PROVEN',
    FEASIBLE: 'TIME_LIMIT',
    INFEASIBLE: 'NO_FEASIBLE_SOLUTION',
    TIMEOUT: 'TIME_LIMIT',
  };
  if (value.termination_reason !== reasonByStatus[status])
    throw new F5InvalidResponseError(
      'termination_reason is inconsistent with solve_status.',
    );
  if (
    !Array.isArray(value.assignments) ||
    !Array.isArray(value.opened_trip_costs) ||
    !Array.isArray(value.diagnostics)
  )
    throw new F5InvalidResponseError(
      'assignments, opened_trip_costs and diagnostics must be arrays.',
    );
  const diagnostics: Array<{ code: string; message: string }> =
    value.diagnostics.map((item, index) => {
      if (!record(item))
        throw new F5InvalidResponseError(
          `diagnostics[${index}] must be an object.`,
        );
      const itemErrors = exactKeys(
        item,
        ['code', 'message'],
        [],
        `$.diagnostics[${index}]`,
      );
      if (
        itemErrors.length ||
        typeof item.code !== 'string' ||
        !item.code.trim() ||
        typeof item.message !== 'string'
      )
        throw new F5InvalidResponseError(
          `diagnostics[${index}] is invalid.`,
          itemErrors,
        );
      return { code: item.code, message: item.message };
    });
  if (status === 'INFEASIBLE' || status === 'TIMEOUT') {
    if (
      value.assignments.length ||
      value.opened_trip_costs.length ||
      value.metrics !== null
    )
      throw new F5InvalidResponseError(
        `${status} response must not contain incumbent assignments or metrics.`,
      );
    return {
      requestId: request.request_id,
      planId: request.plan_id,
      idempotencyKey: request.idempotency_key,
      inputSha256: request.input_sha256,
      contractVersion: F5_HTTP_CONTRACT_VERSION,
      inputSchemaVersion: F5_INPUT_SCHEMA_VERSION,
      solverVersion: value.solver_version,
      solveStatus: status,
      planStatus: mapPlanStatus(status),
      assignments: [],
      openedTripCosts: [],
      metrics: null,
      diagnostics,
    };
  }
  if (!record(value.metrics))
    throw new F5InvalidResponseError(
      'metrics is required for a feasible result.',
    );
  const metricErrors = exactKeys(
    value.metrics,
    ['total_cost_vnd', 'total_co2e_kg'],
    [],
    '$.metrics',
  );
  if (metricErrors.length)
    throw new F5InvalidResponseError(
      'metrics fields are invalid.',
      metricErrors,
    );
  validateIdBindings(input.f5_input, input.uuid_bindings);
  const shipmentById = new Map(
    input.f5_input.model.shipments.map((s) => [s.id, s]),
  );
  const tripById = new Map(input.f5_input.model.trips.map((t) => [t.id, t]));
  const seen = new Set<string>();
  const mapped: F5MappedAssignment[] = [];
  let totalCost: ExactVnd = { numerator: 0n, denominator: 1n };
  let totalCo2 = 0n;
  const openedTrips = new Set<string>();
  const tripTeu = new Map<string, bigint>();
  const selectedCharteredTrips = new Set<string>();
  for (const [index, item] of value.assignments.entries()) {
    if (!record(item))
      throw new F5InvalidResponseError(
        `assignments[${index}] must be an object.`,
      );
    const itemErrors = exactKeys(
      item,
      [
        'shipment_id',
        'option',
        'trip_id',
        'assignment_cost_vnd',
        'co2e_kg',
        'miss_probability',
      ],
      [],
      `$.assignments[${index}]`,
    );
    if (itemErrors.length)
      throw new F5InvalidResponseError(
        `assignments[${index}] fields are invalid.`,
        itemErrors,
      );
    if (
      typeof item.shipment_id !== 'string' ||
      !shipmentById.has(item.shipment_id)
    )
      throw new F5InvalidResponseError(
        `assignments[${index}] references an unknown shipment.`,
      );
    const shipmentId = item.shipment_id;
    if (seen.has(shipmentId))
      throw new F5InvalidResponseError(
        `Shipment ${shipmentId} has duplicate assignments.`,
      );
    seen.add(shipmentId);
    if (item.option !== 'ROAD' && item.option !== 'MULTIMODAL')
      throw new F5InvalidResponseError(
        `assignments[${index}].option is invalid.`,
      );
    if (
      item.option === 'ROAD'
        ? item.trip_id !== null
        : typeof item.trip_id !== 'string' || !tripById.has(item.trip_id)
    )
      throw new F5InvalidResponseError(
        `assignments[${index}] has an invalid trip_id for its option.`,
      );
    const tripId =
      item.option === 'MULTIMODAL' ? (item.trip_id as string) : null;
    const expected = expectedAssignmentCost(
      input.f5_input,
      shipmentId,
      item.option,
      tripId,
    );
    const actualCost = parseMoney(
      item.assignment_cost_vnd,
      `assignments[${index}].assignment_cost_vnd`,
    );
    if (!equalExact(actualCost, expected.cost))
      throw new F5InvalidResponseError(
        `assignments[${index}] cost does not reconcile to input coefficients.`,
      );
    if (item.co2e_kg !== expected.co2.toString())
      throw new F5InvalidResponseError(
        `assignments[${index}].co2e_kg does not reconcile to input.`,
      );
    if (expected.probability === null) {
      if (item.miss_probability !== null)
        throw new F5InvalidResponseError(
          `assignments[${index}].miss_probability must be null for ROAD.`,
        );
    } else if (
      !equalExact(
        parseDecimal(
          item.miss_probability,
          `assignments[${index}].miss_probability`,
          4,
        ),
        expected.probability,
      )
    ) {
      throw new F5InvalidResponseError(
        `assignments[${index}].miss_probability does not reconcile to input.`,
      );
    }
    totalCost = add(totalCost, actualCost);
    totalCo2 += expected.co2;
    if (tripId) {
      openedTrips.add(tripId);
      const assignedTeu =
        BigInt(shipmentById.get(shipmentId)!.n20) +
        2n * BigInt(shipmentById.get(shipmentId)!.n40);
      tripTeu.set(tripId, (tripTeu.get(tripId) ?? 0n) + assignedTeu);
      if (tripById.get(tripId)!.chartered) selectedCharteredTrips.add(tripId);
    }
    mapped.push({
      shipmentId: input.uuid_bindings.shipments[shipmentId],
      assignmentMode: item.option === 'ROAD' ? 'truck' : 'barge',
      tripId: tripId ? input.uuid_bindings.trips[tripId] : null,
      assignmentCostVnd: rationalString(actualCost),
      co2eKg: expected.co2.toString(),
      missProbability: expected.probability
        ? rationalString(expected.probability)
        : null,
    });
  }
  if (seen.size !== shipmentById.size)
    throw new F5InvalidResponseError(
      'Assignments must cover every whole shipment exactly once.',
    );
  for (const [tripId, assignedTeu] of tripTeu) {
    if (assignedTeu > BigInt(tripById.get(tripId)!.capacity_teu))
      throw new F5InvalidResponseError(
        `Trip ${tripId} exceeds input capacity_teu.`,
      );
  }
  if (selectedCharteredTrips.size > input.f5_input.model.max_chartered_trips)
    throw new F5InvalidResponseError('Assignments exceed max_chartered_trips.');
  if (totalCo2 > BigInt(input.f5_input.model.emission_cap_kgco2e))
    throw new F5InvalidResponseError('Assignments exceed emission_cap_kgco2e.');
  const openedCosts = new Map<string, ExactVnd>();
  for (const [index, item] of value.opened_trip_costs.entries()) {
    if (!record(item))
      throw new F5InvalidResponseError(
        `opened_trip_costs[${index}] must be an object.`,
      );
    const itemErrors = exactKeys(
      item,
      ['trip_id', 'cost_vnd'],
      [],
      `$.opened_trip_costs[${index}]`,
    );
    if (
      itemErrors.length ||
      typeof item.trip_id !== 'string' ||
      !tripById.has(item.trip_id)
    )
      throw new F5InvalidResponseError(
        `opened_trip_costs[${index}] is invalid.`,
        itemErrors,
      );
    if (openedCosts.has(item.trip_id))
      throw new F5InvalidResponseError(
        `Trip ${item.trip_id} has duplicate opened cost.`,
      );
    const cost = parseMoney(
      item.cost_vnd,
      `opened_trip_costs[${index}].cost_vnd`,
    );
    const expectedTrip = input.f5_input.trip_costs.find(
      (row) => row.trip === item.trip_id,
    );
    const expectedAmount = expectedTrip?.components.reduce(
      (sum, component) => sum + BigInt(component.amount_vnd),
      0n,
    );
    if (
      expectedAmount === undefined ||
      !equalExact(cost, { numerator: expectedAmount, denominator: 1n })
    )
      throw new F5InvalidResponseError(
        `Opened trip cost for ${item.trip_id} does not reconcile to input trip_costs.`,
      );
    openedCosts.set(item.trip_id, cost);
    totalCost = add(totalCost, cost);
  }
  if (
    openedCosts.size !== openedTrips.size ||
    [...openedTrips].some((trip) => !openedCosts.has(trip))
  )
    throw new F5InvalidResponseError(
      'opened_trip_costs must contain exactly one row for each selected trip.',
    );
  const totalCostResponse = parseMoney(
    value.metrics.total_cost_vnd,
    '$.metrics.total_cost_vnd',
  );
  if (!equalExact(totalCostResponse, totalCost))
    throw new F5InvalidResponseError(
      'metrics.total_cost_vnd does not reconcile to assignments and opened trips.',
    );
  const totalCo2Response = parseDecimal(
    value.metrics.total_co2e_kg,
    '$.metrics.total_co2e_kg',
    3,
  );
  if (!equalExact(totalCo2Response, { numerator: totalCo2, denominator: 1n }))
    throw new F5InvalidResponseError(
      'metrics.total_co2e_kg does not reconcile to assignments.',
    );
  return {
    requestId: request.request_id,
    planId: request.plan_id,
    idempotencyKey: request.idempotency_key,
    inputSha256: request.input_sha256,
    contractVersion: F5_HTTP_CONTRACT_VERSION,
    inputSchemaVersion: F5_INPUT_SCHEMA_VERSION,
    solverVersion: value.solver_version,
    solveStatus: status,
    planStatus: mapPlanStatus(status),
    assignments: mapped,
    openedTripCosts: [...openedCosts.entries()].map(([trip, cost]) => ({
      tripId: input.uuid_bindings.trips[trip],
      costVnd: rationalString(cost),
    })),
    metrics: {
      totalCostVnd: rationalString(totalCostResponse),
      totalCo2eKg: value.metrics.total_co2e_kg as string,
    },
    diagnostics,
  };
}

@Injectable()
export class NodeF5HttpTransport implements F5HttpTransport {
  post(request: F5TransportRequest): Promise<F5TransportResponse> {
    return new Promise((resolve, reject) => {
      const client = request.url.protocol === 'https:' ? https : http;
      let settled = false;
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadlineTimer);
        if (
          error.message === 'F5_HTTP_TIMEOUT' ||
          (error as NodeJS.ErrnoException).code === 'ETIMEDOUT'
        )
          reject(new F5HttpTimeoutError('Optimizer HTTP deadline exceeded.'));
        else
          reject(
            new F5NetworkUnavailableError('Optimizer network request failed.', [
              (error as NodeJS.ErrnoException).code ?? error.message,
            ]),
          );
      };
      const req = client.request(
        request.url,
        {
          method: 'POST',
          headers: {
            ...request.headers,
            'Content-Length': Buffer.byteLength(request.body),
          },
          ...(request.tls ?? {}),
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) =>
            chunks.push(Buffer.from(chunk)),
          );
          response.on('error', fail);
          response.on('aborted', () => fail(new Error('F5_RESPONSE_ABORTED')));
          response.on('end', () => {
            if (settled) return;
            settled = true;
            clearTimeout(deadlineTimer);
            resolve({
              statusCode: response.statusCode ?? 0,
              headers: response.headers,
              body: Buffer.concat(chunks).toString('utf8'),
            });
          });
        },
      );
      const deadlineTimer = setTimeout(
        () => req.destroy(new Error('F5_HTTP_TIMEOUT')),
        request.timeoutMs,
      );
      req.on('error', fail);
      req.end(request.body);
    });
  }
}

@Injectable()
export class F5HttpAdapter {
  private readonly configuredTls: F5TransportRequest['tls'];

  constructor(
    private readonly config: ConfigService,
    @Inject(F5_HTTP_TRANSPORT) private readonly transport: F5HttpTransport,
  ) {
    const baseUrl = this.config.get<string>(
      'OPTIMIZER_URL',
      'http://localhost:8001',
    );
    let optimizerUrl: URL;
    try {
      optimizerUrl = new URL(baseUrl);
    } catch {
      throw new F5AdapterConfigurationError('OPTIMIZER_URL is invalid.');
    }
    if (optimizerUrl.protocol === 'https:')
      this.configuredTls = this.loadTlsConfiguration();
  }

  async solve(input: F5SolveInput): Promise<F5SolveResult> {
    const request = validateRequest(input);
    const baseUrl = this.config.get<string>(
      'OPTIMIZER_URL',
      'http://localhost:8001',
    );
    let url: URL;
    try {
      url = new URL('/internal/v1/f5/solve', baseUrl);
    } catch {
      throw new F5AdapterConfigurationError('OPTIMIZER_URL is invalid.');
    }
    if (url.username || url.password || url.search || url.hash)
      throw new F5AdapterConfigurationError(
        'OPTIMIZER_URL must not contain credentials, query parameters, or fragments.',
      );
    const localHttpAllowed =
      url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      this.config.get<boolean>('OPTIMIZER_ALLOW_INSECURE_LOOPBACK', false);
    if (url.protocol !== 'https:' && !localHttpAllowed)
      throw new F5AdapterConfigurationError(
        'Optimizer must use HTTPS; HTTP is allowed only for explicitly enabled loopback development.',
      );
    const tls = this.configuredTls;
    const deadline = Date.now() + request.time_budget_s * 1000 + 15_000;
    let attempt = 0;
    while (true) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0)
        throw new F5HttpTimeoutError('Optimizer HTTP deadline exceeded.');
      const transmittedRequest =
        attempt === 0 ? request : { ...request, request_id: randomUUID() };
      let response: F5TransportResponse;
      try {
        response = await this.transport.post({
          url,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(transmittedRequest),
          timeoutMs: remainingMs,
          ...(tls ? { tls } : {}),
        });
      } catch (error) {
        if (error instanceof F5AdapterError) throw error;
        throw new F5NetworkUnavailableError(
          'Optimizer network request failed.',
        );
      }
      if (response.statusCode === 200) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(response.body) as unknown;
        } catch {
          throw new F5InvalidResponseError('Optimizer returned invalid JSON.');
        }
        return validateResponse(parsed, transmittedRequest, input);
      }
      const envelope = this.parseErrorResponse(
        response.body,
        transmittedRequest,
        response.statusCode,
      );
      if (
        (response.statusCode === 429 || response.statusCode === 503) &&
        envelope.retryable &&
        attempt === 0
      ) {
        attempt += 1;
        const delayMs = this.retryDelay(response.headers['retry-after']);
        if (delayMs === null)
          throw new F5RetryableNotAcceptedError(
            'Optimizer confirmed non-acceptance but returned an invalid Retry-After value.',
            envelope.diagnostics,
          );
        if (delayMs >= deadline - Date.now())
          throw new F5RetryableNotAcceptedError(
            'Optimizer confirmed request was not accepted, but no deadline remains for retry.',
            envelope.diagnostics,
          );
        if (delayMs)
          await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      if (response.statusCode === 429 || response.statusCode === 503)
        if (envelope.retryable)
          throw new F5RetryableNotAcceptedError(
            'Optimizer confirmed non-acceptance, but the single safe retry was exhausted.',
            envelope.diagnostics,
          );
        else
          throw new F5HttpNonRetryableError(
            'Optimizer returned a busy/unavailable response without safe retry confirmation.',
            response.statusCode,
            envelope.diagnostics,
          );
      throw new F5HttpNonRetryableError(
        `Optimizer returned non-retryable HTTP ${response.statusCode}.`,
        response.statusCode,
        envelope.diagnostics,
      );
    }
  }

  private loadTlsConfiguration(): NonNullable<F5TransportRequest['tls']> {
    const certPath = this.config.get<string>('OPTIMIZER_CLIENT_CERT_FILE');
    const keyPath = this.config.get<string>('OPTIMIZER_CLIENT_KEY_FILE');
    const caPath = this.config.get<string>('OPTIMIZER_CA_FILE');
    if (!certPath || !keyPath || !caPath)
      throw new F5AdapterConfigurationError(
        'mTLS client certificate, key, and CA paths are required for HTTPS.',
      );
    try {
      return {
        cert: readFileSync(certPath),
        key: readFileSync(keyPath),
        ca: readFileSync(caPath),
      };
    } catch {
      throw new F5AdapterConfigurationError(
        'Configured mTLS files are unavailable.',
      );
    }
  }

  private parseErrorResponse(
    body: string,
    request: F5HttpRequest,
    statusCode: number,
  ): { retryable: boolean; diagnostics: string[] } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body) as unknown;
    } catch {
      throw new F5InvalidResponseError(
        'Optimizer error response is not valid JSON.',
      );
    }
    if (!record(parsed) || !record(parsed.error))
      throw new F5InvalidResponseError(
        'Optimizer error response has no error object.',
      );
    const envelope = parsed;
    const error = parsed.error;
    const expected = [
      'contract_version',
      'request_id',
      'plan_id',
      'idempotency_key',
      'input_schema_version',
      'input_sha256',
      'error',
    ];
    const envelopeErrors = exactKeys(envelope, expected, [], '$');
    const errorErrors = exactKeys(
      error,
      ['code', 'message', 'retryable', 'details'],
      [],
      '$.error',
    );
    if (envelopeErrors.length || errorErrors.length)
      throw new F5InvalidResponseError(
        'Optimizer error response fields are invalid.',
        [...envelopeErrors, ...errorErrors],
      );
    if (envelope.contract_version !== F5_HTTP_CONTRACT_VERSION)
      throw new F5UnsupportedContractVersionError(
        'Unsupported error contract version.',
      );
    if (envelope.input_schema_version !== F5_INPUT_SCHEMA_VERSION)
      throw new F5UnsupportedContractVersionError(
        'Unsupported error input schema version.',
      );
    for (const key of [
      'request_id',
      'plan_id',
      'idempotency_key',
      'input_sha256',
    ] as const)
      if (envelope[key] !== request[key])
        throw new F5InvalidResponseError(
          `Optimizer error ${key} does not match request.`,
        );
    if (
      typeof error.code !== 'string' ||
      typeof error.message !== 'string' ||
      typeof error.retryable !== 'boolean' ||
      !Array.isArray(error.details)
    )
      throw new F5InvalidResponseError(
        'Optimizer error fields have invalid types.',
      );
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
      ],
      429: ['OPTIMIZER_BUSY'],
      500: ['SOLVER_INTERNAL_ERROR'],
      503: ['OPTIMIZER_UNAVAILABLE'],
      504: ['OPTIMIZER_DEADLINE_EXCEEDED'],
    };
    if (
      expectedCodes[statusCode] !== undefined &&
      !expectedCodes[statusCode].includes(error.code)
    ) {
      throw new F5InvalidResponseError(
        'Optimizer error code does not match HTTP status.',
      );
    }
    const diagnostics = error.details.map((detail, index) => {
      if (!record(detail))
        throw new F5InvalidResponseError(`error.details[${index}] is invalid.`);
      const detailErrors = exactKeys(
        detail,
        ['path', 'message'],
        [],
        `$.error.details[${index}]`,
      );
      if (
        detailErrors.length ||
        (detail.path !== null && typeof detail.path !== 'string') ||
        typeof detail.message !== 'string'
      )
        throw new F5InvalidResponseError(
          `error.details[${index}] is invalid.`,
          detailErrors,
        );
      return typeof detail.path === 'string'
        ? `${detail.path}: ${detail.message}`
        : detail.message;
    });
    return { retryable: error.retryable, diagnostics };
  }

  private retryDelay(value: string | string[] | undefined): number | null {
    if (!value) return 0;
    const raw = Array.isArray(value) ? value[0] : value;
    if (!raw) return 0;
    if (/^\d+$/.test(raw)) {
      const seconds = Number(raw);
      return Number.isFinite(seconds) ? seconds * 1000 : null;
    }
    const date = Date.parse(raw);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
  }
}
