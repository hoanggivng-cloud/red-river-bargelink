import type { F7ComparisonBundle } from '../types/comparison'
import type { F6PlanResultBundle } from '../types/planning'
import { getModalSplitSlice, parseDecimalMetric } from './comparisonHelpers'
import { isoToDatetimeLocalVn } from './formatters'

type GreenScope = Pick<F7ComparisonBundle, 'dataOrigin' | 'domainDataStatus'>

export type EmissionsWindow = GreenScope & Pick<F7ComparisonBundle, 'planId' | 'windowStart' | 'windowEnd'> & {
  co2eKg: string | null
}

export type EmissionsWindowFilter = { fromDate: string; toDate: string }

export function readGreenPlan(plan: F6PlanResultBundle, comparison: F7ComparisonBundle) {
  const { optimal } = comparison
  const samePlan = plan.planId === comparison.planId && optimal.scopePlanId === plan.planId &&
    plan.dataOrigin === comparison.dataOrigin && plan.domainDataStatus === comparison.domainDataStatus &&
    plan.windowStart === comparison.windowStart && plan.windowEnd === comparison.windowEnd
  const evidence = plan.researchSummary
  if (!samePlan || (plan.dataOrigin === 'research_base_control' && (
    evidence?.httpPlanId !== plan.planId || evidence.mismatches.length > 0 || evidence.validatorViolationsCount !== 0
  ))) return null

  const available = optimal.availability === 'available' && optimal.isFeasible === true
  const co2eKg = available ? optimal.totalCo2eKg : null
  const totalCostVnd = available ? optimal.totalCostVnd : null
  const co2e = parseDecimalMetric(co2eKg)
  const cost = parseDecimalMetric(totalCostVnd)
  const allocationsMatch = plan.allocations.length > 0 &&
    new Set(plan.allocations.map(({ shipmentId }) => shipmentId)).size === plan.allocations.length &&
    plan.allocations.every((row) => row.planId === plan.planId &&
      ((row.mode === 'truck' && row.bargeTripId === null) || (row.mode === 'barge' && Boolean(row.bargeTripId))))
  const { totalValue, roadValue, multimodalValue } = getModalSplitSlice(optimal, 'teu')
  const totalTeu = available && allocationsMatch && totalValue === comparison.teuTotal ? totalValue : null
  const split = totalTeu !== null && totalTeu > 0 && roadValue !== null && multimodalValue !== null
    ? { roadTeu: roadValue, multimodalTeu: multimodalValue, sharePercent: multimodalValue / totalTeu * 100 }
    : null

  const window: EmissionsWindow = {
    planId: plan.planId, dataOrigin: plan.dataOrigin, domainDataStatus: plan.domainDataStatus,
    windowStart: plan.windowStart, windowEnd: plan.windowEnd, co2eKg,
  }

  return {
    window,
    co2eKg,
    totalCostVnd,
    totalTeu,
    intensity: co2e !== null && totalTeu !== null && totalTeu > 0 ? co2e / totalTeu : null,
    split,
    point: cost !== null && co2e !== null && totalCostVnd !== null && co2eKg !== null
      ? { cost, co2e, totalCostVnd, co2eKg }
      : null,
  }
}

export function selectEmissionsWindows(
  windows: readonly EmissionsWindow[],
  scope: GreenScope,
  { fromDate, toDate }: EmissionsWindowFilter,
) {
  const invalidRange = Boolean(fromDate && toDate && fromDate > toDate)
  if (invalidRange) return { windows: [], invalidRange, conflicts: false }

  const scoped = windows.flatMap((window) => {
    if (window.dataOrigin !== scope.dataOrigin || window.domainDataStatus !== scope.domainDataStatus) return []
    const start = Date.parse(window.windowStart)
    const end = Date.parse(window.windowEnd)
    const hasTimezone = (value: string) => /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    if (!hasTimezone(window.windowStart) || !hasTimezone(window.windowEnd) || !(start < end)) return []
    return [{ window, start, end }]
  })

  const eligible = scoped.filter(({ window }) =>
    (!fromDate || isoToDatetimeLocalVn(window.windowStart).slice(0, 10) >= fromDate) &&
    (!toDate || isoToDatetimeLocalVn(window.windowEnd).slice(0, 10) <= toDate),
  )
  const selected = eligible.filter((row) => !scoped.some((peer) => peer !== row && (
    peer.window.planId === row.window.planId || (peer.start < row.end && row.start < peer.end)
  )))
  selected.sort((a, b) => a.start - b.start)
  return { windows: selected.map(({ window }) => window), invalidRange, conflicts: selected.length !== eligible.length }
}
