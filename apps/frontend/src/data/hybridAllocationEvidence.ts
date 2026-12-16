import { HYBRID_MODES, type HybridMode, type HybridResearchPreview } from './hybridResearchPreview'

/**
 * Read-only adapter for the F6 Hybrid allocation evidence
 * (hybrid-allocation-evidence.v1).
 *
 * The JSON is exported by `bargelink_optimizer.hybrid_allocation`: the TV1
 * solver is run again offline for every admitted scenario and mode, and its own
 * per-shipment decisions are kept only if they reproduce the pinned TV1
 * evidence. This adapter accepts the file only when:
 *  - its SHA-256 equals the pinned value below,
 *  - every mode's decision digest (RFC 8785 JSON) matches,
 *  - coverage, trip capacity, weight budget, totals and counts reconcile with
 *    the scenario input it carries and with the separately pinned preview.
 * Any failure rejects the whole artifact; nothing is substituted. Trip times
 * are TV2 ASSUMED schedule inputs, not approved scheduling evidence.
 */
export const HYBRID_ALLOCATION_FORMAT = 'hybrid-allocation-evidence.v1' as const
export const HYBRID_ALLOCATION_SHA256 = 'c6b4d29b257da800b0bb12452bde4cf168ee1f80fc40ea3627beb98f4f2ab651'

export type HybridAllocationShipment = {
  shipmentId: string
  park: string
  terminal: string
  n20: number
  n40: number
  containers: number
  teu: number
  grossKg: number
  readyAt: string
  cutoffAt: string
}

export type HybridAllocationTrip = {
  tripId: string
  tripType: string
  origin: string
  destination: string
  chartered: boolean
  capacityTeu: number
  capacityGrossKg: number
  fixedVnd: number
  assumedDepartureAt: string
  assumedArrivalAt: string
}

export type HybridAssignment = {
  shipmentId: string
  option: 'ROAD' | 'MULTIMODAL'
  tripId: string | null
  assignmentCostVnd: string
  co2eKg: string
  missProbability: string | null
}

export type HybridTripLoad = {
  tripId: string
  teu: number
  containers40: number
  grossKg: number
  kgco2e: number
}

export type HybridModeAllocation = {
  solveStatus: 'OPTIMAL'
  solverVersion: string
  objectiveDefinition: string
  parameters: { deltaVnd: string | null; epsilonKgco2e: number | null; policyStatus: string | null }
  totalCostVnd: string
  totalCo2eKg: string
  assignments: HybridAssignment[]
  openedTrips: { tripId: string; costVnd: string }[]
  tripLoads: HybridTripLoad[]
  checks: string[]
  decisionSha256: string
}

export type HybridAllocationScenario = {
  scenarioId: string
  seed: number
  inputSha256: Record<string, string>
  routeStatus: Record<string, Record<string, string>>
  shipments: HybridAllocationShipment[]
  trips: HybridAllocationTrip[]
  modes: Record<HybridMode, HybridModeAllocation>
}

export type HybridAllocationEvidence = {
  kind: 'research-allocation-evidence'
  isPlan: false
  format: typeof HYBRID_ALLOCATION_FORMAT
  artifactSha256: string
  packageId: string
  manifestSha256: string
  evidenceTv1Ref: string
  logisticsReady: false
  scope: string
  digestRule: string
  timing: { status: string; ganttEligible: false; timeZone: string; reason: string }
  fieldSources: Record<string, string[]>
  rejected: { scenarioId: string; reason: string; classification: string }[]
  scenarios: HybridAllocationScenario[]
}

export class HybridAllocationEvidenceError extends Error {
  readonly problems: string[]

  constructor(problems: string[]) {
    super(`Bằng chứng phân bổ Hybrid bị từ chối: ${problems.join('; ')}`)
    this.name = 'HybridAllocationEvidenceError'
    this.problems = problems
  }
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Raw = Record<string, unknown>

const SHA256 = /^[0-9a-f]{64}$/
const DIGITS = /^\d+$/
const PROBABILITY = /^\d+\.\d{4}$/
const UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/

function fail(message: string): never {
  throw new HybridAllocationEvidenceError([message])
}

function obj(value: unknown, where: string): Raw {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`${where} phải là object`)
  return value as Raw
}

