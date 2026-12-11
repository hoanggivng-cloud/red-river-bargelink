import type { HybridAllocationEvidence, HybridAllocationScenario } from '../data/hybridAllocationEvidence'
import type { HybridMode, HybridResearchPreview, HybridScenarioPreview } from '../data/hybridResearchPreview'

export type ResearchSide = {
  scenario: HybridScenarioPreview
  mode: HybridMode
  allocation: HybridAllocationScenario | null
  unavailableReason: string | null
}

export type ResearchScenarioComparison = {
  a: ResearchSide
  b: ResearchSide
  shipmentTotalsDiffer: boolean
  teuTotalsDiffer: boolean
  costDeltaVnd: string | null
  costAbsoluteDifferenceVnd: string | null
  costDeltaPercent: number | null
  co2eDeltaKg: string | null
  co2eAbsoluteDifferenceKg: string | null
  co2eDeltaPercent: number | null
}

function side(
  preview: HybridResearchPreview,
  evidence: HybridAllocationEvidence,
  scenarioId: string,
  mode: HybridMode,
): ResearchSide {
  const scenario = preview.scenarios.find((row) => row.scenarioId === scenarioId)
  if (!scenario) throw new Error(`Kịch bản không có trong preview: ${scenarioId}`)
  if (scenario.admission.status === 'REJECTED') {
    return { scenario, mode, allocation: null, unavailableReason: `REJECTED · ${scenario.admission.reason} (${scenario.admission.classification})` }
  }
  const allocation = evidence.scenarios.find((row) => row.scenarioId === scenarioId) ?? null
  if (!allocation) return { scenario, mode, allocation: null, unavailableReason: 'Không có phân bổ đã xác minh cho kịch bản này.' }
  const result = allocation.modes?.[mode]
  if (!result || !/^\d+$/.test(result.totalCostVnd) || !/^\d+$/.test(result.totalCo2eKg)) {
    return { scenario, mode, allocation: null, unavailableReason: `Bằng chứng ${mode} thiếu hoặc không hợp lệ.` }
  }
  return { scenario, mode, allocation, unavailableReason: null }
}

function percent(delta: bigint, baseline: bigint): number | null {
  if (baseline === 0n) return null
  return (Number(delta) / Number(baseline)) * 100
}

function absolute(value: bigint | null): string | null {
  return value === null ? null : (value < 0n ? -value : value).toString()
}

/** B−A deltas derived only from verified, pinned F6 allocations. */
export function compareResearchScenarios(
  preview: HybridResearchPreview,
  evidence: HybridAllocationEvidence,
  scenarioAId: string,
  modeA: HybridMode,
  scenarioBId: string,
  modeB: HybridMode,
): ResearchScenarioComparison {
  const a = side(preview, evidence, scenarioAId, modeA)
  const b = side(preview, evidence, scenarioBId, modeB)
  const canCompare = a.allocation !== null && b.allocation !== null
  const aMode = a.allocation?.modes[modeA]
  const bMode = b.allocation?.modes[modeB]
  const costDelta = canCompare && aMode && bMode ? BigInt(bMode.totalCostVnd) - BigInt(aMode.totalCostVnd) : null
  const co2eDelta = canCompare && aMode && bMode ? BigInt(bMode.totalCo2eKg) - BigInt(aMode.totalCo2eKg) : null
  return {
    a,
    b,
    shipmentTotalsDiffer: a.scenario.shipmentCount !== b.scenario.shipmentCount,
    teuTotalsDiffer: a.scenario.teu !== b.scenario.teu,
    costDeltaVnd: costDelta?.toString() ?? null,
    costAbsoluteDifferenceVnd: absolute(costDelta),
    costDeltaPercent: costDelta === null || !aMode ? null : percent(costDelta, BigInt(aMode.totalCostVnd)),
    co2eDeltaKg: co2eDelta?.toString() ?? null,
    co2eAbsoluteDifferenceKg: absolute(co2eDelta),
    co2eDeltaPercent: co2eDelta === null || !aMode ? null : percent(co2eDelta, BigInt(aMode.totalCo2eKg)),
  }
}

export function perTeu(value: string, teu: number): string | null {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(teu) || teu <= 0) return null
  const amount = BigInt(value)
  const scaled = (amount * 100n * 2n + BigInt(teu)) / (2n * BigInt(teu))
  return `${scaled / 100n}.${String(scaled % 100n).padStart(2, '0')}`
}
