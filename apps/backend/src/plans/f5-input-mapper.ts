import { parseExactVnd, type ExactVnd } from './planning-primitives';
import {
  validateF5InputBoundary,
  type F5BoundaryContext,
} from './f5-input-boundary';

export type F5ObjectiveMode = 'cheapest' | 'balanced' | 'green';

export interface F5InputMapperRequest {
  contractVersion: 'f5-offline.1';
  objectiveMode: F5ObjectiveMode;
  scenarioId: string;
  dataStatus: 'synthetic';
  generationMethod: string;
  seed: number;
  model: {
    reason: string;
    industrialParks: string[];
    icd: string;
    terminal: string;
    betaBps: number;
    maxCharteredTrips: number;
    emissionCapKgco2e: number;
  };
  shipments: Array<{
    databaseId: string;
    externalId: string;
    park: string;
    terminal: string;
    n20: number;
    n40: number;
    readyAt: string;
    cutoffAt: string;
    truckVndPerContainer: string;
    penaltyVndPerContainer: string;
    truckKgco2e: number;
  }>;
  trips: Array<{
    databaseId: string;
    externalId: string;
    icd: string;
    terminal: string;
    departureAt: string;
    arrivalAt: string;
    capacityTeu: number;
    fixedVnd: string;
    chartered: boolean;
  }>;
  pairs: Array<{
    shipmentDatabaseId: string;
    tripDatabaseId: string;
    multimodalVndPerContainer: string;
    pBps: number;
    drayageH: number;
    terminalBufferH: number;
    kgco2e: number;
  }>;
  roadCosts: Array<{
    shipmentDatabaseId: string;
    components: Array<{ code: string; amountVnd: string }>;
  }>;
  multimodalCosts: Array<{
    shipmentDatabaseId: string;
    tripDatabaseId: string;
    components: Array<{ code: string; amountVnd: string }>;
  }>;
  tripCosts: Array<{
    tripDatabaseId: string;
    components: Array<{ code: string; amountVnd: string }>;
  }>;
  locks?: Array<{ shipmentDatabaseId: string; option: string }>;
  boundaryContext: F5BoundaryContext;
}

export interface F5InputV1 {
  contract_version: 'f5-offline.1';
  scenario_id: string;
  data_status: 'synthetic';
  generation_method: string;
  seed: number;
  model: {
    status: 'synthetic';
    reason: string;
    industrial_parks: string[];
    icd: string;
    terminal: string;
    beta_bps: number;
    max_chartered_trips: number;
    emission_cap_kgco2e: number;
    shipments: Array<{
      id: string;
      park: string;
      terminal: string;
      n20: number;
      n40: number;
      ready_at: string;
      cutoff_at: string;
      truck_vnd_per_container: number;
      penalty_vnd_per_container: number;
      truck_kgco2e: number;
    }>;
    trips: Array<{
      id: string;
      icd: string;
      terminal: string;
      departure_at: string;
      arrival_at: string;
      capacity_teu: number;
      fixed_vnd: number;
      chartered: boolean;
    }>;
    pairs: Array<{
      shipment: string;
      trip: string;
      multimodal_vnd_per_container: number;
      p_bps: number;
      drayage_h: number;
      terminal_buffer_h: number;
      kgco2e: number;
    }>;
    locks?: Array<{ shipment: string; option: string }>;
  };
  road_costs: Array<{
    shipment: string;
    basis: 'VND/container';
    components: Array<{ code: string; amount_vnd: number }>;
  }>;
  multimodal_costs: Array<{
    shipment: string;
    trip: string;
    basis: 'VND/container';
    components: Array<{ code: string; amount_vnd: number }>;
  }>;
  trip_costs: Array<{
    trip: string;
    basis: 'VND/trip';
    components: Array<{ code: string; amount_vnd: number }>;
  }>;
}

export interface F5InputMappingResult {
  payload: F5InputV1;
  uuidBindings: NonNullable<F5BoundaryContext['uuidBindings']>;
}

export class F5InputMappingError extends Error {
  constructor(readonly errors: string[]) {
    super(`F5 input mapping failed: ${errors.join(' ')}`);
    this.name = 'F5InputMappingError';
  }
}

