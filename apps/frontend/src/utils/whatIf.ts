import { ApiClientError } from '../api/client'
import { getHashQueryParam, type ResultsSourceQuery } from '../config/navigation'
import type { CatalogAndShipmentDataService, DataMode } from '../services/dataService'
import type { PlanStatus } from '../types/planning'
import { buildF6PlanBundle } from './planningHelpers'

export const WHAT_IF_SCENARIOS = [
  {
    id: 'fuel', label: 'Giá dầu tăng hoặc giảm', parameter: 'Cước xe tải và cước sà lan',
    unit: 'percent', levels: [-20, -10, 10, 20],
    scope: 'Mức tham khảo cho cước trong kịch bản giá dầu. Chờ quy tắc chuyển biến động giá dầu thành biến động cước.',
  },
  {
    id: 'port-infrastructure', label: 'Giảm phí hạ tầng cảng cho hàng đi thủy', parameter: 'Phí hạ tầng cảng',
    unit: 'percent', levels: [-50, -100],
    scope: 'Áp dụng theo phạm vi hàng đi thủy cần được xác nhận trong contract.',
  },
  {
    id: 'road-tolls', label: 'Tăng phí BOT, cao tốc', parameter: 'Phí BOT và cao tốc',
    unit: 'percent', levels: [10, 20],
    scope: 'Cần xác nhận tuyến, chặng và cấu phần phí được áp dụng.',
  },
  {
    id: 'handling', label: 'Giảm phí nâng hạ cho hàng đi thủy', parameter: 'Phí nâng hạ',
    unit: 'percent', levels: [-20, -40],
    scope: 'Cần xác nhận tác nghiệp nâng hạ và phạm vi hàng đi thủy được giảm phí.',
  },
  {
    id: 'barge-frequency', label: 'Tăng tần suất sà lan', parameter: 'Số chuyến sà lan',
    unit: 'factor', levels: [1.5, 2],
    scope: 'Chờ TV1/TV2 xác nhận lịch mới và quy tắc làm tròn số chuyến.',
  },
  {
    id: 'berth-priority', label: 'Cảng ưu tiên cầu bến cho sà lan', parameter: 'Thời gian chờ cầu bến',
    unit: 'percent', levels: [-25, -50],
    scope: 'Mức điều chỉnh áp dụng cho thời gian chờ. Tác động tới rủi ro lỡ tàu chờ mô hình của TV1.',
  },
] as const

export type WhatIfDraft = { scenarioId: string; level: string }
type DraftAction = { type: 'scenario' | 'level'; value: string } | { type: 'reset' }

export const EMPTY_WHAT_IF_DRAFT: WhatIfDraft = { scenarioId: '', level: '' }

export function changeWhatIfDraft(draft: WhatIfDraft, action: DraftAction): WhatIfDraft {
  if (action.type === 'reset') return EMPTY_WHAT_IF_DRAFT
  if (action.type === 'scenario') return { scenarioId: action.value, level: '' }
  return { ...draft, level: action.value }
}

export function validateWhatIfDraft(draft: WhatIfDraft) {
  const scenario = WHAT_IF_SCENARIOS.find((group) => group.id === draft.scenarioId)
  if (!scenario) return { kind: draft.scenarioId ? 'invalid' : 'unselected' } as const
  if (!draft.level) return { kind: 'missingLevel', scenario } as const
  const level = scenario.levels.find((choice) => String(choice) === draft.level)
  if (level === undefined) return { kind: 'invalid' } as const
  return { kind: 'ready', scenario, level } as const
}

const viNumber = new Intl.NumberFormat('vi-VN')

export function formatWhatIfLevel(level: number, unit: 'percent' | 'factor'): string {
  if (unit === 'factor') return `×${viNumber.format(level)}`
  return `${level < 0 ? '−' : '+'}${viNumber.format(Math.abs(level))}%`
}

type WhatIfReference = { planId: string; source: ResultsSourceQuery }

export function getWhatIfReferenceHash(reference?: WhatIfReference): string {
  if (!reference) return '#/what-if'
  const query = new URLSearchParams({ source: reference.source, planId: reference.planId })
  return `#/what-if?${query}`
}

export function resolveWhatIfReference(hash: string, mode: DataMode, researchPlanId: string) {
  const planId = getHashQueryParam(hash, 'planId')
  const source = getHashQueryParam(hash, 'source')
  if (!planId && !source) return { kind: 'unselected' } as const
  if (planId && source === mode) return { kind: 'read', planId, source } as const
  if (source === 'research' && mode === 'mock' && planId === researchPlanId) {
    return { kind: 'research', planId, source } as const
  }
  return { kind: 'blocked' } as const
}

export function isWhatIfReferenceStatus(status: PlanStatus): boolean {
  return status === 'succeeded' || status === 'feasible'
}

export async function loadWhatIfReference(
  service: Pick<CatalogAndShipmentDataService, 'mode' | 'getPlanDetail'>,
  reference: { planId: string; source: DataMode },
  signal: AbortSignal,
) {
  signal.throwIfAborted()
  if (service.mode !== reference.source) {
    throw new ApiClientError({ kind: 'response', message: 'Nguồn của kế hoạch tham chiếu không khớp chế độ dữ liệu.' })
  }
  const detail = await service.getPlanDetail(reference.planId, signal)
  signal.throwIfAborted()
  if (typeof detail?.id !== 'string' || detail.id.toLowerCase() !== reference.planId.toLowerCase() || !Array.isArray(detail.assignments)) {
    throw new ApiClientError({ kind: 'response', message: 'Phản hồi Read API không khớp kế hoạch tham chiếu hoặc thiếu phân bổ.' })
  }
  const declaredSnapshotIds = [detail.inputSnapshot, detail.outputSnapshot].flatMap((snapshot) =>
    [snapshot?.planId, snapshot?.plan_id].filter((id): id is string => typeof id === 'string' && id.trim().length > 0),
  )
  if (declaredSnapshotIds.some((id) => id.trim().toLowerCase() !== detail.id.toLowerCase())) {
    throw new ApiClientError({ kind: 'response', message: 'Snapshot đã lưu thuộc một kế hoạch khác.' })
  }
  return buildF6PlanBundle(detail, [], reference.source === 'api' ? 'real_read_api' : 'mock_ui_shape_only')
}
