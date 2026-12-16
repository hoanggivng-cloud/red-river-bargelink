import rawPreview from './research/hybrid/hybrid-research-preview.v1.json'

/**
 * Read-only adapter for the TV2 hybrid research scenarios (hybrid-v1).
 *
 * The JSON is exported by `bargelink_optimizer.hybrid_research` from the
 * hash-verified registry; an optimizer test keeps it byte-identical to that
 * export. It holds scenario metadata, TV1 admission and pinned evidence counts
 * only: no assignments and no plan. Nothing here creates or simulates a plan.
 */
export const HYBRID_PREVIEW_FORMAT = 'hybrid-research-preview.v1' as const
export const HYBRID_MODES = ['cheapest', 'balanced', 'green'] as const
export type HybridMode = (typeof HYBRID_MODES)[number]
export type HybridDemandTier = 'LOW' | 'MEDIUM' | 'HIGH'
export type HybridSeason = 'dry' | 'wet'

export type HybridEvidenceCounts = {
  solveStatus: 'OPTIMAL'
  totalCostVnd: string
  totalCo2eKg: string
  roadLots: number
  bargeLots: number
  tripsOpened: number
  charteredOpened: number
  violations: number
}

export type HybridAdmission =
  | { status: 'ADMITTED' }
  | { status: 'REJECTED'; reason: string; classification: string }

export type HybridScenarioPreview = {
  scenarioId: string
  demandTier: HybridDemandTier
  season: HybridSeason
  conditionId: string
  conditionMappingStatus: string
  seed: number
  weekStartUtc: string
  shipmentCount: number
  containerCount: number
  teu: number
  admission: HybridAdmission
  /** Empty for a rejected scenario: it was never solved. */
  evidence: Partial<Record<HybridMode, HybridEvidenceCounts>>
  provenance: {
    packageId: string
    dataStatus: string
    verificationStatus: string
    logisticsReady: false
    manifestSha256: string
  }
}

export type HybridResearchPreview = {
  kind: 'research-preview'
  isPlan: false
  packageId: string
  packageStatus: string
  logisticsReady: false
  evidenceTv1Ref: string
  scope: string
  scenarios: HybridScenarioPreview[]
  counts: { total: number; admitted: number; rejected: number }
}

const SCENARIO_ID = /^HYB_(LOW|MEDIUM|HIGH)_(DRY|WET)_R[1-5]$/
const SHA256 = /^[0-9a-f]{64}$/
const DIGITS = /^\d+$/

function fail(message: string): never {
  throw new Error(`Invalid hybrid research preview: ${message}`)
}

function record(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(`${where} must be an object`)
  return value as Record<string, unknown>
}

function text(value: unknown, where: string): string {
  if (typeof value !== 'string' || value.length === 0) fail(`${where} must be a non-empty string`)
  return value
}

function count(value: unknown, where: string): number {
  const number = typeof value === 'string' && DIGITS.test(value) ? Number(value) : value
  if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0) fail(`${where} must be a non-negative integer`)
  return number
}

function digits(value: unknown, where: string): string {
  if (typeof value !== 'string' || !DIGITS.test(value)) fail(`${where} must be a decimal integer string`)
  return value
}

function parseEvidence(value: unknown, where: string): HybridEvidenceCounts {
  const row = record(value, where)
  if (row.solve_status !== 'OPTIMAL') fail(`${where}.solve_status must be OPTIMAL`)
  return {
    solveStatus: 'OPTIMAL',
    totalCostVnd: digits(row.total_cost_vnd, `${where}.total_cost_vnd`),
    totalCo2eKg: digits(row.total_co2e_kg, `${where}.total_co2e_kg`),
    roadLots: count(row.road_lots, `${where}.road_lots`),
    bargeLots: count(row.barge_lots, `${where}.barge_lots`),
    tripsOpened: count(row.trips_opened, `${where}.trips_opened`),
    charteredOpened: count(row.chartered_opened, `${where}.chartered_opened`),
    violations: count(row.violations, `${where}.violations`),
  }
}