function arr(value: unknown, where: string): unknown[] {
  if (!Array.isArray(value)) fail(`${where} phải là mảng`)
  return value
}

function str(value: unknown, where: string): string {
  if (typeof value !== 'string' || !value) fail(`${where} phải là chuỗi khác rỗng`)
  return value
}

function int(value: unknown, where: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) fail(`${where} phải là số nguyên không âm`)
  return value
}

function digits(value: unknown, where: string): string {
  if (typeof value !== 'string' || !DIGITS.test(value)) fail(`${where} phải là số nguyên dạng chuỗi`)
  return value
}

function utc(value: unknown, where: string): string {
  const text = str(value, where)
  if (!UTC.test(text) || Number.isNaN(Date.parse(text))) fail(`${where} phải là thời điểm UTC`)
  return text
}

function sha(value: unknown, where: string): string {
  const text = str(value, where)
  if (!SHA256.test(text)) fail(`${where} không phải SHA-256`)
  return text
}

/** RFC 8785 canonical JSON for the value shapes used here (ASCII strings, integers, null, booleans). */
export function canonicalJson(value: Json): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  if (typeof value === 'number' && !Number.isSafeInteger(value)) fail('digest chỉ hỗ trợ số nguyên')
  return JSON.stringify(value)
}

export async function sha256Hex(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new HybridAllocationEvidenceError([
      'Trình duyệt không có Web Crypto (cần HTTPS hoặc localhost) nên không kiểm tra được SHA-256',
    ])
  }
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function parseShipment(value: unknown, where: string): HybridAllocationShipment {
  const row = obj(value, where)
  const shipment = {
    shipmentId: str(row.shipment_id, `${where}.shipment_id`),
    park: str(row.park, `${where}.park`),
    terminal: str(row.terminal, `${where}.terminal`),
    n20: int(row.n20, `${where}.n20`),
    n40: int(row.n40, `${where}.n40`),
    containers: int(row.containers, `${where}.containers`),
    teu: int(row.teu, `${where}.teu`),
    grossKg: int(row.gross_kg, `${where}.gross_kg`),
    readyAt: utc(row.ready_at, `${where}.ready_at`),
    cutoffAt: utc(row.cutoff_at, `${where}.cutoff_at`),
  }
  if (shipment.containers !== shipment.n20 + shipment.n40 || shipment.teu !== shipment.n20 + 2 * shipment.n40) {
    fail(`${where} có số container/TEU không khớp n20/n40`)
  }
  return shipment
}

function parseTrip(value: unknown, where: string): HybridAllocationTrip {
  const row = obj(value, where)
  if (typeof row.chartered !== 'boolean') fail(`${where}.chartered phải là boolean`)
  return {
    tripId: str(row.trip_id, `${where}.trip_id`),
    tripType: str(row.trip_type, `${where}.trip_type`),
    origin: str(row.origin, `${where}.origin`),
    destination: str(row.destination, `${where}.destination`),
    chartered: row.chartered,
    capacityTeu: int(row.capacity_teu, `${where}.capacity_teu`),
    capacityGrossKg: int(row.capacity_gross_kg, `${where}.capacity_gross_kg`),
    fixedVnd: int(row.fixed_vnd, `${where}.fixed_vnd`),
    assumedDepartureAt: utc(row.assumed_departure_at, `${where}.assumed_departure_at`),
    assumedArrivalAt: utc(row.assumed_arrival_at, `${where}.assumed_arrival_at`),
  }
}

