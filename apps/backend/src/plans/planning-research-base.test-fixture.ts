import { resolve } from 'node:path';
import {
  baseResearchUuid,
  type BaseResearchSelection,
} from './planning-research-base';
import {
  pinnedF5Input,
  planningPreparationInput,
} from './planning-preparation.test-fixture';
export const researchRoot = resolve(__dirname, '../../../..');
export function researchSelection(): BaseResearchSelection {
  const f5 = pinnedF5Input();
  const bindings = (kind: 'shipments' | 'trips') =>
    Object.fromEntries(
      f5.model[kind].map(({ id }) => [id, baseResearchUuid(kind, id)]),
    );
  const uuidBindings = {
    shipments: bindings('shipments'),
    trips: bindings('trips'),
  };
  const { request, capturedAt } = planningPreparationInput();
  return {
    usage: 'research',
    scenarioId: f5.scenario_id,
    uuidBindings,
    capturedAt,
    request: {
      ...request,
      shipmentIds: Object.values(uuidBindings.shipments),
      bargeTripIds: Object.values(uuidBindings.trips),
    },
  };
}
