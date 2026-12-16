import type { F6PlanResultBundle } from '../types/planning'
import type { F6TripCapacitySummary } from './resultsViewHelpers'

function knownTeu(value: number | null): number | null {
  return value !== null && Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function resolveBargeCostTrip(
  bundle: F6PlanResultBundle,
  tripSummaries: readonly F6TripCapacitySummary[],
  selectedTripId: string,
) {
  if (!selectedTripId) return { kind: 'unselected' } as const
  const matches = tripSummaries.filter((trip) =>
    trip.tripId === selectedTripId && trip.planId === bundle.planId && trip.dataOrigin === bundle.dataOrigin,
  )
  if (matches.length !== 1) return { kind: 'mismatch' } as const
  const [trip] = matches
  const scopedRows = bundle.allocations.filter((row) => row.mode === 'barge' && row.bargeTripId === trip.tripId)
  const shipmentIds = new Set(scopedRows.map((row) => row.shipmentId))
  if (
    scopedRows.some((row) => row.planId !== bundle.planId) ||
    scopedRows.length !== trip.shipmentCount ||
    trip.shipmentIds.length !== shipmentIds.size ||
    new Set(trip.shipmentIds).size !== trip.shipmentIds.length ||
    trip.shipmentIds.some((id) => !shipmentIds.has(id)) ||
    bundle.allocations.filter((row) => shipmentIds.has(row.shipmentId)).length !== shipmentIds.size
  ) {
    return { kind: 'mismatch' } as const
  }

  const research = bundle.dataOrigin === 'research_base_control' ? bundle.researchSummary : null
  const researchTrips = research?.tripUsages.filter((row) => row.tripId === trip.tripId) ?? []
  if (bundle.dataOrigin === 'research_base_control' && (
    research?.httpPlanId !== bundle.planId || research.mismatches.length > 0 || researchTrips.length !== 1
  )) {
    return { kind: 'mismatch' } as const
  }

  const usedTeu = knownTeu(trip.usedTeu)
  const capacityTeu = knownTeu(trip.capacityTeu)
  const exceedsCapacity = usedTeu !== null && capacityTeu !== null && usedTeu > capacityTeu
  const canShowUtilization = usedTeu !== null && capacityTeu !== null && capacityTeu > 0 && !exceedsCapacity &&
    trip.utilizationPercent !== null && trip.utilizationPercent >= 0 && trip.utilizationPercent <= 100

  return {
    kind: 'ready',
    trip,
    usedTeu,
    capacityTeu,
    exceedsCapacity,
    utilizationPercent: canShowUtilization ? trip.utilizationPercent : null,
    openedFixedCostVnd: researchTrips[0]?.openedFixedCostVnd ?? null,
  } as const
}
