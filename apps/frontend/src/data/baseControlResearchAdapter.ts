import rawDecision from './research/base-control/decision.json'
import rawHttpEvidence from './research/base-control/base-control-http-v1.json'
import rawF5Input from './research/base-control/f5_input.json'
import rawManifest from './research/base-control/manifest.json'
import rawMilpEvidence from './research/base-control/base-control-milp-v1.json'
import rawValidation from './research/base-control/validation.json'
import type {
  F6AllocationViewRecord,
  F6PlanResultBundle,
  PlanDetailRecord,
  PlanStatus,
  ResearchArtifactProvenance,
  ResearchBaseControlSummary,
  ResearchTripUsage,
  SolverStatus,
} from '../types/planning'

type RawInputShipment = {
  id: string
  park: string
  terminal: string
  n20: number
  n40: number
  ready_at: string
  cutoff_at: string
  truck_vnd_per_container: number
  penalty_vnd_per_container: number
  truck_kgco2e: number
}

type RawInputTrip = {
  id: string
  icd: string
  terminal: string
  departure_at: string
  arrival_at: string
  capacity_teu: number
  fixed_vnd: number
  chartered: boolean
}

type RawAssignment = {
  shipment_id: string
  option: 'ROAD' | 'MULTIMODAL'
  trip_id: string | null
  assignment_cost_vnd: string
  co2e_kg: string
  miss_probability: string | null
}

type RawF5InputDoc = {
  contract_version: string
  scenario_id: string
  data_status: string
  seed: number
  model: {
    status: string
    icd: string
    terminal: string
    beta_bps: number
    max_chartered_trips: number
    emission_cap_kgco2e: number
    shipments: RawInputShipment[]
    trips: RawInputTrip[]
  }
}

type RawHttpEvidenceDoc = {
  recorded_at_utc: string
  http_status: number
  request_sha256: string
  source_artifact_sha256: Record<string, string>
  response: {
    contract_version: string
    input_schema_version: string
    request_id: string
    plan_id: string
    idempotency_key: string
    input_sha256: string
    solver_version: string
    solve_status: SolverStatus
    termination_reason: string
    assignments: RawAssignment[]
    opened_trip_costs: Array<{ trip_id: string; cost_vnd: string }>
    metrics: {
      total_cost_vnd: string
      total_co2e_kg: string
    }
    diagnostics: Array<{ code?: string; message?: string }>
  }
}

type RawMilpEvidenceDoc = {
  contract_version: string
  scenario_id: string
  data_status: string
  solver_version: string
  solve_status: SolverStatus
  assignments: RawAssignment[]
  opened_trip_costs: Array<{ trip_id: string; cost_vnd: string }>
  metrics: {
    total_cost_vnd: string
    total_co2e_kg: string
  }
  diagnostics: Array<{ code?: string; message?: string }>
  execution: {
    elapsed_s: number
    seed: number
  }
  verification: {
    violations: unknown[]
    trip_loads: Record<
      string,
      { teu: number; gross_kg?: number; containers40?: number }
    >
    total_cost_vnd: string
    total_co2e_kg: string
  }
  evidence: {
    recorded_at_utc: string
    approval_scope: string
    milp_executed: boolean
    source_artifact_sha256: Record<string, string>
  }
}

type RawManifestDoc = {
  version: string
  scenario_id: string
  decision_id: string
  research_approved: boolean
  logistics_ready: boolean
  sha256: Record<string, string>
}

type RawDecisionDoc = {
  decision_id: string
  scenario_id: string
  status: string
  approved_scope: string
  logistics_ready: boolean
}

type RawValidationDoc = {
  status: string
  research_approved: boolean
  logistics_ready: boolean
}

const f5Input = rawF5Input as RawF5InputDoc
const httpEvidence = rawHttpEvidence as RawHttpEvidenceDoc
const milpEvidence = rawMilpEvidence as RawMilpEvidenceDoc
const manifestDoc = rawManifest as RawManifestDoc
const decisionDoc = rawDecision as RawDecisionDoc
const validationDoc = rawValidation as RawValidationDoc

