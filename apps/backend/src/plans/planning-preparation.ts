import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  decimalToF5BasisPoints,
  validateF5InputBoundary,
  type F5BoundaryContext,
} from './f5-input-boundary';
import {
  F5InputMappingError,
  mapPlanningInputToF5,
  type F5InputMapperRequest,
  type F5InputV1,
} from './f5-input-mapper';

export type PlanningPreparationIssueCode =
  | 'REQUEST_INVALID'
  | 'OBJECTIVE_UNSUPPORTED'
  | 'REFERENCE_INVALID'
  | 'NUMERIC_INVALID'
  | 'PROVENANCE_INVALID'
  | 'SOURCE_BINDING_INVALID'
  | 'PRECHECK_FAILED'
  | 'F5_INPUT_INVALID';

export interface PlanningPreparationIssue {
  code: PlanningPreparationIssueCode;
  path: string | null;
  message: string;
}

export class PlanningPreparationError extends Error {
  constructor(readonly issues: PlanningPreparationIssue[]) {
    super(
      `Planning preparation failed: ${issues.map((issue) => issue.message).join(' ')}`,
    );
    this.name = 'PlanningPreparationError';
  }
}

/** Internal preparation input. This is deliberately not a public HTTP DTO. */
export interface PlanningCreateRequestV1 {
  shipmentIds: string[];
  bargeTripIds: string[];
  objectiveMode: string;
  riskBeta: string;
  emissionLimitKg: string | null;
  maxCharteredTrips: number | null;
  randomSeed: string;
  windowStart: string;
  windowEnd: string;
  basedOnPlanId?: string | null;
}

export interface PlanningPreparationInput {
  request: PlanningCreateRequestV1;
  mapperRequest: F5InputMapperRequest;
  capturedAt: string;
}

export interface PlanningInputSnapshotV1 {
  snapshotVersion: 'planning-input-snapshot.v1';
  capturedAt: string;
  requestFingerprint: string;
  request: {
    shipmentIds: string[];
    bargeTripIds: string[];
    objectiveMode: 'cheapest';
    riskBeta: string;
    emissionLimitKg: string;
    maxCharteredTrips: number;
    randomSeed: string;
    windowStart: string;
    windowEnd: string;
    basedOnPlanId: string | null;
  };
  f5InputSchemaVersion: 'f5-offline.1';
  f5Input: F5InputV1;
  uuidBindings: {
    shipments: Record<string, string>;
    trips: Record<string, string>;
  };
  researchApproval: {
    status: 'APPROVED_RESEARCH_ONLY';
    scenarioId: string;
    decisionId: string;
  };
  sourceLineage: NonNullable<F5BoundaryContext['sourceLineage']>;
  prechecks: NonNullable<F5BoundaryContext['prechecks']>;
  containerLoads: Record<string, { containerCount: number; totalTeu: number }>;
}

export interface PlanningPreparationResult {
  snapshot: Readonly<PlanningInputSnapshotV1>;
  snapshotJson: string;
  snapshotSha256: string;
  requestFingerprint: string;
}

export type DuplicateFingerprintDecision = 'REPLAY_EXISTING' | 'CONFLICT';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