function parseScenario(value: unknown): HybridScenarioPreview {
  const row = record(value, 'scenario')
  const scenarioId = text(row.scenario_id, 'scenario_id')
  const match = SCENARIO_ID.exec(scenarioId)
  if (!match) fail(`unexpected scenario id ${scenarioId}`)
  const demandTier = row.demand_tier as HybridDemandTier
  const season = row.season as HybridSeason
  if (demandTier !== match[1] || season !== match[2].toLowerCase()) fail(`${scenarioId} tier/season mismatch`)

  const admissionRow = record(row.admission, `${scenarioId}.admission`)
  const modes = record(record(row.evidence, `${scenarioId}.evidence`).modes, `${scenarioId}.evidence.modes`)
  let admission: HybridAdmission
  const evidence: Partial<Record<HybridMode, HybridEvidenceCounts>> = {}
  if (admissionRow.status === 'REJECTED') {
    admission = {
      status: 'REJECTED',
      reason: text(admissionRow.reason, `${scenarioId}.admission.reason`),
      classification: text(admissionRow.classification, `${scenarioId}.admission.classification`),
    }
    if (Object.keys(modes).length) fail(`${scenarioId} is rejected but has solver evidence`)
  } else if (admissionRow.status === 'ADMITTED') {
    admission = { status: 'ADMITTED' }
    const keys = Object.keys(modes).sort()
    if (keys.join() !== [...HYBRID_MODES].sort().join()) fail(`${scenarioId} must have evidence for every mode`)
    for (const mode of HYBRID_MODES) evidence[mode] = parseEvidence(modes[mode], `${scenarioId}.${mode}`)
  } else {
    fail(`${scenarioId} has an unknown admission status`)
  }

  const condition = record(row.condition, `${scenarioId}.condition`)
  const provenance = record(row.provenance, `${scenarioId}.provenance`)
  if (provenance.logistics_ready !== false) fail(`${scenarioId} must not be logistics-ready`)
  const manifestSha256 = text(provenance.manifest_sha256, `${scenarioId}.manifest_sha256`)
  if (!SHA256.test(manifestSha256)) fail(`${scenarioId}.manifest_sha256 is not a SHA-256`)
  return {
    scenarioId,
    demandTier,
    season,
    conditionId: text(condition.data19_season_id, `${scenarioId}.condition`),
    conditionMappingStatus: text(condition.mapping_status, `${scenarioId}.condition.mapping_status`),
    seed: count(row.seed, `${scenarioId}.seed`),
    weekStartUtc: text(row.week_start_utc, `${scenarioId}.week_start_utc`),
    shipmentCount: count(row.shipment_count, `${scenarioId}.shipment_count`),
    containerCount: count(row.container_count, `${scenarioId}.container_count`),
    teu: count(row.teu, `${scenarioId}.teu`),
    admission,
    evidence,
    provenance: {
      packageId: text(provenance.package_id, `${scenarioId}.package_id`),
      dataStatus: text(provenance.data_status, `${scenarioId}.data_status`),
      verificationStatus: text(provenance.verification_status, `${scenarioId}.verification_status`),
      logisticsReady: false,
      manifestSha256,
    },
  }
}

export function parseHybridResearchPreview(value: unknown): HybridResearchPreview {
  const root = record(value, 'preview')
  if (root.format !== HYBRID_PREVIEW_FORMAT) fail('unsupported format')
  if (root.logistics_ready !== false) fail('package must not be logistics-ready')
  if (root.package_status !== 'RESEARCH_ONLY_NOT_VERIFIED') fail('package must be research-only')
  if (!Array.isArray(root.scenarios)) fail('scenarios must be an array')
  const scenarios = root.scenarios.map(parseScenario)
  if (new Set(scenarios.map((row) => row.scenarioId)).size !== scenarios.length) fail('duplicate scenario id')
  const admitted = scenarios.filter((row) => row.admission.status === 'ADMITTED').length
  return {
    kind: 'research-preview',
    isPlan: false,
    packageId: text(root.package_id, 'package_id'),
    packageStatus: 'RESEARCH_ONLY_NOT_VERIFIED',
    logisticsReady: false,
    evidenceTv1Ref: text(root.evidence_tv1_ref, 'evidence_tv1_ref'),
    scope: text(root.scope, 'scope'),
    scenarios,
    counts: { total: scenarios.length, admitted, rejected: scenarios.length - admitted },
  }
}

export function getHybridResearchPreview(): HybridResearchPreview {
  return parseHybridResearchPreview(rawPreview)
}
