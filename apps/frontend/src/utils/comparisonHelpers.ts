import type {
  F7AlternativeKey,
  F7AlternativeSummary,
  F7BaselineResponse,
  F7Co2eDelta,
  F7ComparisonBundle,
  F7ComparisonScope,
  F7CostDelta,
  F7ModalSplitDenominator,
} from '../types/comparison'
import type { F6PlanResultBundle, PlanStatus, SolverStatus } from '../types/planning'
import { formatVndString } from './formatters'
import { computeF6PlanKpis } from './resultsViewHelpers'

export const F7_ALTERNATIVE_META: Record<
  F7AlternativeKey,
  { label: string; shortLabel: string; badgeText: string; accentColor: string }
> = {
  optimal: {
    label: 'Phương án tối ưu (MILP)',
    shortLabel: 'Tối ưu (MILP)',
    badgeText: 'MILP F5',
    accentColor: '#0d9488',
  },
  all_truck: {
    label: 'Toàn bộ xe tải (All-Truck)',
    shortLabel: 'Toàn bộ xe tải',
    badgeText: 'Đối chứng 1',
    accentColor: '#64748b',
  },
  heuristic: {
    label: 'Luật kinh nghiệm (Heuristic)',
    shortLabel: 'Luật kinh nghiệm',
    badgeText: 'Đối chứng 2',
    accentColor: '#94a3b8',
  },
}

function roundTo1(value: number): number {
  return Math.round(value * 10) / 10
}

export function parseDecimalMetric(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d+(?:\.\d+)?$/.test(raw)) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function exactVnd(value: unknown): bigint | null {
  return typeof value === 'string' && /^\d{1,18}$/.test(value) ? BigInt(value) : null
}

function exactMilliKg(value: unknown): bigint | null {
  if (typeof value !== 'string' || !/^\d{1,15}(?:\.\d{1,3})?$/.test(value)) return null
  const [whole, fraction = ''] = value.split('.')
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, '0'))
}

function milliKgToString(value: bigint): string {
  const absolute = value < 0n ? -value : value
  const fraction = (absolute % 1000n).toString().padStart(3, '0').replace(/0+$/, '')
  return (value < 0n ? '-' : '') + (absolute / 1000n).toString() +
    (fraction ? '.' + fraction : '')
}

const viInteger = new Intl.NumberFormat('vi-VN')

export function formatCo2eKg(raw: string | null | undefined): string {
  const milliKg = exactMilliKg(raw)
  if (milliKg === null) return 'Chưa có dữ liệu'
  const [whole, fraction] = milliKgToString(milliKg).split('.')
  return viInteger.format(BigInt(whole)) + (fraction ? ',' + fraction : '') + ' kgCO₂e'
}

export function formatCo2eTonnesFromKg(raw: string | null | undefined): string {
  const milliKg = exactMilliKg(raw)
  if (milliKg === null) return 'Chưa có dữ liệu'
  const milliTonnes = (milliKg + 500n) / 1000n
  const fraction = (milliTonnes % 1000n).toString().padStart(3, '0')
  return viInteger.format(milliTonnes / 1000n) + ',' + fraction + ' tCO₂e'
}

function describeDifference(
  delta: string | null,
  percent: number | null,
  zeroBaseline: boolean,
  format: (absolute: string) => string,
): string {
  if (delta === null) return 'Chưa đủ dữ liệu'
  const direction = delta === '0'
    ? 'Bằng nhau'
    : (delta.startsWith('-') ? 'Tăng ' : 'Giảm ') + format(delta.replace(/^-/, ''))
  if (zeroBaseline) return direction + ' (đối chứng = 0, không tính %)'
  if (percent === null) return direction
  const ratio = new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(percent))
  return direction + ' (' + ratio + '%)'
}

export function formatCostDifference(result: F7CostDelta): string {
  return describeDifference(result.deltaVnd, result.percent, result.zeroBaseline, formatVndString)
}

export function formatCo2eDifference(result: F7Co2eDelta): string {
  return describeDifference(result.delta, result.percent, result.zeroBaseline, formatCo2eKg)
}

export function formatSharePercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Chưa có'
  return `${new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value)}%`
}