function fail(
  code: PlanningPreparationIssueCode,
  path: string,
  message: string,
): never {
  throw new PlanningPreparationError([{ code, path, message }]);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertRequestShape(
  value: unknown,
): asserts value is PlanningCreateRequestV1 {
  if (!record(value))
    fail('REQUEST_INVALID', '$', 'Request must be an object.');
  const allowed = new Set([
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
  ]);
  const unknown = Object.keys(value).filter((key) => !allowed.has(key));
  if (unknown.length)
    fail(
      'REQUEST_INVALID',
      '$',
      `Unsupported request fields: ${unknown.join(', ')}.`,
    );
}

function normalizedIds(value: unknown, path: string): string[] {
  if (!Array.isArray(value) || value.length === 0)
    fail('REQUEST_INVALID', path, `${path} must be a non-empty UUID array.`);
  const ids = value as unknown[];
  const seen = new Set<string>();
  for (const [index, id] of ids.entries()) {
    if (typeof id !== 'string' || !UUID_PATTERN.test(id))
      fail(
        'REFERENCE_INVALID',
        `${path}[${index}]`,
        'Reference must be a UUID.',
      );
    if (seen.has(id.toLowerCase()))
      fail(
        'REFERENCE_INVALID',
        `${path}[${index}]`,
        `Duplicate reference ${id}.`,
      );
    seen.add(id.toLowerCase());
  }
  return (ids as string[]).map((id) => id.toLowerCase()).sort();
}

function exactIntegerString(
  value: unknown,
  path: string,
  maximum: bigint,
): string {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value))
    fail(
      'NUMERIC_INVALID',
      path,
      `${path} must be a canonical non-negative integer string.`,
    );
  const exact = BigInt(value);
  if (exact > maximum)
    fail(
      'NUMERIC_INVALID',
      path,
      `${path} exceeds the supported integer bound.`,
    );
  return exact.toString();
}

function exactWholeDecimalKg(value: unknown): string {
  if (typeof value !== 'string')
    fail(
      'NUMERIC_INVALID',
      'emissionLimitKg',
      'emissionLimitKg must be an exact decimal string.',
    );
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(value);
  if (!match)
    fail(
      'NUMERIC_INVALID',
      'emissionLimitKg',
      'emissionLimitKg must be a non-negative decimal.',
    );
  if (match[2] && /[1-9]/.test(match[2]))
    fail(
      'NUMERIC_INVALID',
      'emissionLimitKg',
      'f5-offline.1 requires an exact integer kg emission cap; rounding is unsupported.',
    );
  const integer = BigInt(match[1]);
  if (integer > 999_999_999_999_999n)
    fail(
      'NUMERIC_INVALID',
      'emissionLimitKg',
      'Integer emissionLimitKg must fit Prisma Decimal(18,3) and the exact JSON integer range.',
    );
  return integer.toString();
}

function canonicalRiskBeta(value: unknown): string {
  if (typeof value !== 'string')
    fail('NUMERIC_INVALID', 'riskBeta', 'riskBeta must be a decimal string.');
  let bps: number;
  try {
    bps = decimalToF5BasisPoints(value);
  } catch (error) {
    fail(
      'NUMERIC_INVALID',
      'riskBeta',
      error instanceof Error ? error.message : 'riskBeta is invalid.',
    );
  }
  return `${Math.floor(bps / 10000)}.${String(bps % 10000).padStart(4, '0')}`;
}

function validateTimestamp(value: unknown, path: string): void {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ||
    !Number.isFinite(Date.parse(value))
  )
    fail('REQUEST_INVALID', path, `${path} must be a valid UTC timestamp.`);
}

function canonicalWindowTimestamp(value: unknown, path: string): string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
  )
    fail(
      'REQUEST_INVALID',
      path,
      `${path} must be a UTC timestamp with at most millisecond precision.`,
    );
  const date = new Date(value);
  const canonical = value.replace(
    /(?:\.(\d{1,3}))?Z$/,
    (_, fraction?: string) => `.${(fraction ?? '').padEnd(3, '0')}Z`,
  );
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== canonical)
    fail('REQUEST_INVALID', path, `${path} must be a valid UTC timestamp.`);
  return canonical;
}

function jcs(value: unknown): string {
  const canonical = canonicalize(value);
  if (canonical === undefined)
    fail(
      'REQUEST_INVALID',
      '$',
      'Value cannot be serialized using RFC 8785 JCS.',
    );
  return canonical;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function deepFreeze<T>(value: T): Readonly<T> {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value as Record<string, unknown>))
      deepFreeze(nested);
  }
  return value;
}