function parseAssignment(value: unknown, where: string): HybridAssignment {
  const row = obj(value, where)
  if (Object.keys(row).sort().join() !== 'assignment_cost_vnd,co2e_kg,miss_probability,option,shipment_id,trip_id') {
    fail(`${where} có trường không mong đợi`)
  }
  const option = row.option
  if (option !== 'ROAD' && option !== 'MULTIMODAL') fail(`${where}.option không hợp lệ`)
  const tripId = row.trip_id === null ? null : str(row.trip_id, `${where}.trip_id`)
  const missProbability = row.miss_probability === null ? null : str(row.miss_probability, `${where}.miss_probability`)
  if ((option === 'ROAD') !== (tripId === null) || (option === 'ROAD') !== (missProbability === null)) {
    fail(`${where}: ROAD không có chuyến, sà lan phải có chuyến`)
  }
  if (missProbability !== null && !PROBABILITY.test(missProbability)) fail(`${where}.miss_probability không hợp lệ`)
  return {
    shipmentId: str(row.shipment_id, `${where}.shipment_id`),
    option,
    tripId,
    assignmentCostVnd: digits(row.assignment_cost_vnd, `${where}.assignment_cost_vnd`),
    co2eKg: digits(row.co2e_kg, `${where}.co2e_kg`),
    missProbability,
  }
}

function parseMode(value: unknown, where: string): { mode: HybridModeAllocation; decision: Json } {
  const row = obj(value, where)
  if (row.solve_status !== 'OPTIMAL') fail(`${where}.solve_status phải là OPTIMAL`)
  const parameters = obj(row.parameters, `${where}.parameters`)
  const rawAssignments = arr(row.assignments, `${where}.assignments`)
  const rawOpened = arr(row.opened_trip_costs, `${where}.opened_trip_costs`)
  const checks = arr(row.checks, `${where}.checks`).map((item, index) => {
    const check = obj(item, `${where}.checks[${index}]`)
    if (check.holds !== true) fail(`${where}: phép đối soát ${String(check.check)} không đạt`)
    return str(check.check, `${where}.checks[${index}].check`)
  })
  return {
    decision: { assignments: rawAssignments, opened_trip_costs: rawOpened } as Json,
    mode: {
      solveStatus: 'OPTIMAL',
      solverVersion: str(row.solver_version, `${where}.solver_version`),
      objectiveDefinition: str(row.objective_definition, `${where}.objective_definition`),
      parameters: {
        deltaVnd: parameters.delta_vnd === null ? null : digits(parameters.delta_vnd, `${where}.delta_vnd`),
        epsilonKgco2e: parameters.epsilon_kgco2e === null ? null : int(parameters.epsilon_kgco2e, `${where}.epsilon_kgco2e`),
        policyStatus: parameters.policy_status === null ? null : str(parameters.policy_status, `${where}.policy_status`),
      },
      totalCostVnd: digits(row.total_cost_vnd, `${where}.total_cost_vnd`),
      totalCo2eKg: digits(row.total_co2e_kg, `${where}.total_co2e_kg`),
      assignments: rawAssignments.map((item, index) => parseAssignment(item, `${where}.assignments[${index}]`)),
      openedTrips: rawOpened.map((item, index) => {
        const opened = obj(item, `${where}.opened_trip_costs[${index}]`)
        return {
          tripId: str(opened.trip_id, `${where}.opened_trip_costs[${index}].trip_id`),
          costVnd: digits(opened.cost_vnd, `${where}.opened_trip_costs[${index}].cost_vnd`),
        }
      }),
      tripLoads: arr(row.trip_loads, `${where}.trip_loads`).map((item, index) => {
        const load = obj(item, `${where}.trip_loads[${index}]`)
        return {
          tripId: str(load.trip_id, `${where}.trip_loads[${index}].trip_id`),
          teu: int(load.teu, `${where}.trip_loads[${index}].teu`),
          containers40: int(load.containers40, `${where}.trip_loads[${index}].containers40`),
          grossKg: int(load.gross_kg, `${where}.trip_loads[${index}].gross_kg`),
          kgco2e: int(load.kgco2e, `${where}.trip_loads[${index}].kgco2e`),
        }
      }),
      checks,
      decisionSha256: sha(row.decision_sha256, `${where}.decision_sha256`),
    },
  }
}