function exactJsonInteger(value: string, path: string): number {
  let exact: ExactVnd;
  try {
    exact = parseExactVnd(value);
  } catch (error) {
    throw new F5InputMappingError([
      `${path}: ${error instanceof Error ? error.message : 'invalid exact amount.'}`,
    ]);
  }
  if (exact.numerator % exact.denominator !== 0n)
    throw new F5InputMappingError([
      `${path} is fractional and cannot be represented by f5-offline.1 without rounding.`,
    ]);
  const amount = exact.numerator / exact.denominator;
  if (amount > BigInt(Number.MAX_SAFE_INTEGER))
    throw new F5InputMappingError([
      `${path} exceeds the exact JSON integer range.`,
    ]);
  return Number(amount);
}

function requireUniqueBindings(
  records: Array<{ databaseId: string; externalId: string }>,
  kind: string,
): Map<string, string> {
  const byDatabaseId = new Map<string, string>();
  const externalIds = new Set<string>();
  for (const [index, record] of records.entries()) {
    if (!record.databaseId.trim() || !record.externalId.trim())
      throw new F5InputMappingError([
        `${kind}[${index}] requires explicit databaseId and externalId bindings.`,
      ]);
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        record.databaseId,
      )
    )
      throw new F5InputMappingError([
        `${kind}[${index}].databaseId must be a valid UUID.`,
      ]);
    if (byDatabaseId.has(record.databaseId))
      throw new F5InputMappingError([
        `${kind}[${index}].databaseId duplicates ${record.databaseId}.`,
      ]);
    if (externalIds.has(record.externalId))
      throw new F5InputMappingError([
        `${kind}[${index}].externalId duplicates ${record.externalId}.`,
      ]);
    byDatabaseId.set(record.databaseId, record.externalId);
    externalIds.add(record.externalId);
  }
  return byDatabaseId;
}

function externalId(
  bindings: Map<string, string>,
  databaseId: string,
  path: string,
): string {
  const id = bindings.get(databaseId);
  if (!id)
    throw new F5InputMappingError([
      `${path} references an unbound database ID ${databaseId}.`,
    ]);
  return id;
}

function sorted<T>(values: T[], key: (value: T) => string): T[] {
  return [...values].sort((left, right) =>
    key(left).localeCompare(key(right), 'en'),
  );
}

function components(
  values: Array<{ code: string; amountVnd: string }>,
  path: string,
): Array<{ code: string; amount_vnd: number }> {
  return sorted(
    values.map((component, index) => ({
      code: component.code,
      amount_vnd: exactJsonInteger(
        component.amountVnd,
        `${path}[${index}].amountVnd`,
      ),
    })),
    (component) => component.code,
  );
}