function isPlanTerminalFeasible(
  planStatus: PlanStatus,
  solverStatus: SolverStatus | null,
): boolean | null {
  if (
    planStatus === 'infeasible' ||
    planStatus === 'timed_out' ||
    planStatus === 'failed' ||
    solverStatus === 'INFEASIBLE' ||
    solverStatus === 'TIMEOUT'
  ) {
    return false
  }
  if (
    planStatus === 'succeeded' ||
    planStatus === 'feasible' ||
    solverStatus === 'OPTIMAL' ||
    solverStatus === 'FEASIBLE'
  ) {
    return true
  }
  return null
}

export function buildOptimalAlternativeFromBundle(bundle: F6PlanResultBundle): F7AlternativeSummary {
  const feasible = isPlanTerminalFeasible(bundle.planStatus, bundle.solverStatus)
  const sourceLabel = bundle.dataOrigin === 'research_base_control'
    ? 'TV1 BASE CONTROL (MILP + HTTP evidence)'
    : bundle.dataOrigin === 'real_read_api'
      ? 'NestJS Read API (GET /api/v1/plans/:id)'
      : 'MockDataService (UI contract-shape)'
  const isPending = bundle.planStatus === 'queued' || bundle.planStatus === 'running'
  const metadata = {
    isFeasible: isPending ? null : feasible,
    planStatus: bundle.planStatus,
    solverStatus: isPending ? null : bundle.solverStatus,
    solverVersion: bundle.solverVersion,
    validatorViolationsCount: bundle.researchSummary?.validatorViolationsCount ?? null,
  }
  if (isPending || feasible === null) {
    return {
      ...unavailableAlternative('optimal', 'pending_result', 'Kế hoạch chưa có kết quả MILP khả thi để hiển thị.', sourceLabel, bundle.planId),
      ...metadata,
    }
  }
  if (!feasible) {
    return {
      ...unavailableAlternative('optimal', 'infeasible', bundle.diagnosticSummary ??
        'Kế hoạch chưa có nghiệm khả thi được ghi nhận.', sourceLabel, bundle.planId),
      ...metadata,
    }
  }

  const kpis = computeF6PlanKpis(bundle)
  const roadRows = bundle.allocations.filter((row) => row.mode === 'truck')
  const roadContainerCount = kpis.containerCount === null ? null
    : roadRows.reduce((total, row) => total + row.containerCount!, 0)
  const roadTeu = kpis.teuTotal === null ? null
    : roadRows.reduce((total, row) => total + row.teuTotal!, 0)
  const totalCostVnd = exactVnd(bundle.totalCostVnd)?.toString() ?? null
  const co2e = exactMilliKg(bundle.totalCo2eKg)
  const totalCo2eKg = co2e === null ? null : bundle.totalCo2eKg
  const hasResult = totalCostVnd !== null || totalCo2eKg !== null || kpis.shipmentCount > 0

  return {
    ...unavailableAlternative('optimal', hasResult ? 'available' : 'pending_result',
      hasResult ? null : 'Kế hoạch chưa có chỉ tiêu kết quả để hiển thị.', sourceLabel, bundle.planId),
    ...metadata,
    totalCostVnd,
    totalCo2eKg,
    shipmentCount: kpis.shipmentCount || null,
    roadShipmentCount: kpis.shipmentCount ? kpis.roadCount : null,
    multimodalShipmentCount: kpis.shipmentCount ? kpis.bargeCount : null,
    containerCount: kpis.containerCount,
    roadContainerCount,
    multimodalContainerCount: kpis.containerCount !== null && roadContainerCount !== null
      ? kpis.containerCount - roadContainerCount : null,
    teuTotal: kpis.teuTotal,
    roadTeu,
    multimodalTeu: kpis.teuTotal !== null && roadTeu !== null ? kpis.teuTotal - roadTeu : null,
  }
}

function unavailableAlternative(
  key: F7AlternativeKey,
  availability: F7AlternativeSummary['availability'],
  reason: string | null,
  sourceLabel: string,
  scopePlanId: string | null,
): F7AlternativeSummary {
  return {
    key,
    ...F7_ALTERNATIVE_META[key],
    availability,
    availabilityReason: reason,
    sourceLabel,
    assumptionsNote: null,
    scopePlanId,
    isFeasible: null,
    planStatus: null,
    solverStatus: null,
    solverVersion: null,
    validatorViolationsCount: null,
    totalCostVnd: null,
    totalCo2eKg: null,
    shipmentCount: null,
    roadShipmentCount: null,
    multimodalShipmentCount: null,
    containerCount: null,
    roadContainerCount: null,
    multimodalContainerCount: null,
    teuTotal: null,
    roadTeu: null,
    multimodalTeu: null,
    waterwayTeuSharePercent: null,
    multimodalShipmentSharePercent: null,
    multimodalContainerSharePercent: null,
    co2eKgPerTeu: null,
    aggregateTransitHours: null,
    aggregateMissRisk: null,
  }
}

function nonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isComparisonScope(value: unknown): value is F7ComparisonScope {
  if (typeof value !== 'object' || value === null) return false
  const scope = value as Partial<F7ComparisonScope>
  const metrics = scope.metricDefinitions
  return Array.isArray(scope.shipmentIds) &&
    scope.shipmentIds.length > 0 &&
    scope.shipmentIds.every(nonEmptyText) &&
    [
      scope.inputSnapshotId, scope.dataVersion, scope.windowStart, scope.windowEnd, scope.assumptionsId,
      metrics?.costUnit, metrics?.cost, metrics?.co2eUnit, metrics?.co2e, metrics?.modalSplit,
    ].every(nonEmptyText)
}

function sameShipmentSet(first: readonly string[], second: readonly string[]): boolean {
  const unique = new Set(first)
  const other = new Set(second)
  return unique.size === first.length && other.size === second.length &&
    unique.size === other.size && second.every((id) => unique.has(id))
}

function hasSameWindow(scope: F7ComparisonScope, bundle: F6PlanResultBundle): boolean {
  const start = Date.parse(scope.windowStart)
  const end = Date.parse(scope.windowEnd)
  return /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(scope.windowStart) &&
    /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(scope.windowEnd) &&
    start < end && start === Date.parse(bundle.windowStart) && end === Date.parse(bundle.windowEnd)
}

function baselineScopeIssue(
  row: F7AlternativeSummary,
  key: 'all_truck' | 'heuristic',
  bundle: F6PlanResultBundle,
  optimal: F7AlternativeSummary,
): string | null {
  if (row.key !== key || (row.scopePlanId && row.scopePlanId !== bundle.planId)) {
    return 'Phương án đối chứng thuộc kế hoạch hoặc loại phương án khác.'
  }
  const expected = bundle.comparisonScope
  const received = row.scope
  if (!isComparisonScope(expected) || !isComparisonScope(received)) return null
  const actualShipments = bundle.allocations.map((allocation) => allocation.shipmentId)
  const allowEmptyPlan =
    actualShipments.length === 0 &&
    (optimal.availability === 'infeasible' || optimal.availability === 'pending_result')
  const expectedShipmentCount = allowEmptyPlan
    ? expected.shipmentIds.length
    : actualShipments.length
  if (
    (!allowEmptyPlan && !sameShipmentSet(expected.shipmentIds, actualShipments)) ||
    !sameShipmentSet(expected.shipmentIds, received.shipmentIds) ||
    bundle.allocations.some((allocation) => allocation.planId !== bundle.planId) ||
    (row.shipmentCount != null && row.shipmentCount !== expectedShipmentCount) ||
    (row.containerCount != null && optimal.containerCount !== null && row.containerCount !== optimal.containerCount) ||
    (row.teuTotal != null && optimal.teuTotal !== null && row.teuTotal !== optimal.teuTotal)
  ) return 'Đối chứng không khớp tập lô hoặc quy mô lô đã khóa trong kế hoạch.'
  if (expected.inputSnapshotId !== received.inputSnapshotId || expected.dataVersion !== received.dataVersion) {
    return 'Đối chứng thuộc snapshot đầu vào hoặc phiên bản dữ liệu khác.'
  }
  if (!hasSameWindow(expected, bundle) || !hasSameWindow(received, bundle)) {
    return 'Đối chứng không cùng khoảng thời gian kế hoạch.'
  }
  if (expected.assumptionsId !== received.assumptionsId) {
    return 'Đối chứng không cùng bộ giả định nghiệp vụ.'
  }
  const metrics = expected.metricDefinitions
  const incoming = received.metricDefinitions
  if (
    metrics.costUnit !== 'VND' || metrics.co2eUnit !== 'kgCO2e' ||
    metrics.costUnit !== incoming.costUnit || metrics.cost !== incoming.cost ||
    metrics.co2eUnit !== incoming.co2eUnit || metrics.co2e !== incoming.co2e ||
    metrics.modalSplit !== incoming.modalSplit
  ) return 'Đơn vị hoặc định nghĩa chỉ tiêu giữa các phương án không tương thích.'
  if (key === 'all_truck' && [row.multimodalShipmentCount, row.multimodalContainerCount, row.multimodalTeu]
    .some((value) => value !== null && value !== 0)) {
    return 'Phương án Toàn bộ xe tải có phân bổ đa phương thức.'
  }
  return null
}