/** Reconcile one mode against its scenario input and the pinned preview counts. */
function reconcileMode(
  scenario: HybridAllocationScenario,
  mode: HybridMode,
  preview: HybridResearchPreview,
): string[] {
  const where = `${scenario.scenarioId}/${mode}`
  const result = scenario.modes[mode]
  const pinned = preview.scenarios.find((row) => row.scenarioId === scenario.scenarioId)?.evidence[mode]
  if (!pinned) return [`${where}: không có bằng chứng TV1 tương ứng trong preview`]
  const problems: string[] = []
  const shipments = new Map(scenario.shipments.map((row) => [row.shipmentId, row]))
  const trips = new Map(scenario.trips.map((row) => [row.tripId, row]))
  const seen = new Set<string>()
  const loads = new Map<string, { teu: number; containers40: number; grossKg: number; kgco2e: number }>()
  let cost = 0n
  let co2 = 0n
  let road = 0
  for (const row of result.assignments) {
    const shipment = shipments.get(row.shipmentId)
    if (!shipment) problems.push(`${where}: lô lạ ${row.shipmentId}`)
    else if (seen.has(row.shipmentId)) problems.push(`${where}: lô ${row.shipmentId} bị gán hai lần`)
    seen.add(row.shipmentId)
    cost += BigInt(row.assignmentCostVnd)
    co2 += BigInt(row.co2eKg)
    if (row.option === 'ROAD') {
      road += 1
      continue
    }
    if (!row.tripId || !trips.has(row.tripId)) {
      problems.push(`${where}: chuyến lạ ${row.tripId ?? '—'}`)
      continue
    }
    if (!shipment) continue
    const load = loads.get(row.tripId) ?? { teu: 0, containers40: 0, grossKg: 0, kgco2e: 0 }
    load.teu += shipment.teu
    load.containers40 += shipment.n40
    load.grossKg += shipment.grossKg
    load.kgco2e += Number(row.co2eKg)
    loads.set(row.tripId, load)
  }
  if (seen.size !== shipments.size) problems.push(`${where}: thiếu phân bổ cho ${shipments.size - seen.size} lô`)
  const used = [...loads.keys()].sort()
  const opened = result.openedTrips.map((row) => row.tripId).sort()
  if (used.join() !== opened.join()) problems.push(`${where}: chuyến mở không khớp chuyến được gán`)
  for (const row of result.openedTrips) cost += BigInt(row.costVnd)
  const recorded = [...result.tripLoads].sort((a, b) => a.tripId.localeCompare(b.tripId))
  if (
    recorded.length !== used.length ||
    recorded.some((row, index) => {
      const load = loads.get(used[index])
      return (
        row.tripId !== used[index] ||
        !load ||
        row.teu !== load.teu ||
        row.containers40 !== load.containers40 ||
        row.grossKg !== load.grossKg ||
        row.kgco2e !== load.kgco2e
      )
    })
  ) {
    problems.push(`${where}: tải theo chuyến không khớp phân bổ`)
  }
  for (const [tripId, load] of loads) {
    const trip = trips.get(tripId)
    if (!trip) continue
    if (load.teu > trip.capacityTeu || load.containers40 > Math.floor(trip.capacityTeu / 2)) {
      problems.push(`${where}: chuyến ${tripId} vượt sức chở TEU`)
    }
    if (load.grossKg > trip.capacityGrossKg) problems.push(`${where}: chuyến ${tripId} vượt ngân sách tải trọng`)
  }
  const chartered = used.filter((tripId) => trips.get(tripId)?.chartered).length
  const expect = (label: string, actual: string | number, wanted: string | number) => {
    if (String(actual) !== String(wanted)) problems.push(`${where}: ${label} ${actual} ≠ ${wanted}`)
  }
  expect('tổng chi phí', cost.toString(), result.totalCostVnd)
  expect('tổng chi phí so với TV1', result.totalCostVnd, pinned.totalCostVnd)
  expect('tổng CO₂e', co2.toString(), result.totalCo2eKg)
  expect('tổng CO₂e so với TV1', result.totalCo2eKg, pinned.totalCo2eKg)
  expect('lô ROAD', road, pinned.roadLots)
  expect('lô sà lan', result.assignments.length - road, pinned.bargeLots)
  expect('chuyến mở', used.length, pinned.tripsOpened)
  expect('chuyến thuê nguyên', chartered, pinned.charteredOpened)
  return problems
}