function assertJsonCompatible(
  value: unknown,
  path = '$',
  visited = new Set<object>(),
): void {
  if (value === null || typeof value === 'string' || typeof value === 'boolean')
    return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value))
      fail('REQUEST_INVALID', path, `${path} must be a finite JSON number.`);
    return;
  }
  if (typeof value !== 'object')
    fail('REQUEST_INVALID', path, `${path} is not representable as JSON.`);
  if (visited.has(value))
    fail('REQUEST_INVALID', path, `${path} contains a circular reference.`);
  visited.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, index) =>
      assertJsonCompatible(item, `${path}[${index}]`, visited),
    );
  } else {
    const prototype = Object.getPrototypeOf(value) as object | null;
    const constructor = prototype
      ? (Object.getOwnPropertyDescriptor(prototype, 'constructor')
          ?.value as unknown)
      : undefined;
    const plainPrototype =
      prototype === null ||
      (prototype !== null &&
        Object.getPrototypeOf(prototype) === null &&
        typeof constructor === 'function' &&
        constructor.name === 'Object' &&
        !Object.hasOwn(prototype, 'toJSON'));
    if (!plainPrototype)
      fail('REQUEST_INVALID', path, `${path} must be a plain JSON object.`);
    if (Object.getOwnPropertySymbols(value).length)
      fail('REQUEST_INVALID', path, `${path} must not contain symbol keys.`);
    for (const [key, descriptor] of Object.entries(
      Object.getOwnPropertyDescriptors(value),
    )) {
      if (!('value' in descriptor) || descriptor.value === undefined)
        fail(
          'REQUEST_INVALID',
          `${path}.${key}`,
          `${path}.${key} must be an explicit JSON value.`,
        );
      assertJsonCompatible(descriptor.value, `${path}.${key}`, visited);
    }
  }
  visited.delete(value);
}

export function assertPlanningSnapshotJsonCompatible(value: unknown): void {
  assertJsonCompatible(value);
}

function mapMapperError(message: string): PlanningPreparationIssue {
  if (/objectiveMode/.test(message))
    return { code: 'OBJECTIVE_UNSUPPORTED', path: 'objectiveMode', message };
  if (
    /APPROVED_RESEARCH_ONLY|production use|synthetic data only/i.test(message)
  )
    return { code: 'PROVENANCE_INVALID', path: 'provenance', message };
  if (/sourceLineage|source binding|sourceLock|scenarioBindings/i.test(message))
    return { code: 'SOURCE_BINDING_INVALID', path: 'sourceLineage', message };
  if (/precheck|cutoff|gross check|ICD/i.test(message))
    return { code: 'PRECHECK_FAILED', path: 'prechecks', message };
  if (
    /uuidBindings|database ID|external ID|references an unknown ID/i.test(
      message,
    )
  )
    return { code: 'REFERENCE_INVALID', path: 'references', message };
  if (/fractional|integer range|basis points|seed/i.test(message))
    return { code: 'NUMERIC_INVALID', path: 'numeric', message };
  return { code: 'F5_INPUT_INVALID', path: 'f5Input', message };
}

function requestFingerprintBody(request: PlanningInputSnapshotV1['request']) {
  return {
    version: 'planning-create-request.v1',
    f5InputSchemaVersion: 'f5-offline.1',
    shipmentIds: request.shipmentIds,
    bargeTripIds: request.bargeTripIds,
    objectiveMode: request.objectiveMode,
    riskBeta: request.riskBeta,
    emissionLimitKg: request.emissionLimitKg,
    maxCharteredTrips: request.maxCharteredTrips,
    randomSeed: request.randomSeed,
    windowStart: request.windowStart,
    windowEnd: request.windowEnd,
    basedOnPlanId: request.basedOnPlanId,
  };
}

export function computePlanningRequestFingerprint(
  request: PlanningInputSnapshotV1['request'],
): string {
  return sha256(jcs(requestFingerprintBody(request)));
}

