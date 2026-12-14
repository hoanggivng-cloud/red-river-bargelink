import { apiPost } from './client'
import type { ResearchBreakevenResponse } from './researchPlanning'

export type TlcSelection = { scenarioId: string; shipmentIds: string[]; betaBps: number }
export type TlcOptions = TlcSelection & { trips: {
  id: string; code: string; fullCharter: boolean; departureAt: string; capacityTeu: number
  selectable: boolean; reasons: string[]; totalTeu: number
  perLot?: { id: string; selectable: boolean; checks: Record<string, boolean>; reasons: string[] }[]
  grossKg?: number | null; scope?: string
}[] }
type Assessment = ResearchBreakevenResponse['assessment']
export type TlcReply = {
  costModelId?: string | null; riskPolicyOverride?: string | null
  scenarioId: string; shipmentIds: string[]; tripId: string; verificationStatus: 'ASSUMED_NOT_VERIFIED'
  serviceType: 'FULL_CHARTER_COHORT' | 'SCHEDULED_SLOT'; boundary: string; profileId: string
  cohort: { origin: string; lotCount: number; containers20ft: number; containers40ft: number; totalTeu: number; allocationRule: string }
  assessment: Assessment; breakevenMinTeu: number | null
  result: { status: string; barge_trips: number | null; containers: { '20FT': number; '40FT': number } }
  fixedTripCostVnd: string | null
  risk: { costVnd: string | null; probabilityBps: number; penaltyVndPerContainer: number; source: string }
  ledger: { id: string; name: string; mode: string; status: string; unit: string; basis: string; quantity: number | null
    unitAmountVnd: number | null; contributionVnd: string | null; includedIn: string | null; inclusion: string
    sourceIds: string[]; assumptionIds: string[]; conditions: string; containerFt: number | null }[]
  assumptions: { id: string; value: string | number; status: string; reason: string }[]
  sourceGaps: string[]; limitations: string[]
  sources: Record<string, { source_url: string; quote: string; evidence_file: string; effective_at?: string }>
  sensitivity: { variant: string; inputHash: string; assessment: Assessment; result: { barge_trips: number | null; trip_fixed_cost_vnd: string | null; total_teu: number } }[]
  provenance: { packageId: string; datasetVersion: string; inputHash: string; sourceInputHash: string; overlayPackageId: string; overlayManifestSha256: string }
}
export const getTlcOptions = (body: TlcSelection, signal?: AbortSignal) => apiPost<TlcOptions>('/research-planning/total-cost/options', body, signal)
export const calculateTlc = (body: TlcSelection & { tripId: string; profileId: 'TLC_RESEARCH_SEPARATE_V1'; costModelId?: string }, signal?: AbortSignal) =>
  apiPost<TlcReply>('/research-planning/total-cost', body, signal, 90000)