/**
 * Parse and verify the raw artifact text. `expectedSha256` defaults to the
 * pinned value; tests pass another value only to exercise the later checks.
 */
export async function verifyHybridAllocationEvidence(
  rawText: string,
  preview: HybridResearchPreview,
  options: { expectedSha256?: string; digest?: (text: string) => Promise<string> } = {},
): Promise<HybridAllocationEvidence> {
  const digest = options.digest ?? sha256Hex
  const expected = options.expectedSha256 ?? HYBRID_ALLOCATION_SHA256
  const artifactSha256 = await digest(rawText)
  if (artifactSha256 !== expected) fail('SHA-256 của tệp bằng chứng không khớp giá trị đã ghim')
  let parsed: unknown
  try {
    parsed = JSON.parse(rawText)
  } catch {
    fail('tệp bằng chứng không phải JSON hợp lệ')
  }
  const root = obj(parsed, 'evidence')
  if (root.format !== HYBRID_ALLOCATION_FORMAT) fail('định dạng không được hỗ trợ')
  if (root.logistics_ready !== false) fail('bằng chứng không được đánh dấu sẵn sàng vận hành')
  const packageId = str(root.package_id, 'package_id')
  const manifestSha256 = sha(root.manifest_sha256, 'manifest_sha256')
  const evidenceTv1Ref = str(root.evidence_tv1_ref, 'evidence_tv1_ref')
  if (packageId !== preview.packageId) fail('package_id khác preview')
  if (evidenceTv1Ref !== preview.evidenceTv1Ref) fail('tham chiếu bằng chứng TV1 khác preview')
  if (preview.scenarios.some((row) => row.provenance.manifestSha256 !== manifestSha256)) fail('SHA-256 manifest khác preview')
  const timing = obj(root.timing, 'timing')
  if (timing.gantt_eligible !== false) fail('bằng chứng không được tự nhận đủ điều kiện Gantt')
  const fieldSources = Object.fromEntries(
    Object.entries(obj(root.field_sources, 'field_sources')).map(([key, value]) => [
      key,
      arr(value, `field_sources.${key}`).map((item, index) => str(item, `field_sources.${key}[${index}]`)),
    ]),
  )

  const rejected = arr(root.rejected, 'rejected').map((item, index) => {
    const row = obj(item, `rejected[${index}]`)
    return {
      scenarioId: str(row.scenario_id, `rejected[${index}].scenario_id`),
      reason: str(row.reason, `rejected[${index}].reason`),
      classification: str(row.classification, `rejected[${index}].classification`),
    }
  })
  const problems: string[] = []
  const decisions: { where: string; decision: Json; sha256: string }[] = []
  const scenarios = arr(root.scenarios, 'scenarios').map((item, index): HybridAllocationScenario => {
    const row = obj(item, `scenarios[${index}]`)
    const scenarioId = str(row.scenario_id, `scenarios[${index}].scenario_id`)
    const modes = obj(row.modes, `${scenarioId}.modes`)
    if (Object.keys(modes).sort().join() !== [...HYBRID_MODES].sort().join()) fail(`${scenarioId} phải có đủ 3 mode`)
    const parsedModes = {} as Record<HybridMode, HybridModeAllocation>
    for (const mode of HYBRID_MODES) {
      const { mode: result, decision } = parseMode(modes[mode], `${scenarioId}/${mode}`)
      parsedModes[mode] = result
      decisions.push({ where: `${scenarioId}/${mode}`, decision, sha256: result.decisionSha256 })
    }
    const routeStatus = Object.fromEntries(
      Object.entries(obj(row.route_status, `${scenarioId}.route_status`)).map(([park, legs]) => [
        park,
        Object.fromEntries(
          Object.entries(obj(legs, `${scenarioId}.route_status.${park}`)).map(([leg, status]) => [
            leg,
            str(status, `${scenarioId}.route_status.${park}.${leg}`),
          ]),
        ),
      ]),
    )
    return {
      scenarioId,
      seed: int(row.seed, `${scenarioId}.seed`),
      inputSha256: Object.fromEntries(
        Object.entries(obj(row.input_sha256, `${scenarioId}.input_sha256`)).map(([name, value]) => [
          name,
          sha(value, `${scenarioId}.input_sha256.${name}`),
        ]),
      ),
      routeStatus,
      shipments: arr(row.shipments, `${scenarioId}.shipments`).map((value, i) => parseShipment(value, `${scenarioId}.shipments[${i}]`)),
      trips: arr(row.trips, `${scenarioId}.trips`).map((value, i) => parseTrip(value, `${scenarioId}.trips[${i}]`)),
      modes: parsedModes,
    }
  })

  const admittedIds = preview.scenarios.filter((row) => row.admission.status === 'ADMITTED').map((row) => row.scenarioId)
  if (scenarios.map((row) => row.scenarioId).sort().join() !== [...admittedIds].sort().join()) {
    problems.push('tập kịch bản có phân bổ khác tập ADMITTED của preview')
  }
  const rejectedPreview = preview.scenarios.filter((row) => row.admission.status === 'REJECTED')
  if (
    rejected.length !== rejectedPreview.length ||
    rejectedPreview.some((row) => {
      const match = rejected.find((item) => item.scenarioId === row.scenarioId)
      return !match || row.admission.status !== 'REJECTED' || match.reason !== row.admission.reason
    })
  ) {
    problems.push('danh sách REJECTED hoặc lý do khác preview')
  }
  for (const scenario of scenarios) {
    const pinned = preview.scenarios.find((row) => row.scenarioId === scenario.scenarioId)
    if (!pinned) continue
    const containers = scenario.shipments.reduce((sum, row) => sum + row.containers, 0)
    const teu = scenario.shipments.reduce((sum, row) => sum + row.teu, 0)
    if (
      scenario.seed !== pinned.seed ||
      scenario.shipments.length !== pinned.shipmentCount ||
      containers !== pinned.containerCount ||
      teu !== pinned.teu
    ) {
      problems.push(`${scenario.scenarioId}: đầu vào (seed/lô/container/TEU) khác preview`)
    }
    for (const mode of HYBRID_MODES) problems.push(...reconcileMode(scenario, mode, preview))
  }
  for (const item of decisions) {
    if ((await digest(canonicalJson(item.decision))) !== item.sha256) {
      problems.push(`${item.where}: digest quyết định không khớp`)
    }
  }
  if (problems.length) throw new HybridAllocationEvidenceError(problems)

  return {
    kind: 'research-allocation-evidence',
    isPlan: false,
    format: HYBRID_ALLOCATION_FORMAT,
    artifactSha256,
    packageId,
    manifestSha256,
    evidenceTv1Ref,
    logisticsReady: false,
    scope: str(root.scope, 'scope'),
    digestRule: str(root.digest, 'digest'),
    timing: {
      status: str(timing.status, 'timing.status'),
      ganttEligible: false,
      timeZone: str(timing.time_zone, 'timing.time_zone'),
      reason: str(timing.reason, 'timing.reason'),
    },
    fieldSources,
    rejected,
    scenarios,
  }
}

/** Load the bundled artifact lazily (own chunk) and verify it before use. */
export async function loadHybridAllocationEvidence(preview: HybridResearchPreview): Promise<HybridAllocationEvidence> {
  const module = await import('./research/hybrid/hybrid-allocation-evidence.v1.json?raw')
  return verifyHybridAllocationEvidence(module.default, preview)
}