/** Prepares an immutable, validated snapshot from explicit backend-side values only. */
export function preparePlanningInput(
  input: PlanningPreparationInput,
): PlanningPreparationResult {
  assertRequestShape(input?.request);
  const request = input.request;
  if (request.objectiveMode !== 'cheapest')
    fail(
      'OBJECTIVE_UNSUPPORTED',
      'objectiveMode',
      'Only cheapest is representable by f5-offline.1.',
    );
  const shipmentIds = normalizedIds(request.shipmentIds, 'shipmentIds');
  const bargeTripIds = normalizedIds(request.bargeTripIds, 'bargeTripIds');
  const riskBeta = canonicalRiskBeta(request.riskBeta);
  const emissionLimitKg = exactWholeDecimalKg(request.emissionLimitKg);
  if (
    typeof request.maxCharteredTrips !== 'number' ||
    !Number.isSafeInteger(request.maxCharteredTrips) ||
    request.maxCharteredTrips < 0
  )
    fail(
      'NUMERIC_INVALID',
      'maxCharteredTrips',
      'maxCharteredTrips must be a non-negative exact integer.',
    );
  const randomSeed = exactIntegerString(
    request.randomSeed,
    'randomSeed',
    2_147_483_647n,
  );
  const windowStart = canonicalWindowTimestamp(
    request.windowStart,
    'windowStart',
  );
  const windowEnd = canonicalWindowTimestamp(request.windowEnd, 'windowEnd');
  if (windowEnd <= windowStart)
    fail(
      'REQUEST_INVALID',
      'windowEnd',
      'windowEnd must be after windowStart.',
    );
  const basedOnPlanId = request.basedOnPlanId ?? null;
  if (basedOnPlanId !== null && !UUID_PATTERN.test(basedOnPlanId))
    fail(
      'REFERENCE_INVALID',
      'basedOnPlanId',
      'basedOnPlanId must be a UUID or null.',
    );
  if (basedOnPlanId !== null)
    fail(
      'REFERENCE_INVALID',
      'basedOnPlanId',
      'basedOnPlanId existence must be verified against PostgreSQL by a future API layer.',
    );
  validateTimestamp(input.capturedAt, 'capturedAt');

  const mapper = input.mapperRequest;
  if (mapper.objectiveMode !== request.objectiveMode)
    fail(
      'OBJECTIVE_UNSUPPORTED',
      'mapperRequest.objectiveMode',
      'Mapped objective does not match the create request.',
    );
  const mapperShipmentIds = mapper.shipments
    .map((shipment) => shipment.databaseId.toLowerCase())
    .sort();
  const mapperTripIds = mapper.trips
    .map((trip) => trip.databaseId.toLowerCase())
    .sort();
  if (
    shipmentIds.length !== mapperShipmentIds.length ||
    shipmentIds.some((id, index) => id !== mapperShipmentIds[index])
  )
    fail(
      'REFERENCE_INVALID',
      'shipmentIds',
      'Selected shipments do not exactly match verified backend-side shipment records.',
    );
  if (
    bargeTripIds.length !== mapperTripIds.length ||
    bargeTripIds.some((id, index) => id !== mapperTripIds[index])
  )
    fail(
      'REFERENCE_INVALID',
      'bargeTripIds',
      'Selected trips do not exactly match verified backend-side trip records.',
    );

  let requestBetaBps: number;
  try {
    requestBetaBps = decimalToF5BasisPoints(request.riskBeta);
  } catch {
    fail(
      'NUMERIC_INVALID',
      'riskBeta',
      'riskBeta cannot be represented as exact F5 basis points.',
    );
  }
  if (mapper.model.betaBps !== requestBetaBps)
    fail(
      'NUMERIC_INVALID',
      'riskBeta',
      'Mapper beta_bps does not match riskBeta.',
    );
  if (String(mapper.model.emissionCapKgco2e) !== emissionLimitKg)
    fail(
      'NUMERIC_INVALID',
      'emissionLimitKg',
      'Mapper emission cap does not match emissionLimitKg.',
    );
  if (mapper.model.maxCharteredTrips !== request.maxCharteredTrips)
    fail(
      'NUMERIC_INVALID',
      'maxCharteredTrips',
      'Mapper charter limit does not match the request.',
    );
  if (mapper.seed !== Number(randomSeed))
    fail(
      'NUMERIC_INVALID',
      'randomSeed',
      'Mapper seed does not match the request seed.',
    );
  if (mapper.dataStatus !== 'synthetic')
    fail(
      'PROVENANCE_INVALID',
      'dataStatus',
      'Only explicitly synthetic research inputs are supported.',
    );
  if (
    mapper.boundaryContext.usage !== 'research' ||
    mapper.boundaryContext.researchApproval?.status !==
      'APPROVED_RESEARCH_ONLY' ||
    mapper.boundaryContext.researchApproval.scenarioId !== mapper.scenarioId ||
    mapper.boundaryContext.researchApproval.decisionId.trim() === ''
  )
    fail(
      'PROVENANCE_INVALID',
      'boundaryContext.researchApproval',
      'A matching APPROVED_RESEARCH_ONLY decision is required.',
    );

  let mapped: ReturnType<typeof mapPlanningInputToF5>;
  try {
    mapped = mapPlanningInputToF5(mapper);
  } catch (error) {
    if (error instanceof F5InputMappingError)
      throw new PlanningPreparationError(error.errors.map(mapMapperError));
    throw error;
  }
  const validated = validateF5InputBoundary(mapped.payload, {
    ...mapper.boundaryContext,
    uuidBindings: mapped.uuidBindings,
  });
  if (!validated.valid)
    throw new PlanningPreparationError(validated.errors.map(mapMapperError));

  const normalizedRequest = {
    shipmentIds,
    bargeTripIds,
    objectiveMode: 'cheapest' as const,
    riskBeta,
    emissionLimitKg,
    maxCharteredTrips: request.maxCharteredTrips,
    randomSeed,
    windowStart,
    windowEnd,
    basedOnPlanId: null,
  };
  const requestFingerprint =
    computePlanningRequestFingerprint(normalizedRequest);
  const snapshot: PlanningInputSnapshotV1 = {
    snapshotVersion: 'planning-input-snapshot.v1',
    capturedAt: input.capturedAt,
    requestFingerprint,
    request: normalizedRequest,
    f5InputSchemaVersion: 'f5-offline.1',
    f5Input: mapped.payload,
    uuidBindings: mapped.uuidBindings,
    researchApproval: {
      status: 'APPROVED_RESEARCH_ONLY',
      scenarioId: mapper.boundaryContext.researchApproval.scenarioId,
      decisionId: mapper.boundaryContext.researchApproval.decisionId,
    },
    sourceLineage: mapper.boundaryContext.sourceLineage!,
    prechecks: mapper.boundaryContext.prechecks!,
    containerLoads: validated.containerLoads,
  };
  assertJsonCompatible(snapshot);
  const snapshotJson = jcs(snapshot);
  const immutableSnapshot = deepFreeze(
    JSON.parse(snapshotJson) as PlanningInputSnapshotV1,
  );
  return {
    snapshot: immutableSnapshot,
    snapshotJson,
    snapshotSha256: sha256(snapshotJson),
    requestFingerprint,
  };
}

/** Compares fingerprints without keeping process-local idempotency state. */
export function comparePlanningRequestFingerprints(
  existingFingerprint: string,
  incomingFingerprint: string,
): DuplicateFingerprintDecision {
  if (
    !SHA256_PATTERN.test(existingFingerprint) ||
    !SHA256_PATTERN.test(incomingFingerprint)
  )
    fail(
      'REQUEST_INVALID',
      'requestFingerprint',
      'Fingerprints must be lowercase SHA-256 hex strings.',
    );
  return existingFingerprint === incomingFingerprint
    ? 'REPLAY_EXISTING'
    : 'CONFLICT';
}

export class PlanningPreparationService {
  prepare(input: PlanningPreparationInput): PlanningPreparationResult {
    return preparePlanningInput(input);
  }
}
