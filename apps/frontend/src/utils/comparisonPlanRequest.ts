import { ApiClientError, formatApiError, isAbortError } from '../api/client'
import { getHashQueryParam, type ResultsSourceQuery } from '../config/navigation'
import type { CatalogAndShipmentDataService, DataMode } from '../services/dataService'
import type { PlanDetailRecord } from '../types/planning'

export function savedResearchCostKind(detail: PlanDetailRecord): 'tlc' | 'legacy' | null {
  if (detail.inputSnapshot.snapshotVersion !== 'research-planning.v1') return null
  return detail.inputSnapshot.costAlignment != null ? 'tlc' : 'legacy'
}

export function sameSavedShipmentScope(a: PlanDetailRecord, b: PlanDetailRecord): boolean {
  if (typeof a.inputSnapshot.scenarioId !== 'string' || a.inputSnapshot.scenarioId !== b.inputSnapshot.scenarioId) return false
  const ids = (p: PlanDetailRecord) => p.assignments.map(row => row.shipmentId).sort()
  const left = ids(a), right = ids(b)
  return left.length > 0 && new Set(left).size === left.length && new Set(right).size === right.length &&
    left.length === right.length && left.every((id, i) => id === right[i])
}

export function readComparisonSelection(hash: string): {
  planId: string
  explicitEmpty: boolean
  source: ResultsSourceQuery | null
} {
  const planId = getHashQueryParam(hash, 'planId') ?? ''
  const source = getHashQueryParam(hash, 'source')
  return {
    planId: planId === 'none' ? '' : planId,
    explicitEmpty: planId === 'none',
    source: source === 'api' || source === 'mock' || source === 'research'
      ? source
      : null,
  }
}

export function resolveComparisonTarget(
  selection: ReturnType<typeof readComparisonSelection>,
  mode: DataMode,
  researchPlanId: string,
  firstPlanId: string | undefined,
) {
  if (selection.explicitEmpty) return { planId: '', research: false, blocked: false }
  if (selection.source === 'research') {
    const research = mode === 'mock' && (!selection.planId || selection.planId === researchPlanId)
    return { planId: '', research, blocked: !research }
  }
  const blocked = selection.source !== null && selection.source !== mode
  return {
    planId: blocked ? '' : selection.planId || firstPlanId || '',
    research: false,
    blocked,
  }
}

export async function loadComparisonPlan(
  service: Pick<CatalogAndShipmentDataService, 'getPlanDetail' | 'getPlanComparisonBaselines'>,
  planId: string,
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  const detail = await service.getPlanDetail(planId, signal)
  signal.throwIfAborted()
  if (typeof detail?.id !== 'string' ||
    detail.id.toLowerCase() !== planId.toLowerCase() || !Array.isArray(detail.assignments)) {
    throw new ApiClientError({
      kind: 'response',
      message: 'Phản hồi chi tiết không khớp kế hoạch F7 đã chọn.',
    })
  }
  const costKind = savedResearchCostKind(detail)
  if (costKind !== null) {
    return {
      detail, baselineResponse: null, apiBaselineNotImplemented: false,
      apiBaselineNotice: costKind === 'legacy'
        ? 'Kế hoạch Hybrid gốc chưa lưu đối chứng ALL_ROAD. Chi phí MILP và kết quả kiểm tra giữ theo kế hoạch này; chọn một kế hoạch TLC đã lưu để xem so sánh đầy đủ.'
        : null,
    }
  }
  try {
    const baselineResponse = await service.getPlanComparisonBaselines(detail.id, signal)
    signal.throwIfAborted()
    return { detail, baselineResponse, apiBaselineNotImplemented: false, apiBaselineNotice: null }
  } catch (error: unknown) {
    signal.throwIfAborted()
    if (isAbortError(error)) throw error
    const formatted = formatApiError(error)
    const apiBaselineNotImplemented = error instanceof ApiClientError && error.statusCode === 501
    return {
      detail,
      baselineResponse: null,
      apiBaselineNotImplemented,
      apiBaselineNotice: formatted.message,
    }
  }
}
