import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  F5InputV1,
  F5InputMapperRequest,
  mapPlanningInputToF5,
  F5InputMappingError,
} from './f5-input-mapper';
import { F5BoundaryContext } from './f5-input-boundary';

const runDirectory = resolve(
  __dirname,
  '../../../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const json = <T>(name: string): T =>
  JSON.parse(readFileSync(resolve(runDirectory, name), 'utf8')) as T;
const fixture = json<F5InputV1>('f5_input.json');
const wrapper = json<{
  source_bindings: unknown[];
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
const sourceLock = json<Record<string, { sha256: string }>>('source_lock.json');
const decision = json<{
  status: 'APPROVED_RESEARCH_ONLY';
  scenario_id: string;
  decision_id: string;
}>('decision.json');
const validation = json<{
  icd_loading_checks: NonNullable<
    F5BoundaryContext['prechecks']
  >['icdLoadingChecks'];
}>('validation.json');

const uuid = (index: number): string =>
  `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

function context(): F5BoundaryContext {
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
      sourceBindings: wrapper.source_bindings,
      scenarioBindings: wrapper.sidecar.scenario_bindings,
    },
    prechecks: {
      roadTimes: wrapper.external_checks.road_times,
      shipmentGross: wrapper.external_checks.shipment_gross,
      tripWeightBudgets: wrapper.external_checks.trip_weight_budgets,
      icdLoadingChecks: validation.icd_loading_checks,
    },
  };
}

function requestFromFixture(): F5InputMapperRequest {
  const shipmentDbIds = new Map<string, string>();
  const tripDbIds = new Map<string, string>();
  fixture.model.shipments.forEach((row, index) =>
    shipmentDbIds.set(row.id, uuid(index + 1)),
  );
  fixture.model.trips.forEach((row, index) =>
    tripDbIds.set(row.id, uuid(100 + index)),
  );
  const amounts = (items: Array<{ code: string; amount_vnd: number }>) =>
    items.map((item) => ({
      code: item.code,
      amountVnd: String(item.amount_vnd),
    }));
  return {
    contractVersion: fixture.contract_version,
    objectiveMode: 'cheapest',
    scenarioId: fixture.scenario_id,
    dataStatus: fixture.data_status,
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
    shipments: fixture.model.shipments.map((row) => ({
      databaseId: shipmentDbIds.get(row.id)!,
      externalId: row.id,
      park: row.park,
      terminal: row.terminal,
      n20: row.n20,
      n40: row.n40,
      readyAt: row.ready_at,
      cutoffAt: row.cutoff_at,
      truckVndPerContainer: String(row.truck_vnd_per_container),
      penaltyVndPerContainer: String(row.penalty_vnd_per_container),
      truckKgco2e: row.truck_kgco2e,
    })),
    trips: fixture.model.trips.map((row) => ({
      databaseId: tripDbIds.get(row.id)!,
      externalId: row.id,
      icd: row.icd,
      terminal: row.terminal,
      departureAt: row.departure_at,
      arrivalAt: row.arrival_at,
      capacityTeu: row.capacity_teu,
      fixedVnd: String(row.fixed_vnd),
      chartered: row.chartered,
    })),
    pairs: fixture.model.pairs.map((row) => ({
      shipmentDatabaseId: shipmentDbIds.get(row.shipment)!,
      tripDatabaseId: tripDbIds.get(row.trip)!,
      multimodalVndPerContainer: String(row.multimodal_vnd_per_container),
      pBps: row.p_bps,
      drayageH: row.drayage_h,
      terminalBufferH: row.terminal_buffer_h,
      kgco2e: row.kgco2e,
    })),
    roadCosts: fixture.road_costs.map((row) => ({
      shipmentDatabaseId: shipmentDbIds.get(row.shipment)!,
      components: amounts(row.components),
    })),
    multimodalCosts: fixture.multimodal_costs.map((row) => ({
      shipmentDatabaseId: shipmentDbIds.get(row.shipment)!,
      tripDatabaseId: tripDbIds.get(row.trip)!,
      components: amounts(row.components),
    })),
    tripCosts: fixture.trip_costs.map((row) => ({
      tripDatabaseId: tripDbIds.get(row.trip)!,
      components: amounts(row.components),
    })),
    locks: (fixture.model.locks ?? []).map((lock) => ({
      shipmentDatabaseId: shipmentDbIds.get(lock.shipment)!,
      option: lock.option,
    })),
    boundaryContext: context(),
  };
}

const clone = <T>(value: T): T => structuredClone(value);

describe('F5 input mapper', () => {
  it('maps the pinned BASE run into the exact f5-offline.1 structure', () => {
    const result = mapPlanningInputToF5(requestFromFixture());
    expect(result.payload).toEqual(fixture);
    expect(Object.keys(result.uuidBindings.shipments)).toHaveLength(16);
    expect(Object.keys(result.uuidBindings.trips)).toHaveLength(2);
  });

  it('emits deterministic output independent of input row order', () => {
    const first = requestFromFixture();
    const second = clone(first);
    second.shipments.reverse();
    second.trips.reverse();
    second.pairs.reverse();
    second.roadCosts.reverse();
    second.multimodalCosts.reverse();
    second.tripCosts.reverse();
    expect(mapPlanningInputToF5(first).payload).toEqual(
      mapPlanningInputToF5(second).payload,
    );
  });

  it('rejects invalid and duplicate database/external ID bindings', () => {
    const bad = requestFromFixture();
    bad.shipments[0].databaseId = 'not-a-uuid';
    expect(() => mapPlanningInputToF5(bad)).toThrow(/valid UUID/);
    const duplicate = requestFromFixture();
    duplicate.shipments[1].externalId = duplicate.shipments[0].externalId;
    expect(() => mapPlanningInputToF5(duplicate)).toThrow(/duplicates/);
  });

  it('rejects missing cost records and missing pair parameters', () => {
    const noCosts = requestFromFixture();
    noCosts.roadCosts.pop();
    expect(() => mapPlanningInputToF5(noCosts)).toThrow(
      /missing required cost/,
    );
    const noPairParameter = requestFromFixture();
    (noPairParameter.pairs[0] as unknown as Record<string, unknown>).pBps =
      undefined;
    expect(() => mapPlanningInputToF5(noPairParameter)).toThrow(/p_bps/);
  });

  it('rejects numeric bound violations including seed and basis points', () => {
    const badSeed = requestFromFixture();
    badSeed.seed = 2_147_483_648;
    expect(() => mapPlanningInputToF5(badSeed)).toThrow(/seed/);
    const badProbability = requestFromFixture();
    badProbability.pairs[0].pBps = 10_001;
    expect(() => mapPlanningInputToF5(badProbability)).toThrow(/p_bps/);
    const badCapacity = requestFromFixture();
    badCapacity.trips[0].capacityTeu = 3;
    expect(() => mapPlanningInputToF5(badCapacity)).toThrow(/must be even/);
  });

  it('rejects unsupported objective modes and mixed-size shipment ambiguity', () => {
    const objective = requestFromFixture();
    objective.objectiveMode = 'green';
    expect(() => mapPlanningInputToF5(objective)).toThrow(/not represented/);
    const mixed = requestFromFixture();
    mixed.shipments[0].n40 = 1;
    expect(() => mapPlanningInputToF5(mixed)).toThrow(/mixes 20FT and 40FT/);
  });

  it('rejects provenance mismatch and does not coerce fractional money', () => {
    const provenance = requestFromFixture();
    provenance.boundaryContext.researchApproval!.scenarioId = 'OTHER';
    expect(() => mapPlanningInputToF5(provenance)).toThrow(
      /APPROVED_RESEARCH_ONLY/,
    );
    const fractional = requestFromFixture();
    fractional.shipments[0].truckVndPerContainer = '1/3';
    expect(() => mapPlanningInputToF5(fractional)).toThrow(/fractional/);
    const exactRational = requestFromFixture();
    exactRational.shipments[0].truckVndPerContainer = '11700000/2';
    expect(mapPlanningInputToF5(exactRational).payload).toEqual(fixture);
  });

  it('rejects unbound pair references and missing precheck evidence', () => {
    const badPair = requestFromFixture();
    badPair.pairs[0].shipmentDatabaseId = uuid(999);
    expect(() => mapPlanningInputToF5(badPair)).toThrow(/unbound database ID/);
    const noEvidence = requestFromFixture();
    delete noEvidence.boundaryContext.prechecks;
    expect(() => mapPlanningInputToF5(noEvidence)).toThrow(/precheck evidence/);
  });

  it('does not mutate explicit input records', () => {
    const input = requestFromFixture();
    const before = clone(input);
    mapPlanningInputToF5(input);
    expect(input).toEqual(before);
  });

  it('does not silently default absent cost component arrays', () => {
    const input = requestFromFixture();
    input.tripCosts[0].components = [];
    try {
      mapPlanningInputToF5(input);
      fail('Expected mapping to reject empty components.');
    } catch (error) {
      expect(error).toBeInstanceOf(F5InputMappingError);
      expect((error as F5InputMappingError).errors).toEqual(
        expect.arrayContaining([expect.stringContaining('at least 1 item')]),
      );
    }
  });
});
