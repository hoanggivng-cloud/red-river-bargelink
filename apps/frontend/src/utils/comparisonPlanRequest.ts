import { ApiClientError, formatApiError, isAbortError } from '../api/client'
import { getHashQueryParam, type ResultsSourceQuery } from '../config/navigation'
import type { CatalogAndShipmentDataService, DataMode } from '../services/dataService'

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
