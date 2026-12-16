import type { F5BoundaryContext } from './f5-input-boundary';
import type { F5InputMapperRequest, F5InputV1 } from './f5-input-mapper';

export function researchMapperRequest(
  fixture: F5InputV1,
  bindings: NonNullable<F5BoundaryContext['uuidBindings']>,
  boundaryContext: F5BoundaryContext,
): F5InputMapperRequest {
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
      databaseId: bindings.shipments[shipment.id],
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
      databaseId: bindings.trips[trip.id],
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
      shipmentDatabaseId: bindings.shipments[pair.shipment],
      tripDatabaseId: bindings.trips[pair.trip],
      multimodalVndPerContainer: String(pair.multimodal_vnd_per_container),
      pBps: pair.p_bps,
      drayageH: pair.drayage_h,
      terminalBufferH: pair.terminal_buffer_h,
      kgco2e: pair.kgco2e,
    })),
    roadCosts: fixture.road_costs.map((cost) => ({
      shipmentDatabaseId: bindings.shipments[cost.shipment],
      components: amounts(cost.components),
    })),
    multimodalCosts: fixture.multimodal_costs.map((cost) => ({
      shipmentDatabaseId: bindings.shipments[cost.shipment],
      tripDatabaseId: bindings.trips[cost.trip],
      components: amounts(cost.components),
    })),
    tripCosts: fixture.trip_costs.map((cost) => ({
      tripDatabaseId: bindings.trips[cost.trip],
      components: amounts(cost.components),
    })),
    locks: (fixture.model.locks ?? []).map((lock) => ({
      shipmentDatabaseId: bindings.shipments[lock.shipment],
      option: lock.option,
    })),
    boundaryContext,
  };
}
