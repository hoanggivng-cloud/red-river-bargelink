import { apiGet, apiPost } from './client'
import type { ObjectiveMode, PlanDetailRecord } from '../types/planning'

export type ImportedScenario = {
  tlc?: { available: boolean; reason: string | null; modelId: string; datasetVersion: string; registrySha256: string; variants: string[] }
  id: string
  demandTier: 'LOW' | 'MEDIUM' | 'HIGH'
  seed: number
  admission: { status: 'ADMITTED' | 'REJECTED'; reason: string | null; policyVersion: string }
  dataLabel: 'synthetic'
  logisticsReady: false
  verificationStatus: string
  weekStart: string
  season: string
  parameters: { epsilon_kgco2e: number; delta_vnd: number }
  trips: { id: string; code: string; departureAt: string; arrivalAt: string; capacityTeu: number; fullCharter: boolean }[]
  shipments: {
    id: string; referenceCode: string; origin: string
    containers20ft: number; containers40ft: number; readyAt: string; cutoffAt: string
  }[]
}
export type ResearchPlanRequest = {
  costModelId?: 'tlc-alignment-experimental-v1-2026-12-14'
  costVariant?: string
  scenarioId: string; shipmentIds: string[]; mode: ObjectiveMode
  betaBps: number; epsilonKgco2e?: number; deltaVnd?: number; idempotencyKey: string
}
export function parseImportedScenarios(raw: unknown): ImportedScenario[] {
  if (!Array.isArray(raw)) throw new Error('Danh sách kịch bản nghiên cứu không hợp lệ.')
  const seenScenarios = new Set<string>(), seenShipments = new Set<string>()
  for (const row of raw as ImportedScenario[]) {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string' ||
      seenScenarios.has(row.id) || row.dataLabel !== 'synthetic' || row.logisticsReady !== false ||
      row.verificationStatus !== 'NOT_VERIFIED_RESEARCH_ONLY' ||
      !['LOW', 'MEDIUM', 'HIGH'].includes(row.demandTier) || !Number.isSafeInteger(row.seed) ||
      !row.admission || !['ADMITTED', 'REJECTED'].includes(row.admission.status) ||
      row.admission.policyVersion !== 'gross-candidates.v1' ||
      (row.admission.status === 'REJECTED' && !row.admission.reason) ||
      !Array.isArray(row.shipments) || !Array.isArray(row.trips))
      throw new Error('Kịch bản thiếu provenance hoặc admission nghiên cứu hợp lệ.')
    seenScenarios.add(row.id)
    for (const lot of row.shipments) {
      if (!lot || typeof lot.id !== 'string' || seenShipments.has(lot.id) ||
        !Number.isSafeInteger(lot.containers20ft) || lot.containers20ft < 0 ||
        !Number.isSafeInteger(lot.containers40ft) || lot.containers40ft < 0)
        throw new Error('Danh sách lô nghiên cứu bị trùng hoặc không hợp lệ.')
      seenShipments.add(lot.id)
    }
  }
  return raw as ImportedScenario[]
}
export const listImportedScenarios = async (signal?: AbortSignal) =>
  parseImportedScenarios(await apiGet<unknown>('/research-planning/scenarios', signal))
export const createResearchPlan = (body: ResearchPlanRequest, signal?: AbortSignal) =>
  apiPost<PlanDetailRecord>('/research-planning/plans', body, signal, 70000)

export type ResearchTripOption = ImportedScenario['trips'][number] & {
  selectable: boolean; checks: Record<string, boolean>; reasons: string[]
  unverifiedConditions: string[]; scope: string
}
export type ResearchBreakevenOptions = {
  scenarioId: string; shipmentId: string; betaBps: number; trips: ResearchTripOption[]
}
export const listBreakevenOptions = (body: { scenarioId: string; shipmentId: string; betaBps: number }, signal?: AbortSignal) =>
  apiGet<ResearchBreakevenOptions>(`/research-planning/breakeven/options?${new URLSearchParams({ scenarioId: body.scenarioId, shipmentId: body.shipmentId, betaBps: String(body.betaBps) })}`, signal)
export type ResearchBreakevenResponse = {
  scenarioId: string; shipmentId: string; tripId: string; dataLabel: 'synthetic'; logisticsReady: false
  serviceType: 'SCHEDULED_SLOT' | 'FULL_CHARTER'
  eligibility: Omit<ResearchTripOption, keyof ImportedScenario['trips'][number]>
  provenance: { packageId: string; datasetVersion: string; manifestSha256: string; inputHash: string; sourceInputHash: string; sourceFiles: string[] }
  assessment: {
    status: string; recommendation: string | null; roadCostVnd: string | null; multimodalCostVnd: string | null
    deltaVnd: string | null; savingsPercent: string | null
    breakevenMinContainers: number | null; breakevenContinuous: { ratio: string; ratio_decimal: string } | null
    thresholdWithinSelectedTrip: boolean | null; thresholdUnit: string; capacityTeu: number
    missingInputs: string[]; notes: string[]
  }
  comparison: {
    scope: 'PINNED_RESEARCH_MODEL_ONLY'; roadCostVnd: string; multimodalVariableCostVnd: string
    fixedTripCostVnd: string; allocatedFixedCostVnd: string | null; riskCostVnd: string; multimodalCostVnd: string | null
    readyForTrip: boolean; meetsCutoff: boolean; withinBeta: boolean; fitsOneTrip: boolean; missProbability: string
  }
  components: { road: { code: string; amount_vnd: number }[]; multimodal: { code: string; amount_vnd: number }[] }
  limitations: string[]
  result: {
    status: string; missing_inputs: string[]; road_cost_vnd: string | null; multimodal_cost_vnd: string | null; recommendation: string | null
    total_teu: number; containers: { '20FT': number; '40FT': number }
  }
}
export const checkResearchBreakeven = (body: { scenarioId: string; shipmentId: string; tripId: string; betaBps: number }, signal?: AbortSignal) =>
  apiPost<ResearchBreakevenResponse>('/research-planning/breakeven', body, signal, 20000)