function normalizeAlternative(row: F7AlternativeSummary): F7AlternativeSummary {
  const validCount = (value: number | null) => value !== null &&
    Number.isSafeInteger(value) && value >= 0 ? value : null
  const split = (total: number | null, road: number | null, multimodal: number | null) => {
    const count = validCount(total)
    const validRoad = validCount(road)
    const validMultimodal = validCount(multimodal)
    if (count === null || validRoad === null || validMultimodal === null || validRoad + validMultimodal !== count) {
      return { total: count, road: null, multimodal: null, percent: null }
    }
    return {
      total: count, road: validRoad, multimodal: validMultimodal,
      percent: count > 0 ? roundTo1(validMultimodal / count * 100) : null,
    }
  }
  const shipments = split(row.shipmentCount, row.roadShipmentCount, row.multimodalShipmentCount)
  const containers = split(row.containerCount, row.roadContainerCount, row.multimodalContainerCount)
  const teu = split(row.teuTotal, row.roadTeu, row.multimodalTeu)
  const milliKg = exactMilliKg(row.totalCo2eKg)
  return {
    ...row,
    ...F7_ALTERNATIVE_META[row.key],
    totalCostVnd: exactVnd(row.totalCostVnd)?.toString() ?? null,
    totalCo2eKg: milliKg === null ? null : row.totalCo2eKg,
    shipmentCount: shipments.total,
    roadShipmentCount: shipments.road,
    multimodalShipmentCount: shipments.multimodal,
    multimodalShipmentSharePercent: shipments.percent,
    containerCount: containers.total,
    roadContainerCount: containers.road,
    multimodalContainerCount: containers.multimodal,
    multimodalContainerSharePercent: containers.percent,
    teuTotal: teu.total,
    roadTeu: teu.road,
    multimodalTeu: teu.multimodal,
    waterwayTeuSharePercent: teu.percent,
    co2eKgPerTeu: milliKg !== null && teu.total !== null && teu.total > 0
      ? roundTo1(Number(milliKg) / 1000 / teu.total) : null,
    // No approved F7 contract for aggregate transit time or missed-sailing risk.
    aggregateTransitHours: null,
    aggregateMissRisk: null,
  }
}

function calculateReduction(target: bigint | null, baseline: bigint | null) {
  if (target === null || baseline === null) {
    return { delta: null, percent: null, zeroBaseline: false, comparable: false, note: 'Thiếu chỉ tiêu hợp lệ để đối chiếu.' }
  }
  const delta = baseline - target
  if (baseline === 0n) {
    return { delta, percent: null, zeroBaseline: true, comparable: true, note: 'Giá trị đối chứng bằng 0.' }
  }
  const absolute = delta < 0n ? -delta : delta
  const roundedTenths = Number((absolute * 1000n + baseline / 2n) / baseline)
  const percent = Number.isSafeInteger(roundedTenths) ? (delta < 0n ? -roundedTenths : roundedTenths) / 10 : null
  return { delta, percent, zeroBaseline: false, comparable: true, note: null }
}

function compareAlternatives(target: F7AlternativeSummary, baseline: F7AlternativeSummary) {
  const eligible = target.availability === 'available' && baseline.availability === 'available'
  const cost = calculateReduction(
    eligible ? exactVnd(target.totalCostVnd) : null,
    eligible ? exactVnd(baseline.totalCostVnd) : null,
  )
  const co2e = calculateReduction(
    eligible ? exactMilliKg(target.totalCo2eKg) : null,
    eligible ? exactMilliKg(baseline.totalCo2eKg) : null,
  )
  return {
    cost: {
      deltaVnd: cost.delta?.toString() ?? null,
      percent: cost.percent,
      zeroBaseline: cost.zeroBaseline,
      comparable: cost.comparable,
      note: cost.note,
    },
    co2e: {
      ...co2e,
      delta: co2e.delta === null ? null : milliKgToString(co2e.delta),
      unit: 'kgCO₂e',
    },
  }
}

