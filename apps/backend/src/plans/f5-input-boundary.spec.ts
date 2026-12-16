import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import {
  decimalToF5BasisPoints,
  F5BoundaryContext,
  validateF5InputBoundary,
} from './f5-input-boundary';

const runDirectory = resolve(
  __dirname,
  '../../../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(runDirectory, file), 'utf8')) as T;

interface CostComponentFixture {
  code: string;
  amount_vnd: number;
  [key: string]: unknown;
}

interface ShipmentFixture {
  id: string;
  n20: number;
  n40: number;
  [key: string]: unknown;
}

interface TripFixture {
  id: string;
  [key: string]: unknown;
}

interface PairFixture {
  shipment: string;
  trip: string;
  [key: string]: unknown;
}

interface ModelFixture {
  beta_bps: number;
  shipments: ShipmentFixture[];
  trips: TripFixture[];
  pairs: PairFixture[];
  [key: string]: unknown;
}

interface CostFixture {
  shipment?: string;
  trip?: string;
  components: CostComponentFixture[];
  [key: string]: unknown;
}

interface F5Fixture {
  seed: number;
  contract_version: string;
  data_status: string;
  model: ModelFixture;
  road_costs: CostFixture[];
  multimodal_costs: CostFixture[];
  trip_costs: CostFixture[];
  [key: string]: unknown;
}

interface ResearchWrapperFixture {
  f5_input: F5Fixture;
  source_bindings: Array<Record<string, unknown>>;
  sidecar: {
    scenario_bindings: F5BoundaryContext['sourceLineage'] extends infer T
      ? T extends { scenarioBindings: infer S }
        ? S
        : never
      : never;
  };
  external_checks: {
    road_times: NonNullable<F5BoundaryContext['prechecks']>['roadTimes'];
    shipment_gross: NonNullable<
      F5BoundaryContext['prechecks']
    >['shipmentGross'];
    trip_weight_budgets: NonNullable<
      F5BoundaryContext['prechecks']
    >['tripWeightBudgets'];
  };
}

interface DecisionFixture {
  status: 'APPROVED_RESEARCH_ONLY';
  scenario_id: string;
  decision_id: string;
}

interface ValidationFixture {
  icd_loading_checks: Array<{
    shipment: string;
    trip: string;
    status: string;
    basis: string;
  }>;
}

const approvedWrapper = readJson<ResearchWrapperFixture>(
  'tv1_input.approved.json',
);
const approvedInput = approvedWrapper.f5_input;
const approvedInputBytes = readFileSync(resolve(runDirectory, 'f5_input.json'));
const approvedInputSha = readFileSync(
  resolve(runDirectory, 'f5_input.sha256'),
  'utf8',
)
  .trim()
  .split(/\s+/)[0];
const sourceLock =
  readJson<Record<string, { sha256: string }>>('source_lock.json');
const decision = readJson<DecisionFixture>('decision.json');
const validation = readJson<ValidationFixture>('validation.json');

function researchContext(): F5BoundaryContext {
  return {
    usage: 'research',
    inputSource: 'pinned-fixture',
    researchApproval: {
      status: decision.status,
      scenarioId: decision.scenario_id,
      decisionId: decision.decision_id,
    },
    sourceLineage: {
      sourceLock: Object.fromEntries(
        Object.entries(sourceLock).map(([path, record]) => [
          path,
          record.sha256,
        ]),
      ),
      sourceBindings: approvedWrapper.source_bindings,
      scenarioBindings: approvedWrapper.sidecar.scenario_bindings,
    },
    prechecks: {
      roadTimes: approvedWrapper.external_checks.road_times,
      shipmentGross: approvedWrapper.external_checks.shipment_gross,
      tripWeightBudgets: approvedWrapper.external_checks.trip_weight_budgets,
      icdLoadingChecks: validation.icd_loading_checks.map((check) => ({
        shipment: check.shipment,
        trip: check.trip,
        status: check.status,
        basis: check.basis,
      })),
    },
  };
}

const clone = <T>(value: T): T => structuredClone(value);

describe('F5 input boundary validation', () => {
  it('accepts the pinned BASE research input with explicit evidence', () => {
    expect(createHash('sha256').update(approvedInputBytes).digest('hex')).toBe(
      approvedInputSha,
    );
    const result = validateF5InputBoundary(approvedInput, researchContext());
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(
      Object.values(result.containerLoads).reduce(
        (sum, load) => sum + load.totalTeu,
        0,
      ),
    ).toBe(38);
    expect(
      Object.values(result.containerLoads).reduce(
        (sum, load) => sum + load.containerCount,
        0,
      ),
    ).toBe(25);
  });

  it('reports missing required envelope and model fields', () => {
    const input = clone(approvedInput);
    delete (input as Record<string, unknown>).seed;
    delete (input.model as Record<string, unknown>).beta_bps;

    const result = validateF5InputBoundary(input, researchContext());

    expect(result.valid).toBe(false);
    expect(result.errors).toContain('$.seed is required.');
    expect(result.errors).toContain('$.model.beta_bps is required.');
  });

  it('rejects unsupported extra fields at root and nested levels', () => {
    const input = clone(approvedInput);
    input.extra = true;
    input.model.shipments[0].teu = 1;

    const errors = validateF5InputBoundary(input, researchContext()).errors;

    expect(errors).toContain('$.extra is not allowed.');
    expect(errors).toContain('$.model.shipments[0].teu is not allowed.');
  });

  it('rejects an unsupported F5 schema version', () => {
    const input = clone(approvedInput);
    input.contract_version = 'planning-optimizer-http.v1';

    expect(validateF5InputBoundary(input, researchContext()).errors).toContain(
      '$.contract_version must equal f5-offline.1.',
    );
  });

  it('rejects missing, duplicate, or foreign shipment/trip/pair references', () => {
    const input = clone(approvedInput);
    input.model.pairs[0].shipment = 'UNKNOWN';
    input.model.pairs[1].trip = 'UNKNOWN';
    input.model.pairs[2] = clone(input.model.pairs[0]);
    input.model.pairs.pop();

    const errors = validateF5InputBoundary(input, researchContext()).errors;

    expect(errors.some((error) => error.includes('unknown ID'))).toBe(true);
    expect(errors.some((error) => error.includes('duplicates'))).toBe(true);
    expect(errors.some((error) => error.includes('missing'))).toBe(true);
  });

  it('rejects duplicate external shipment and trip IDs', () => {
    const input = clone(approvedInput);
    input.model.shipments[1].id = input.model.shipments[0].id;
    input.model.trips[1].id = input.model.trips[0].id;

    const errors = validateF5InputBoundary(input, researchContext()).errors;

    expect(
      errors.some((error) =>
        error.includes('$.model.shipments[1].id duplicates'),
      ),
    ).toBe(true);
    expect(
      errors.some((error) => error.includes('$.model.trips[1].id duplicates')),
    ).toBe(true);
  });

  it('rejects invalid container counts and non-positive shipment loads', () => {
    const input = clone(approvedInput);
    input.model.shipments[0].n20 = -1;
    input.model.shipments[1].n20 = 0;
    input.model.shipments[1].n40 = 0;
    input.model.shipments[2].n20 = 1.5;

    const errors = validateF5InputBoundary(input, researchContext()).errors;

    expect(
      errors.some((error) => error.includes('n20 must be an exact integer')),
    ).toBe(true);
    expect(
      errors.some((error) => error.includes('at least one container')),
    ).toBe(true);
  });

  it('rejects mixed-size lots when a single per-container coefficient is ambiguous', () => {
    const input = clone(approvedInput);
    input.model.shipments[0].n40 = 1;

    expect(
      validateF5InputBoundary(input, researchContext()).errors.some((error) =>
        error.includes('mixes 20FT and 40FT'),
      ),
    ).toBe(true);
  });

  it('checks TEU capacity arithmetic and the even-capacity F5 rule', () => {
    const input = clone(approvedInput);
    input.model.trips[0].capacity_teu = 47;

    const result = validateF5InputBoundary(input, researchContext());
    expect(result.errors).toContain(
      '$.model.trips[0].capacity_teu must be even for f5-offline.1.',
    );
    expect(
      Object.values(result.containerLoads).reduce(
        (total, load) => total + load.totalTeu,
        0,
      ),
    ).toBe(38);
  });

  it('rejects invalid bps and seed bounds', () => {
    const input = clone(approvedInput);
    input.model.beta_bps = 10001;
    input.seed = 2_147_483_648;

    const errors = validateF5InputBoundary(input, researchContext()).errors;

    expect(
      errors.some((error) =>
        error.includes('beta_bps must be an exact integer in [0, 10000]'),
      ),
    ).toBe(true);
    expect(
      errors.some((error) =>
        error.includes('seed must be an exact integer in [0, 2147483647]'),
      ),
    ).toBe(true);
  });

  it('converts decimal beta to bps exactly and refuses rounding', () => {
    expect(decimalToF5BasisPoints('0.1000')).toBe(1000);
    expect(decimalToF5BasisPoints('1')).toBe(10000);
    expect(() => decimalToF5BasisPoints('0.25001')).toThrow(/DB scale 4/);
    expect(() => decimalToF5BasisPoints('1.0001')).toThrow(
      /10000 basis points/,
    );
  });

  it('rejects monetary values outside exact JSON integer range and mismatched cost totals', () => {
    const unsafe = clone(approvedInput);
    unsafe.road_costs[0].components[0].amount_vnd = Number.MAX_SAFE_INTEGER + 1;
    expect(
      validateF5InputBoundary(unsafe, researchContext()).errors.some((error) =>
        error.includes('amount_vnd must be an exact integer'),
      ),
    ).toBe(true);

    const mismatch = clone(approvedInput);
    mismatch.road_costs[0].components[0].amount_vnd += 1;
    expect(
      validateF5InputBoundary(mismatch, researchContext()).errors,
    ).toContain(
      '$.road_costs total does not match F5 coefficient for SYN_KCN001_20.',
    );
  });

  it('rejects missing cost component arrays and duplicate component codes', () => {
    const missing = clone(approvedInput);
    missing.trip_costs = [];
    expect(
      validateF5InputBoundary(missing, researchContext()).errors.some((error) =>
        error.includes('missing required cost components'),
      ),
    ).toBe(true);

    const duplicate = clone(approvedInput);
    duplicate.road_costs[0].components.push(
      clone(duplicate.road_costs[0].components[0]),
    );
    expect(
      validateF5InputBoundary(duplicate, researchContext()).errors.some(
        (error) => error.includes('code duplicates'),
      ),
    ).toBe(true);

    const missingTripReference = clone(approvedInput);
    delete missingTripReference.multimodal_costs[0].trip;
    expect(
      validateF5InputBoundary(missingTripReference, researchContext()).errors,
    ).toContain('$.multimodal_costs[0].trip is required.');

    const unsupportedRoadReference = clone(approvedInput);
    unsupportedRoadReference.road_costs[0].trip = 'SYN_J1';
    expect(
      validateF5InputBoundary(unsupportedRoadReference, researchContext())
        .errors,
    ).toContain('$.road_costs[0].trip is not allowed.');
  });

  it('rejects provenance mismatch, production use, and missing approval lineage', () => {
    const mismatch = clone(approvedInput);
    mismatch.data_status = 'estimated';
    expect(validateF5InputBoundary(mismatch, researchContext()).valid).toBe(
      false,
    );

    const production = researchContext();
    production.usage = 'production';
    expect(validateF5InputBoundary(approvedInput, production).errors).toContain(
      'f5-offline.1 accepts synthetic inputs only; production use is blocked.',
    );

    const unapproved = researchContext();
    unapproved.researchApproval = undefined;
    expect(validateF5InputBoundary(approvedInput, unapproved).errors).toContain(
      'A matching APPROVED_RESEARCH_ONLY decision is required.',
    );
  });

  it('requires valid UUID bindings for planning-request external IDs', () => {
    const context = researchContext();
    context.inputSource = 'planning-request';
    context.uuidBindings = {
      shipments: Object.fromEntries(
        approvedInput.model.shipments.map((shipment, index) => [
          shipment.id,
          index === 0
            ? 'not-a-uuid'
            : `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        ]),
      ),
      trips: Object.fromEntries(
        approvedInput.model.trips.map((trip, index) => [
          trip.id,
          `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        ]),
      ),
    };

    expect(
      validateF5InputBoundary(approvedInput, context).errors.some((error) =>
        error.includes('must bind to a valid UUID'),
      ),
    ).toBe(true);
  });

  it('fails closed when road, gross, or ICD precheck evidence is missing or failing', () => {
    const context = researchContext();
    delete context.prechecks?.roadTimes[approvedInput.model.shipments[0].id];
    context.prechecks!.icdLoadingChecks[0].status = 'FAIL';
    context.prechecks!.tripWeightBudgets.SYN_J1.available_container_gross_kg = 1;

    const errors = validateF5InputBoundary(approvedInput, context).errors;

    expect(
      errors.some((error) =>
        error.includes('roadTimes.SYN_KCN001_20 is missing'),
      ),
    ).toBe(true);
    expect(
      errors.some((error) =>
        error.includes('icdLoadingChecks[0] is missing, failed'),
      ),
    ).toBe(true);
    expect(
      errors.some((error) =>
        error.includes('conservative all-shipments gross check'),
      ),
    ).toBe(true);
  });

  it('rejects invalid UUID aliases that map multiple F5 lots to one DB shipment', () => {
    const context = researchContext();
    context.inputSource = 'planning-request';
    const shipmentBindings = Object.fromEntries(
      approvedInput.model.shipments.map((shipment, index) => [
        shipment.id,
        `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      ]),
    );
    shipmentBindings[approvedInput.model.shipments[1].id] =
      shipmentBindings[approvedInput.model.shipments[0].id];
    context.uuidBindings = {
      shipments: shipmentBindings,
      trips: Object.fromEntries(
        approvedInput.model.trips.map((trip, index) => [
          trip.id,
          `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
        ]),
      ),
    };

    expect(
      validateF5InputBoundary(approvedInput, context).errors.some((error) =>
        error.includes('bind more than one F5 ID to the same DB UUID'),
      ),
    ).toBe(true);
  });
});
