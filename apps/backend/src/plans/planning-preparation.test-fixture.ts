import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import type { F5BoundaryContext } from './f5-input-boundary';
import type { F5InputV1, F5InputMapperRequest } from './f5-input-mapper';
import {
  preparePlanningInput,
  type PlanningPreparationInput,
  type PlanningPreparationResult,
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

function mapperRequest(randomBindings = false): F5InputMapperRequest {
  const shipmentDbId = new Map(
    fixture.model.shipments.map((shipment, index) => [
      shipment.id,
      randomBindings ? randomUUID() : uuid(index + 1),
    ]),
  );
  const tripDbId = new Map(
    fixture.model.trips.map((trip, index) => [
      trip.id,
      randomBindings ? randomUUID() : uuid(index + 101),
    ]),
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

export function planningPreparationInput(
  windowEnd = '2026-11-26T05:00:00.000Z',
  randomBindings = false,
): PlanningPreparationInput {
  const mapped = mapperRequest(randomBindings);
  return {
    request: {
      shipmentIds: mapped.shipments.map((shipment) => shipment.databaseId),
      bargeTripIds: mapped.trips.map((trip) => trip.databaseId),
      objectiveMode: 'cheapest',
      riskBeta: '0.1',
      emissionLimitKg: '3024.000',
      maxCharteredTrips: 0,
      randomSeed: '20261124',
      windowStart: '2026-11-23T00:00:00.000Z',
      windowEnd,
      basedOnPlanId: null,
    },
    mapperRequest: mapped,
    capturedAt: '2026-11-24T00:00:00.000Z',
  };
}

export function preparedPlanningSnapshot(
  windowEnd?: string,
  randomBindings = false,
): PlanningPreparationResult {
  return preparePlanningInput(
    planningPreparationInput(windowEnd, randomBindings),
  );
}

export function pinnedF5Input(): F5InputV1 {
  return clone(fixture);
}