/** Maps explicit planning records to the offline F5 schema without defaults or persistence. */
export function mapPlanningInputToF5(
  request: F5InputMapperRequest,
): F5InputMappingResult {
  const errors: string[] = [];
  if (request.contractVersion !== 'f5-offline.1')
    errors.push('contractVersion must be f5-offline.1.');
  if (request.objectiveMode !== 'cheapest')
    errors.push(
      `objectiveMode ${request.objectiveMode} is not represented by f5-offline.1.`,
    );
  if (request.dataStatus !== 'synthetic')
    errors.push('f5-offline.1 supports synthetic data only.');
  if (
    request.boundaryContext.usage !== 'research' ||
    request.boundaryContext.inputSource !== 'planning-request'
  )
    errors.push(
      'Mapping requires research-approved planning-request boundary context.',
    );
  if (errors.length) throw new F5InputMappingError(errors);

  const shipmentIds = requireUniqueBindings(request.shipments, 'shipments');
  const tripIds = requireUniqueBindings(request.trips, 'trips');
  const shipmentUuidBindings: Record<string, string> = {};
  const tripUuidBindings: Record<string, string> = {};
  for (const shipment of request.shipments)
    shipmentUuidBindings[shipment.externalId] = shipment.databaseId;
  for (const trip of request.trips)
    tripUuidBindings[trip.externalId] = trip.databaseId;
  const uuidBindings = {
    shipments: shipmentUuidBindings,
    trips: tripUuidBindings,
  };

  const payload: F5InputV1 = {
    contract_version: 'f5-offline.1',
    scenario_id: request.scenarioId,
    data_status: 'synthetic',
    generation_method: request.generationMethod,
    seed: request.seed,
    model: {
      status: 'synthetic',
      reason: request.model.reason,
      industrial_parks: [...request.model.industrialParks].sort((a, b) =>
        a.localeCompare(b, 'en'),
      ),
      icd: request.model.icd,
      terminal: request.model.terminal,
      beta_bps: request.model.betaBps,
      max_chartered_trips: request.model.maxCharteredTrips,
      emission_cap_kgco2e: request.model.emissionCapKgco2e,
      shipments: sorted(
        request.shipments.map((shipment) => ({
          id: shipment.externalId,
          park: shipment.park,
          terminal: shipment.terminal,
          n20: shipment.n20,
          n40: shipment.n40,
          ready_at: shipment.readyAt,
          cutoff_at: shipment.cutoffAt,
          truck_vnd_per_container: exactJsonInteger(
            shipment.truckVndPerContainer,
            `shipments.${shipment.externalId}.truckVndPerContainer`,
          ),
          penalty_vnd_per_container: exactJsonInteger(
            shipment.penaltyVndPerContainer,
            `shipments.${shipment.externalId}.penaltyVndPerContainer`,
          ),
          truck_kgco2e: shipment.truckKgco2e,
        })),
        (shipment) => shipment.id,
      ),
      trips: sorted(
        request.trips.map((trip) => ({
          id: trip.externalId,
          icd: trip.icd,
          terminal: trip.terminal,
          departure_at: trip.departureAt,
          arrival_at: trip.arrivalAt,
          capacity_teu: trip.capacityTeu,
          fixed_vnd: exactJsonInteger(
            trip.fixedVnd,
            `trips.${trip.externalId}.fixedVnd`,
          ),
          chartered: trip.chartered,
        })),
        (trip) => trip.id,
      ),
      pairs: sorted(
        request.pairs.map((pair) => ({
          shipment: externalId(
            shipmentIds,
            pair.shipmentDatabaseId,
            'pairs.shipmentDatabaseId',
          ),
          trip: externalId(
            tripIds,
            pair.tripDatabaseId,
            'pairs.tripDatabaseId',
          ),
          multimodal_vnd_per_container: exactJsonInteger(
            pair.multimodalVndPerContainer,
            `pairs.${pair.shipmentDatabaseId}/${pair.tripDatabaseId}.multimodalVndPerContainer`,
          ),
          p_bps: pair.pBps,
          drayage_h: pair.drayageH,
          terminal_buffer_h: pair.terminalBufferH,
          kgco2e: pair.kgco2e,
        })),
        (pair) => `${pair.shipment}\0${pair.trip}`,
      ),
      ...(request.locks === undefined
        ? {}
        : {
            locks: sorted(
              request.locks.map((lock) => ({
                shipment: externalId(
                  shipmentIds,
                  lock.shipmentDatabaseId,
                  'locks.shipmentDatabaseId',
                ),
                option: lock.option,
              })),
              (lock) => `${lock.shipment}\0${lock.option}`,
            ),
          }),
    },
    road_costs: sorted(
      request.roadCosts.map((cost) => ({
        shipment: externalId(
          shipmentIds,
          cost.shipmentDatabaseId,
          'roadCosts.shipmentDatabaseId',
        ),
        basis: 'VND/container' as const,
        components: components(
          cost.components,
          `roadCosts.${cost.shipmentDatabaseId}`,
        ),
      })),
      (cost) => cost.shipment,
    ),
    multimodal_costs: sorted(
      request.multimodalCosts.map((cost) => ({
        shipment: externalId(
          shipmentIds,
          cost.shipmentDatabaseId,
          'multimodalCosts.shipmentDatabaseId',
        ),
        trip: externalId(
          tripIds,
          cost.tripDatabaseId,
          'multimodalCosts.tripDatabaseId',
        ),
        basis: 'VND/container' as const,
        components: components(
          cost.components,
          `multimodalCosts.${cost.shipmentDatabaseId}/${cost.tripDatabaseId}`,
        ),
      })),
      (cost) => `${cost.shipment}\0${cost.trip}`,
    ),
    trip_costs: sorted(
      request.tripCosts.map((cost) => ({
        trip: externalId(
          tripIds,
          cost.tripDatabaseId,
          'tripCosts.tripDatabaseId',
        ),
        basis: 'VND/trip' as const,
        components: components(
          cost.components,
          `tripCosts.${cost.tripDatabaseId}`,
        ),
      })),
      (cost) => cost.trip,
    ),
  };

  const context: F5BoundaryContext = {
    ...request.boundaryContext,
    uuidBindings,
  };
  const validation = validateF5InputBoundary(payload, context);
  if (!validation.valid) throw new F5InputMappingError(validation.errors);
  return { payload, uuidBindings };
}
