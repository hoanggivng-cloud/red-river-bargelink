import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { F5BoundaryContext } from './f5-input-boundary';
import type { F5InputV1, F5InputMapperRequest } from './f5-input-mapper';
import {
  comparePlanningRequestFingerprints,
  PlanningPreparationError,
  preparePlanningInput,
  PlanningPreparationService,
  type PlanningPreparationInput,
} from './planning-preparation';

const runDirectory = resolve(
  __dirname,
  '../../../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(runDirectory, file), 'utf8')) as T;
const fixture = readJson<F5InputV1>('f5_input.json');
const wrapper = readJson<{
  source_bindings: Array<Record<string, unknown>>;
  sidecar: {
    scenario_bindings: NonNullable<
      F5BoundaryContext['sourceLineage']
    >['scenarioBindings'];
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
}>('tv1_input.approved.json');
const sourceLock =
  readJson<Record<string, { sha256: string }>>('source_lock.json');
const decision = readJson<{
  status: 'APPROVED_RESEARCH_ONLY';
  scenario_id: string;
  decision_id: string;
}>('decision.json');
const validation = readJson<{
  icd_loading_checks: NonNullable<
    F5BoundaryContext['prechecks']
  >['icdLoadingChecks'];
}>('validation.json');

const uuid = (index: number): string =>
  `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const clone = <T>(value: T): T => structuredClone(value);

function boundaryContext(): F5BoundaryContext {
  return {
    usage: 'research',
    inputSource: 'planning-request',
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
      sourceBindings: clone(wrapper.source_bindings),
      scenarioBindings: clone(wrapper.sidecar.scenario_bindings),
    },
    prechecks: {
      roadTimes: clone(wrapper.external_checks.road_times),
      shipmentGross: clone(wrapper.external_checks.shipment_gross),
      tripWeightBudgets: clone(wrapper.external_checks.trip_weight_budgets),
      icdLoadingChecks: clone(validation.icd_loading_checks),
    },
  };
}

function mapperRequest(): F5InputMapperRequest {
  const shipmentDbId = new Map(
    fixture.model.shipments.map((shipment, index) => [
      shipment.id,
      uuid(index + 1),
    ]),
  );
  const tripDbId = new Map(
    fixture.model.trips.map((trip, index) => [trip.id, uuid(index + 101)]),
  );
  const amounts = (components: Array<{ code: string; amount_vnd: number }>) =>
    components.map((component) => ({
      code: component.code,
      amountVnd: String(component.amount_vnd),
    }));
  return {
    contractVersion: 'f5-offline.1',
    objectiveMode: 'cheapest',
    scenarioId: fixture.scenario_id,
    dataStatus: 'synthetic',
    generationMethod: fixture.generation_method,
    seed: fixture.seed,
    model: {
      reason: fixture.model.reason,
      industrialParks: fixture.model.industrial_parks,
      icd: fixture.model.icd,
      terminal: fixture.model.terminal,
      betaBps: fixture.model.beta_bps,
      maxCharteredTrips: fixture.model.max_chartered_trips,
      emissionCapKgco2e: fixture.model.emission_cap_kgco2e,
    },
    shipments: fixture.model.shipments.map((shipment) => ({
      databaseId: shipmentDbId.get(shipment.id)!,
      externalId: shipment.id,
      park: shipment.park,
      terminal: shipment.terminal,
      n20: shipment.n20,
      n40: shipment.n40,
      readyAt: shipment.ready_at,
      cutoffAt: shipment.cutoff_at,
      truckVndPerContainer: String(shipment.truck_vnd_per_container),
      penaltyVndPerContainer: String(shipment.penalty_vnd_per_container),
      truckKgco2e: shipment.truck_kgco2e,
    })),
    trips: fixture.model.trips.map((trip) => ({
      databaseId: tripDbId.get(trip.id)!,
      externalId: trip.id,
      icd: trip.icd,
      terminal: trip.terminal,
      departureAt: trip.departure_at,
      arrivalAt: trip.arrival_at,
      capacityTeu: trip.capacity_teu,
      fixedVnd: String(trip.fixed_vnd),
      chartered: trip.chartered,
    })),
    pairs: fixture.model.pairs.map((pair) => ({
      shipmentDatabaseId: shipmentDbId.get(pair.shipment)!,
      tripDatabaseId: tripDbId.get(pair.trip)!,
      multimodalVndPerContainer: String(pair.multimodal_vnd_per_container),
      pBps: pair.p_bps,
      drayageH: pair.drayage_h,
      terminalBufferH: pair.terminal_buffer_h,
      kgco2e: pair.kgco2e,
    })),
    roadCosts: fixture.road_costs.map((cost) => ({
      shipmentDatabaseId: shipmentDbId.get(cost.shipment)!,
      components: amounts(cost.components),
    })),
    multimodalCosts: fixture.multimodal_costs.map((cost) => ({
      shipmentDatabaseId: shipmentDbId.get(cost.shipment)!,
      tripDatabaseId: tripDbId.get(cost.trip)!,
      components: amounts(cost.components),
    })),
    tripCosts: fixture.trip_costs.map((cost) => ({
      tripDatabaseId: tripDbId.get(cost.trip)!,
      components: amounts(cost.components),
    })),
    locks: (fixture.model.locks ?? []).map((lock) => ({
      shipmentDatabaseId: shipmentDbId.get(lock.shipment)!,
      option: lock.option,
    })),
    boundaryContext: boundaryContext(),
  };
}

function preparationInput(): PlanningPreparationInput {
  const mapped = mapperRequest();
  return {
    request: {
      shipmentIds: mapped.shipments.map((shipment) => shipment.databaseId),
      bargeTripIds: mapped.trips.map((trip) => trip.databaseId),
      objectiveMode: 'cheapest',
      riskBeta: '0.1',
      emissionLimitKg: '3024.000',
      maxCharteredTrips: 0,
      randomSeed: '20261124',
      basedOnPlanId: null,
    },
    mapperRequest: mapped,
    capturedAt: '2026-11-24T00:00:00.000Z',
  };
}

function expectIssue(
  operation: () => unknown,
  code: PlanningPreparationError['issues'][number]['code'],
) {
  try {
    operation();
    throw new Error('Expected planning preparation to fail.');
  } catch (error) {
    expect(error).toBeInstanceOf(PlanningPreparationError);
    expect(
      (error as PlanningPreparationError).issues.map((issue) => issue.code),
    ).toContain(code);
  }
}

describe('Planning preparation foundation', () => {
  it('prepares the pinned approved synthetic BASE input without dispatch or persistence', () => {
    const prepared = new PlanningPreparationService().prepare(
      preparationInput(),
    );
    expect(prepared.snapshot.snapshotVersion).toBe(
      'planning-input-snapshot.v1',
    );
    expect(prepared.snapshot.f5InputSchemaVersion).toBe('f5-offline.1');
    expect(prepared.snapshot.f5Input).toEqual(fixture);
    expect(Object.keys(prepared.snapshot.uuidBindings.shipments)).toHaveLength(
      16,
    );
    expect(Object.keys(prepared.snapshot.uuidBindings.trips)).toHaveLength(2);
    expect(Object.keys(prepared.snapshot.containerLoads)).toHaveLength(16);
    expect(
      Object.values(prepared.snapshot.containerLoads).reduce(
        (total, load) => total + load.containerCount,
        0,
      ),
    ).toBe(25);
    expect(
      Object.values(prepared.snapshot.containerLoads).reduce(
        (total, load) => total + load.totalTeu,
        0,
      ),
    ).toBe(38);
    expect(prepared.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(prepared.requestFingerprint).toBe(
      prepared.snapshot.requestFingerprint,
    );
  });

  it('rejects missing, duplicate, malformed, or unbound shipment/trip references', () => {
    const missing = preparationInput();
    missing.request.shipmentIds.pop();
    expectIssue(() => preparePlanningInput(missing), 'REFERENCE_INVALID');
    const duplicate = preparationInput();
    duplicate.request.shipmentIds[1] = duplicate.request.shipmentIds[0];
    expectIssue(() => preparePlanningInput(duplicate), 'REFERENCE_INVALID');
    const malformed = preparationInput();
    malformed.request.bargeTripIds[0] = 'not-a-uuid';
    expectIssue(() => preparePlanningInput(malformed), 'REFERENCE_INVALID');
    const roadOnly = preparationInput();
    roadOnly.request.bargeTripIds = [];
    expectIssue(() => preparePlanningInput(roadOnly), 'REQUEST_INVALID');
  });

  it('rejects unsupported objectives and unresolved based-on-plan references', () => {
    const objective = preparationInput();
    objective.request.objectiveMode = 'green';
    expectIssue(() => preparePlanningInput(objective), 'OBJECTIVE_UNSUPPORTED');
    const basedOn = preparationInput();
    basedOn.request.basedOnPlanId = uuid(900);
    expectIssue(() => preparePlanningInput(basedOn), 'REFERENCE_INVALID');
  });

  it('rejects provenance mismatch and maps invalid source bindings', () => {
    const provenance = preparationInput();
    provenance.mapperRequest.boundaryContext.researchApproval!.scenarioId =
      'OTHER';
    expectIssue(() => preparePlanningInput(provenance), 'PROVENANCE_INVALID');
    const source = preparationInput();
    const bindings = source.mapperRequest.boundaryContext.sourceLineage!
      .sourceBindings as Array<Record<string, unknown>>;
    bindings[1].target = bindings[0].target;
    expectIssue(() => preparePlanningInput(source), 'SOURCE_BINDING_INVALID');
  });

  it('maps missing costs/pairs and failed prechecks to specific preparation issues', () => {
    const costs = preparationInput();
    costs.mapperRequest.roadCosts.pop();
    expectIssue(() => preparePlanningInput(costs), 'F5_INPUT_INVALID');
    const pairs = preparationInput();
    pairs.mapperRequest.pairs.pop();
    expectIssue(() => preparePlanningInput(pairs), 'F5_INPUT_INVALID');
    const precheck = preparationInput();
    delete precheck.mapperRequest.boundaryContext.prechecks;
    expectIssue(() => preparePlanningInput(precheck), 'PRECHECK_FAILED');
  });

  it('rejects mixed-size ambiguity and invalid container/TEU values', () => {
    const mixed = preparationInput();
    mixed.mapperRequest.shipments[0].n40 = 1;
    expectIssue(() => preparePlanningInput(mixed), 'F5_INPUT_INVALID');
    const negative = preparationInput();
    negative.mapperRequest.shipments[0].n20 = -1;
    expectIssue(() => preparePlanningInput(negative), 'F5_INPUT_INVALID');
    const empty = preparationInput();
    empty.mapperRequest.shipments[0].n20 = 0;
    empty.mapperRequest.shipments[0].n40 = 0;
    expectIssue(() => preparePlanningInput(empty), 'F5_INPUT_INVALID');
  });

  it('keeps numeric semantics exact and rejects mapper/request constraint drift', () => {
    const fractionalEmission = preparationInput();
    fractionalEmission.request.emissionLimitKg = '3024.001';
    expectIssue(
      () => preparePlanningInput(fractionalEmission),
      'NUMERIC_INVALID',
    );
    const emissionOutsideDb = preparationInput();
    emissionOutsideDb.request.emissionLimitKg = '1000000000000000';
    expectIssue(
      () => preparePlanningInput(emissionOutsideDb),
      'NUMERIC_INVALID',
    );
    const riskMismatch = preparationInput();
    riskMismatch.mapperRequest.model.betaBps = 1001;
    expectIssue(() => preparePlanningInput(riskMismatch), 'NUMERIC_INVALID');
    const seedMismatch = preparationInput();
    seedMismatch.request.randomSeed = '9007199254740993';
    expectIssue(() => preparePlanningInput(seedMismatch), 'NUMERIC_INVALID');
    const fractionalCost = preparationInput();
    fractionalCost.mapperRequest.shipments[0].truckVndPerContainer = '1/3';
    expectIssue(() => preparePlanningInput(fractionalCost), 'NUMERIC_INVALID');
  });

  it('returns a deeply immutable versioned snapshot and does not mutate supplied records', () => {
    const input = preparationInput();
    const before = clone(input);
    const prepared = preparePlanningInput(input);
    expect(input).toEqual(before);
    expect(Object.isFrozen(prepared.snapshot)).toBe(true);
    expect(Object.isFrozen(prepared.snapshot.f5Input.model.shipments)).toBe(
      true,
    );
    expect(() => {
      (prepared.snapshot.f5Input as { seed: number }).seed = 7;
    }).toThrow();
  });

  it('fingerprints normalized request values and distinguishes replay from conflict', () => {
    const first = preparationInput();
    const second = preparationInput();
    second.request.shipmentIds.reverse();
    second.request.bargeTripIds.reverse();
    second.request.riskBeta = '0.1000';
    second.capturedAt = '2026-11-25T00:00:00.000Z';
    second.mapperRequest.shipments.reverse();
    second.mapperRequest.trips.reverse();
    const firstFingerprint = preparePlanningInput(first).requestFingerprint;
    const secondFingerprint = preparePlanningInput(second).requestFingerprint;
    expect(secondFingerprint).toBe(firstFingerprint);
    expect(preparePlanningInput(second).snapshotSha256).not.toBe(
      preparePlanningInput(first).snapshotSha256,
    );
    expect(
      comparePlanningRequestFingerprints(firstFingerprint, secondFingerprint),
    ).toBe('REPLAY_EXISTING');
    expect(
      comparePlanningRequestFingerprints(firstFingerprint, 'a'.repeat(64)),
    ).toBe('CONFLICT');
    expectIssue(
      () => comparePlanningRequestFingerprints('bad', firstFingerprint),
      'REQUEST_INVALID',
    );
  });
});