export function getModalSplitSlice(
  alt: F7AlternativeSummary,
  denominator: F7ModalSplitDenominator,
): {
  roadValue: number | null
  multimodalValue: number | null
  totalValue: number | null
  multimodalSharePercent: number | null
  unitLabel: string
} {
  if (denominator === 'teu') {
    return {
      roadValue: alt.roadTeu,
      multimodalValue: alt.multimodalTeu,
      totalValue: alt.teuTotal,
      multimodalSharePercent: alt.waterwayTeuSharePercent,
      unitLabel: 'TEU',
    }
  }
  if (denominator === 'containers') {
    return {
      roadValue: alt.roadContainerCount,
      multimodalValue: alt.multimodalContainerCount,
      totalValue: alt.containerCount,
      multimodalSharePercent: alt.multimodalContainerSharePercent,
      unitLabel: 'container',
    }
  }
  return {
    roadValue: alt.roadShipmentCount,
    multimodalValue: alt.multimodalShipmentCount,
    totalValue: alt.shipmentCount,
    multimodalSharePercent: alt.multimodalShipmentSharePercent,
    unitLabel: 'lô',
  }
}

export function buildF7ComparisonBundle(args: {
  f6Bundle: F6PlanResultBundle
  baselineResponse: F7BaselineResponse | null
  apiBaselineNotImplemented?: boolean
}): F7ComparisonBundle {
  const { f6Bundle, baselineResponse, apiBaselineNotImplemented = false } = args
  const optimal = normalizeAlternative(buildOptimalAlternativeFromBundle(f6Bundle))
  const research = f6Bundle.dataOrigin === 'research_base_control'
  const blocked = apiBaselineNotImplemented && f6Bundle.dataOrigin === 'real_read_api'
  const responseMatches = baselineResponse !== null &&
    baselineResponse.planId === f6Bundle.planId &&
    baselineResponse.origin === f6Bundle.dataOrigin &&
    baselineResponse.domainDataStatus === f6Bundle.domainDataStatus

  function baseline(key: 'all_truck' | 'heuristic', row: F7AlternativeSummary | null | undefined) {
    const unavailable = (availability: F7AlternativeSummary['availability'], reason: string) =>
      unavailableAlternative(key, availability, reason, 'Chưa xác minh đối chứng', f6Bundle.planId)
    if (research) {
      return unavailable('missing_baseline', 'Chưa có evidence đối chứng cho BASE CONTROL.')
    }
    if (blocked) {
      return unavailable('api_not_implemented', 'Chưa có endpoint đối chứng F7 trên NestJS.')
    }
    if (baselineResponse && !responseMatches) {
      return unavailable('incompatible_scope', 'Phản hồi đối chứng thuộc Plan ID hoặc nguồn dữ liệu khác.')
    }
    if (!row) return unavailable('missing_baseline', 'Kế hoạch chưa có kết quả đối chứng này.')

    const issue = baselineScopeIssue(row, key, f6Bundle, optimal)
    if (issue) return unavailable('incompatible_scope', issue)
    if (
      !row.scopePlanId || !isComparisonScope(row.scope) ||
      !isComparisonScope(f6Bundle.comparisonScope)
    ) {
      return unavailable('unverified_scope', 'Chưa đủ metadata để đối chiếu tập lô, snapshot, giả định và chỉ tiêu.')
    }
    if (
      row.availability === 'infeasible' || row.isFeasible === false ||
      (row.planStatus !== null && isPlanTerminalFeasible(row.planStatus, row.solverStatus) === false) ||
      row.solverStatus === 'INFEASIBLE' || row.solverStatus === 'TIMEOUT' ||
      (row.validatorViolationsCount !== null && row.validatorViolationsCount > 0)
    ) {
      return {
        ...unavailableAlternative(key, 'infeasible', row.availabilityReason,
          row.sourceLabel, f6Bundle.planId),
        isFeasible: false,
        planStatus: row.planStatus,
        solverStatus: row.solverStatus,
      }
    }
    if (
      row.availability !== 'available' || row.isFeasible !== true ||
      row.planStatus === 'queued' || row.planStatus === 'running'
    ) {
      return unavailable('missing_baseline', 'Chưa có kết quả đối chứng khả thi được xác nhận.')
    }
    return normalizeAlternative(row)
  }

  const allTruck = baseline('all_truck', baselineResponse?.allTruck)
  const heuristic = baseline('heuristic', baselineResponse?.heuristic)
  const vsTruck = compareAlternatives(optimal, allTruck)
  const vsHeuristic = compareAlternatives(optimal, heuristic)

  let stateKind: F7ComparisonBundle['stateKind'] = 'optimal_only'
  if (optimal.availability === 'infeasible') stateKind = 'optimal_infeasible'
  else if (optimal.availability === 'pending_result') stateKind = 'optimal_pending'
  else if (allTruck.availability === 'available' && heuristic.availability === 'available') {
    stateKind = 'full_three_alternatives'
  } else if (allTruck.availability === 'available' || heuristic.availability === 'available') {
    stateKind = 'partial_baselines'
  }

  const missingDependencies: string[] = []
  if (research) {
    missingDependencies.push('Chờ evidence All-Truck và Heuristic cùng snapshot BASE CONTROL từ TV1.')
    for (const mismatch of f6Bundle.researchSummary?.mismatches ?? []) {
      missingDependencies.push('Cần đối chiếu evidence BASE CONTROL — ' + mismatch)
    }
  } else if (blocked) {
    missingDependencies.push('Chờ endpoint và contract F7 từ TV5.')
  }
  for (const row of [allTruck, heuristic]) {
    if (row.availability === 'unverified_scope' || row.availability === 'incompatible_scope') {
      missingDependencies.push(row.label + ' — ' + row.availabilityReason)
    }
  }

  const verifiedResponseAssumptions = responseMatches && !research && !blocked &&
    (allTruck.availability === 'available' || heuristic.availability === 'available') &&
    [allTruck, heuristic].every((row) =>
      row.availability !== 'unverified_scope' && row.availability !== 'incompatible_scope')
  const assumptions = research
    ? ['BASE CONTROL · synthetic · logistics_ready = ' + (f6Bundle.researchSummary?.logisticsReady ?? 'chưa rõ')]
    : verifiedResponseAssumptions && Array.isArray(baselineResponse?.assumptions)
      ? baselineResponse.assumptions.filter(nonEmptyText)
      : []

  return {
    planId: f6Bundle.planId,
    scenarioId: f6Bundle.scenarioId,
    windowStart: f6Bundle.windowStart,
    windowEnd: f6Bundle.windowEnd,
    objectiveMode: f6Bundle.objectiveMode,
    riskBeta: f6Bundle.riskBeta,
    emissionLimitKg: f6Bundle.emissionLimitKg,
    solverVersion: f6Bundle.solverVersion,
    planStatus: f6Bundle.planStatus,
    solverStatus: optimal.solverStatus,
    dataOrigin: f6Bundle.dataOrigin,
    domainDataStatus: f6Bundle.domainDataStatus,
    shipmentCount: optimal.shipmentCount,
    containerCount: optimal.containerCount,
    teuTotal: optimal.teuTotal,
    optimal,
    allTruck,
    heuristic,
    costVsAllTruck: vsTruck.cost,
    costVsHeuristic: vsHeuristic.cost,
    co2eVsAllTruck: vsTruck.co2e,
    co2eVsHeuristic: vsHeuristic.co2e,
    f11Summary: {
      optimalCo2eKg: optimal.totalCo2eKg,
      allTruckCo2eKg: allTruck.totalCo2eKg,
      heuristicCo2eKg: heuristic.totalCo2eKg,
      co2eVsAllTruck: vsTruck.co2e,
      co2eVsHeuristic: vsHeuristic.co2e,
      waterwayTeuSharePercent: optimal.waterwayTeuSharePercent,
      waterwayTeu: optimal.multimodalTeu,
      totalTeu: optimal.teuTotal,
      paretoStatus: 'awaiting_multi_objective_tv1',
      paretoMessage: 'Chờ evidence bộ nghiệm đa mục tiêu cùng snapshot và định nghĩa chỉ tiêu từ TV1.',
    },
    stateKind,
    assumptions,
    missingDependencies,
  }
}
