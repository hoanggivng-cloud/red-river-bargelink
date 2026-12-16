import type {
  DomainDataStatus,
  F6PlanDataOrigin,
  ObjectiveMode,
  PlanStatus,
  SolverStatus,
} from './planning'

export type F7AlternativeKey = 'optimal' | 'all_truck' | 'heuristic'

export type F7AlternativeAvailability =
  | 'available'
  | 'infeasible'
  | 'pending_result'
  | 'missing_baseline'
  | 'api_not_implemented'
  | 'unverified_scope'
  | 'incompatible_scope'

export type F7ModalSplitDenominator = 'teu' | 'shipments' | 'containers'

/** Internal display provenance. It is not a public F7 API DTO. */
export type F7ComparisonScope = {
  shipmentIds: readonly string[]
  inputSnapshotId: string
  dataVersion: string
  windowStart: string
  windowEnd: string
  assumptionsId: string
  metricDefinitions: {
    costUnit: 'VND'
    cost: string
    co2eUnit: 'kgCO2e'
    co2e: string
    modalSplit: string
  }
}

export type F7AlternativeSummary = {
  key: F7AlternativeKey
  label: string
  shortLabel: string
  badgeText: string
  accentColor: string
  availability: F7AlternativeAvailability
  availabilityReason: string | null
  sourceLabel: string
  assumptionsNote: string | null
  scopePlanId: string | null
  scope?: F7ComparisonScope | null
  isFeasible: boolean | null
  planStatus: PlanStatus | null
  solverStatus: SolverStatus | null
  solverVersion: string | null
  validatorViolationsCount: number | null
  totalCostVnd: string | null
  totalCo2eKg: string | null
  shipmentCount: number | null
  roadShipmentCount: number | null
  multimodalShipmentCount: number | null
  containerCount: number | null
  roadContainerCount: number | null
  multimodalContainerCount: number | null
  teuTotal: number | null
  roadTeu: number | null
  multimodalTeu: number | null
  waterwayTeuSharePercent: number | null
  multimodalShipmentSharePercent: number | null
  multimodalContainerSharePercent: number | null
  co2eKgPerTeu: number | null
  /** Aggregate plan transit hours strictly from contract when supplied; never derived from readyAt/cutoffAt. */
  aggregateTransitHours: number | null
  /** Aggregate portfolio miss-risk metric strictly from contract when supplied; never averaged client-side. */
  aggregateMissRisk: string | null
}

export type F7CostDelta = {
  /** Signed integer string (e.g. "-4200000" or "0") when both values are exact VND integers. */
  deltaVnd: string | null
  /** Reduction percentage (baseline − optimal) / baseline × 100. */
  percent: number | null
  zeroBaseline: boolean
  comparable: boolean
  note: string | null
}

export type F7Co2eDelta = {
  /** Exact difference in kgCO₂e as a signed decimal string. */
  delta: string | null
  percent: number | null
  unit: string
  zeroBaseline: boolean
  comparable: boolean
  note: string | null
}

export type F7BaselineResponse = {
  planId: string
  origin: 'mock_ui_shape_only' | 'research_base_control' | 'real_read_api'
  domainDataStatus: DomainDataStatus
  allTruck: F7AlternativeSummary | null
  heuristic: F7AlternativeSummary | null
  paretoFrontierPoints: ReadonlyArray<{
    objectiveMode: ObjectiveMode
    label: string
    totalCostVnd: string
    totalCo2eKg: string
  }> | null
  assumptions: string[]
}

export type F11BasicCo2Summary = {
  optimalCo2eKg: string | null
  allTruckCo2eKg: string | null
  heuristicCo2eKg: string | null
  co2eVsAllTruck: F7Co2eDelta
  co2eVsHeuristic: F7Co2eDelta
  waterwayTeuSharePercent: number | null
  waterwayTeu: number | null
  totalTeu: number | null
  paretoStatus: 'awaiting_multi_objective_tv1'
  paretoMessage: string
}

export type F7BundleStateKind =
  | 'full_three_alternatives'
  | 'optimal_only'
  | 'partial_baselines'
  | 'optimal_infeasible'
  | 'optimal_pending'

export type F7ComparisonBundle = {
  planId: string
  scenarioId: string | null
  windowStart: string
  windowEnd: string
  objectiveMode: ObjectiveMode
  riskBeta: string
  emissionLimitKg: string | null
  solverVersion: string | null
  planStatus: PlanStatus
  solverStatus: SolverStatus | null
  dataOrigin: F6PlanDataOrigin
  domainDataStatus: DomainDataStatus
  shipmentCount: number | null
  containerCount: number | null
  teuTotal: number | null
  optimal: F7AlternativeSummary
  allTruck: F7AlternativeSummary
  heuristic: F7AlternativeSummary
  costVsAllTruck: F7CostDelta
  costVsHeuristic: F7CostDelta
  co2eVsAllTruck: F7Co2eDelta
  co2eVsHeuristic: F7Co2eDelta
  f11Summary: F11BasicCo2Summary
  stateKind: F7BundleStateKind
  assumptions: string[]
  missingDependencies: string[]
}
