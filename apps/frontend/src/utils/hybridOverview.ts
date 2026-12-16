import {
  HYBRID_MODES,
  type HybridDemandTier,
  type HybridMode,
  type HybridResearchPreview,
  type HybridScenarioPreview,
  type HybridSeason,
} from '../data/hybridResearchPreview'

/**
 * Pure read-only views over the pinned Hybrid preview for the overview charts.
 * Every number comes from the preview (admission + pinned evidence counts);
 * nothing is derived from TEU, interpolated or filled in.
 */

export const HYBRID_TIERS: readonly HybridDemandTier[] = ['LOW', 'MEDIUM', 'HIGH']
export const HYBRID_SEASONS: readonly HybridSeason[] = ['dry', 'wet']
export const HYBRID_REPLICATES = [1, 2, 3, 4, 5] as const

/** Vietnamese gloss for admission reasons present in the evidence; the raw text is always shown too. */
const REJECTION_REASON_VI: Record<string, string> = {
  'conservative gross precheck failed': 'Không đạt kiểm tra sơ bộ tải trọng gross theo chính sách thận trọng',
}

export function describeRejectionReason(reason: string): string {
  return REJECTION_REASON_VI[reason] ?? reason
}

export function hybridReplicate(scenario: HybridScenarioPreview): number {
  const match = /_R([1-5])$/.exec(scenario.scenarioId)
  if (!match) throw new Error(`Unexpected Hybrid scenario id ${scenario.scenarioId}`)
  return Number(match[1])
}

export type HybridMatrixRow = {
  tier: HybridDemandTier
  seasons: { season: HybridSeason; cells: (HybridScenarioPreview | null)[] }[]
}

/** 3 tiers × 2 seasons × 5 replicates; a missing scenario stays null (never invented). */
export function buildHybridDesignMatrix(preview: HybridResearchPreview): HybridMatrixRow[] {
  const key = (tier: string, season: string, replicate: number) => `${tier}|${season}|${replicate}`
  const index = new Map<string, HybridScenarioPreview>()
  for (const scenario of preview.scenarios) {
    index.set(key(scenario.demandTier, scenario.season, hybridReplicate(scenario)), scenario)
  }
  return HYBRID_TIERS.map((tier) => ({
    tier,
    seasons: HYBRID_SEASONS.map((season) => ({
      season,
      cells: HYBRID_REPLICATES.map((replicate) => index.get(key(tier, season, replicate)) ?? null),
    })),
  }))
}

export type HybridAllocationBar =
  | {
      status: 'OK'
      scenario: HybridScenarioPreview
      roadLots: number
      multimodalLots: number
      totalLots: number
    }
  | { status: 'MISSING'; scenario: HybridScenarioPreview; reason: string }

export type HybridAllocationGroup = {
  tier: HybridDemandTier
  season: HybridSeason
  bars: HybridAllocationBar[]
  /** Scenarios in this tier/season rejected at admission (no allocation, never drawn as bars). */
  rejected: number
  rejectedScenarios: HybridScenarioPreview[]
}

/**
 * Lot split for ADMITTED scenarios from the pinned evidence of one mode.
 * ROAD + MULTIMODAL must equal the scenario's lot count; otherwise the bar is
 * reported as missing evidence instead of being drawn.
 */
export function buildHybridAllocationGroups(
  preview: HybridResearchPreview,
  mode: HybridMode = 'cheapest',
): HybridAllocationGroup[] {
  return HYBRID_TIERS.flatMap((tier) =>
    HYBRID_SEASONS.map((season) => {
      const rows = preview.scenarios
        .filter((s) => s.demandTier === tier && s.season === season)
        .sort((a, b) => hybridReplicate(a) - hybridReplicate(b))
      const bars: HybridAllocationBar[] = rows
        .filter((s) => s.admission.status === 'ADMITTED')
        .map((scenario) => {
          const evidence = scenario.evidence[mode]
          if (!evidence) return { status: 'MISSING', scenario, reason: 'Evidence không có kết quả cho mode này.' }
          const totalLots = evidence.roadLots + evidence.bargeLots
          if (totalLots !== scenario.shipmentCount) {
            return {
              status: 'MISSING',
              scenario,
              reason: `ROAD + MULTIMODAL (${totalLots}) không khớp số lô của kịch bản (${scenario.shipmentCount}).`,
            }
          }
          return { status: 'OK', scenario, roadLots: evidence.roadLots, multimodalLots: evidence.bargeLots, totalLots }
        })
      const rejectedScenarios = rows.filter((s) => s.admission.status === 'REJECTED')
      return { tier, season, bars, rejected: rejectedScenarios.length, rejectedScenarios }
    }),
  )
}

export type HybridResearchFlow = {
  total: number
  admitted: number
  rejected: number
  rejectionReasons: { reason: string; count: number }[]
  modeRunsExpected: number
  modeRunsOptimal: number
  modeRunsWithEvidence: number
  violationsTotal: number
  evidenceTv1Ref: string
}

/** Counts for the research flow diagram, read only from the pinned preview. */
export function buildHybridResearchFlow(preview: HybridResearchPreview): HybridResearchFlow {
  const admittedRows = preview.scenarios.filter((s) => s.admission.status === 'ADMITTED')
  const reasons = new Map<string, number>()
  for (const s of preview.scenarios) {
    if (s.admission.status === 'REJECTED') reasons.set(s.admission.reason, (reasons.get(s.admission.reason) ?? 0) + 1)
  }
  let withEvidence = 0
  let optimal = 0
  let violations = 0
  for (const s of admittedRows) {
    for (const mode of HYBRID_MODES) {
      const e = s.evidence[mode]
      if (!e) continue
      withEvidence += 1
      if (e.solveStatus === 'OPTIMAL') optimal += 1
      violations += e.violations
    }
  }
  return {
    total: preview.counts.total,
    admitted: preview.counts.admitted,
    rejected: preview.counts.rejected,
    rejectionReasons: [...reasons].map(([reason, count]) => ({ reason, count })),
    modeRunsExpected: admittedRows.length * HYBRID_MODES.length,
    modeRunsOptimal: optimal,
    modeRunsWithEvidence: withEvidence,
    violationsTotal: violations,
    evidenceTv1Ref: preview.evidenceTv1Ref,
  }
}