export const BASE_CONTROL_PLAN_ID = httpEvidence.response.plan_id
export const BASE_CONTROL_SCENARIO_ID = milpEvidence.scenario_id

export type BaseControlResearchBundleResult = {
  planDetail: PlanDetailRecord
  bundle: F6PlanResultBundle
  summary: ResearchBaseControlSummary
}

function solveStatusToPlanStatus(status: SolverStatus): PlanStatus {
  switch (status) {
    case 'OPTIMAL':
      return 'succeeded'
    case 'FEASIBLE':
      return 'feasible'
    case 'INFEASIBLE':
      return 'infeasible'
    case 'TIMEOUT':
      return 'timed_out'
  }
}

let cachedResult: BaseControlResearchBundleResult | null = null

/**
 * Dynamically adapts TV1's approved synthetic BASE CONTROL input + MILP/HTTP artifacts
 * from unmodified research JSON files without hardcoding totals or altering IDs.
 */
export function getBaseControlResearchBundle(): BaseControlResearchBundleResult {
  if (cachedResult) return cachedResult

  const mismatches: string[] = []
  const shipmentById = new Map<string, RawInputShipment>()
  for (const shp of f5Input.model.shipments) {
    shipmentById.set(shp.id, shp)
  }

  const tripById = new Map<string, RawInputTrip>()
  for (const trip of f5Input.model.trips) {
    tripById.set(trip.id, trip)
  }

  const httpAssignments = httpEvidence.response.assignments
  const milpAssignmentMap = new Map(
    milpEvidence.assignments.map((a) => [a.shipment_id, a]),
  )

  if (httpAssignments.length !== f5Input.model.shipments.length) {
    mismatches.push(
      `Số phân bổ HTTP (${httpAssignments.length}) khác số lô đầu vào (${f5Input.model.shipments.length}).`,
    )
  }

  let containerCount = 0
  let teuTotal = 0
  let minReadyMs = Infinity
  let maxCutoffMs = -Infinity

  for (const shp of f5Input.model.shipments) {
    containerCount += shp.n20 + shp.n40
    teuTotal += shp.n20 + shp.n40 * 2
    const r = Date.parse(shp.ready_at)
    const c = Date.parse(shp.cutoff_at)
    if (Number.isFinite(r) && r < minReadyMs) minReadyMs = r
    if (Number.isFinite(c) && c > maxCutoffMs) maxCutoffMs = c
  }

  const windowStart = Number.isFinite(minReadyMs)
    ? new Date(minReadyMs).toISOString()
    : httpEvidence.recorded_at_utc
  const windowEnd = Number.isFinite(maxCutoffMs)
    ? new Date(maxCutoffMs).toISOString()
    : httpEvidence.recorded_at_utc

  let roadCount = 0
  let multimodalCount = 0
  let computedCostSum = 0n
  let computedCo2Sum = 0

  const tripStats = new Map<string, { usedTeu: number; shipmentCount: number }>()
  for (const trip of f5Input.model.trips) {
    tripStats.set(trip.id, { usedTeu: 0, shipmentCount: 0 })
  }

  const allocations: F6AllocationViewRecord[] = httpAssignments.map((a) => {
    const inputShp = shipmentById.get(a.shipment_id) ?? null
    if (!inputShp) {
      mismatches.push(
        `Không tìm thấy shipment_id "${a.shipment_id}" trong f5_input.json.`,
      )
    }

    const milpPeer = milpAssignmentMap.get(a.shipment_id)
    if (
      !milpPeer ||
      milpPeer.option !== a.option ||
      milpPeer.trip_id !== a.trip_id ||
      milpPeer.assignment_cost_vnd !== a.assignment_cost_vnd ||
      milpPeer.co2e_kg !== a.co2e_kg
    ) {
      mismatches.push(
        `Phân bổ "${a.shipment_id}" lệch giữa base-control-http-v1.json và base-control-milp-v1.json.`,
      )
    }

    if (a.option === 'ROAD') {
      roadCount += 1
    } else {
      multimodalCount += 1
    }

    if (/^\d+$/.test(a.assignment_cost_vnd)) {
      computedCostSum += BigInt(a.assignment_cost_vnd)
    }
    const parsedCo2 = Number(a.co2e_kg)
    if (Number.isFinite(parsedCo2)) {
      computedCo2Sum += parsedCo2
    }

    const trip = a.trip_id ? (tripById.get(a.trip_id) ?? null) : null
    if (a.trip_id && !trip) {
      mismatches.push(
        `Không tìm thấy trip_id "${a.trip_id}" trong f5_input.json.`,
      )
    }

    const n20 = inputShp ? inputShp.n20 : null
    const n40 = inputShp ? inputShp.n40 : null
    const cnt = inputShp ? inputShp.n20 + inputShp.n40 : null
    const teu = inputShp ? inputShp.n20 + inputShp.n40 * 2 : null

    if (trip && teu !== null) {
      const current = tripStats.get(trip.id)
      if (current) {
        current.usedTeu += teu
        current.shipmentCount += 1
      }
    }

    return {
      allocationId: `research:${httpEvidence.response.plan_id}:${a.shipment_id}`,
      planId: httpEvidence.response.plan_id,
      shipmentId: a.shipment_id,
      shipmentReferenceCode: a.shipment_id,
      mode: a.option === 'MULTIMODAL' ? 'barge' : 'truck',
      containers20ft: n20,
      containers40ft: n40,
      containerCount: cnt,
      teuTotal: teu,
      originNode: inputShp
        ? { id: inputShp.park, code: inputShp.park, name: inputShp.park }
        : null,
      intermediateNode:
        a.option === 'MULTIMODAL' && trip
          ? { id: trip.icd, code: trip.icd, name: trip.icd }
          : null,
      destinationNode: inputShp
        ? {
            id: inputShp.terminal,
            code: inputShp.terminal,
            name: inputShp.terminal,
          }
        : null,
      routeId: null,
      routeSummary: null,
      readyAt: inputShp ? inputShp.ready_at : null,
      cutoffAt: inputShp ? inputShp.cutoff_at : null,
      costVnd: a.assignment_cost_vnd,
      co2eKg: a.co2e_kg,
      missProbability: a.miss_probability,
      bargeTripId: a.trip_id,
      bargeTripSummary: trip
        ? {
            id: trip.id,
            code: trip.id,
            departureAt: trip.departure_at,
            arrivalAt: trip.arrival_at,
            capacityTeu: trip.capacity_teu,
          }
        : null,
      shipmentMatchSource: inputShp ? 'research_f5_input' : 'unmatched_null',
    }
  })

  for (const opened of httpEvidence.response.opened_trip_costs) {
    if (/^\d+$/.test(opened.cost_vnd)) {
      computedCostSum += BigInt(opened.cost_vnd)
    }
  }

  if (computedCostSum.toString() !== httpEvidence.response.metrics.total_cost_vnd) {
    mismatches.push(
      `Tổng chi phí tính từ allocations (${computedCostSum.toString()}) khác metrics (${httpEvidence.response.metrics.total_cost_vnd}).`,
    )
  }

  if (String(computedCo2Sum) !== httpEvidence.response.metrics.total_co2e_kg) {
    mismatches.push(
      `Tổng CO₂e tính từ allocations (${computedCo2Sum}) khác metrics (${httpEvidence.response.metrics.total_co2e_kg}).`,
    )
  }

  const tripUsages: ResearchTripUsage[] = f5Input.model.trips.map((trip) => {
    const stat = tripStats.get(trip.id) ?? { usedTeu: 0, shipmentCount: 0 }
    const verifiedTrip = milpEvidence.verification.trip_loads[trip.id]
    if (verifiedTrip && verifiedTrip.teu !== stat.usedTeu) {
      mismatches.push(
        `Sức chứa sử dụng chuyến ${trip.id} (${stat.usedTeu} TEU) khác verification (${verifiedTrip.teu} TEU).`,
      )
    }
    const httpCosts = httpEvidence.response.opened_trip_costs.filter((cost) => cost.trip_id === trip.id)
    const milpCosts = milpEvidence.opened_trip_costs.filter((cost) => cost.trip_id === trip.id)
    const openedFixedCostVnd = stat.shipmentCount > 0 &&
      httpCosts.length === 1 && milpCosts.length === 1 &&
      Number.isSafeInteger(trip.fixed_vnd) && trip.fixed_vnd >= 0 &&
      httpCosts[0].cost_vnd === String(trip.fixed_vnd) && milpCosts[0].cost_vnd === httpCosts[0].cost_vnd
      ? httpCosts[0].cost_vnd
      : null
    if (openedFixedCostVnd === null && (stat.shipmentCount > 0 || httpCosts.length > 0 || milpCosts.length > 0)) {
      mismatches.push(`Chi phí mở chuyến ${trip.id} không đối chiếu được giữa F5 input, HTTP và MILP evidence.`)
    }
    return {
      tripId: trip.id,
      icd: trip.icd,
      terminal: trip.terminal,
      departureAt: trip.departure_at,
      arrivalAt: trip.arrival_at,
      usedTeu: stat.usedTeu,
      capacityTeu: trip.capacity_teu,
      grossKg: verifiedTrip?.gross_kg ?? null,
      shipmentCount: stat.shipmentCount,
      fixedVnd: trip.fixed_vnd,
      openedFixedCostVnd,
      chartered: trip.chartered,
    }
  })

  const artifacts: ResearchArtifactProvenance[] = [
    {
      fileName: 'f5_input.json',
      sourcePath:
        'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json',
      expectedSha256:
        httpEvidence.source_artifact_sha256['f5_input.json'] ?? null,
    },
    {
      fileName: 'base-control-http-v1.json',
      sourcePath: 'services/optimizer/evidence/base-control-http-v1.json',
      expectedSha256: null,
    },
    {
      fileName: 'base-control-milp-v1.json',
      sourcePath: 'services/optimizer/evidence/base-control-milp-v1.json',
      expectedSha256: null,
    },
    {
      fileName: 'manifest.json',
      sourcePath:
        'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/manifest.json',
      expectedSha256:
        httpEvidence.source_artifact_sha256['manifest.json'] ?? null,
    },
    {
      fileName: 'decision.json',
      sourcePath:
        'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/decision.json',
      expectedSha256:
        httpEvidence.source_artifact_sha256['decision.json'] ?? null,
    },
    {
      fileName: 'validation.json',
      sourcePath:
        'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/validation.json',
      expectedSha256:
        httpEvidence.source_artifact_sha256['validation.json'] ?? null,
    },
  ]

  for (const key of ['f5_input.json', 'manifest.json', 'decision.json', 'validation.json']) {
    if (
      httpEvidence.source_artifact_sha256[key] !==
      milpEvidence.evidence.source_artifact_sha256[key]
    ) {
      mismatches.push(`SHA-256 của ${key} lệch giữa HTTP evidence và MILP evidence.`)
    }
  }

  const riskBetaStr = (f5Input.model.beta_bps / 10000).toFixed(4)
  const planStatus = solveStatusToPlanStatus(httpEvidence.response.solve_status)

  const summary: ResearchBaseControlSummary = {
    scenarioId: milpEvidence.scenario_id,
    decisionId: decisionDoc.decision_id,
    approvalScope: decisionDoc.approved_scope,
    logisticsReady: Boolean(
      decisionDoc.logistics_ready ||
        manifestDoc.logistics_ready ||
        validationDoc.logistics_ready,
    ),
    shipmentCount: f5Input.model.shipments.length,
    containerCount,
    teuTotal,
    roadCount,
    multimodalCount,
    totalCostVnd: httpEvidence.response.metrics.total_cost_vnd,
    totalCo2eKg: httpEvidence.response.metrics.total_co2e_kg,
    validatorViolationsCount: milpEvidence.verification.violations.length,
    validationStatus: validationDoc.status,
    httpPlanId: httpEvidence.response.plan_id,
    httpContractVersion: httpEvidence.response.contract_version,
    inputSchemaVersion: httpEvidence.response.input_schema_version,
    milpContractVersion: milpEvidence.contract_version,
    solverElapsedSeconds: milpEvidence.execution.elapsed_s,
    seed: f5Input.seed,
    betaBps: f5Input.model.beta_bps,
    emissionCapKgCo2e: f5Input.model.emission_cap_kgco2e,
    maxCharteredTrips: f5Input.model.max_chartered_trips,
    tripUsages,
    mismatches,
    artifacts,
  }

  const planDetail: PlanDetailRecord = {
    id: httpEvidence.response.plan_id,
    basedOnPlanId: null,
    status: planStatus,
    objectiveMode: 'cheapest',
    riskBeta: riskBetaStr,
    emissionLimitKg: String(f5Input.model.emission_cap_kgco2e),
    windowStart,
    windowEnd,
    randomSeed: String(f5Input.seed),
    solverVersion: httpEvidence.response.solver_version,
    totalCostVnd: httpEvidence.response.metrics.total_cost_vnd,
    totalCo2eKg: httpEvidence.response.metrics.total_co2e_kg,
    createdAt: httpEvidence.recorded_at_utc,
    updatedAt: httpEvidence.recorded_at_utc,
    inputSnapshot: {
      contractVersion: httpEvidence.response.input_schema_version,
      scenarioId: milpEvidence.scenario_id,
      dataStatus: f5Input.data_status,
      f5_input: f5Input,
    },
    outputSnapshot: {
      contract_version: httpEvidence.response.contract_version,
      solve_status: httpEvidence.response.solve_status,
      termination_reason: httpEvidence.response.termination_reason,
      data_status: milpEvidence.data_status,
      diagnostics: httpEvidence.response.diagnostics,
    },
    assignments: httpAssignments.map((a) => ({
      id: `research:${httpEvidence.response.plan_id}:${a.shipment_id}`,
      shipmentId: a.shipment_id,
      mode: a.option === 'MULTIMODAL' ? 'barge' : 'truck',
      bargeTripId: a.trip_id,
      costVnd: a.assignment_cost_vnd,
      co2eKg: a.co2e_kg,
      missProbability: a.miss_probability,
      createdAt: httpEvidence.recorded_at_utc,
    })),
  }

  const bundle: F6PlanResultBundle = {
    planId: httpEvidence.response.plan_id,
    scenarioId: milpEvidence.scenario_id,
    planStatus,
    solverStatus: httpEvidence.response.solve_status,
    terminationReason: httpEvidence.response.termination_reason,
    diagnosticSummary: null,
    objectiveMode: 'cheapest',
    riskBeta: riskBetaStr,
    emissionLimitKg: String(f5Input.model.emission_cap_kgco2e),
    windowStart,
    windowEnd,
    solverVersion: httpEvidence.response.solver_version,
    totalCostVnd: httpEvidence.response.metrics.total_cost_vnd,
    totalCo2eKg: httpEvidence.response.metrics.total_co2e_kg,
    dataOrigin: 'research_base_control',
    domainDataStatus:
      f5Input.data_status === 'synthetic' ? 'synthetic' : 'unknown',
    researchSummary: summary,
    allocations,
  }

  cachedResult = { planDetail, bundle, summary }
  return cachedResult
}
