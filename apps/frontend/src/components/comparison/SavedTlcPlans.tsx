import { useEffect, useState } from 'react'
import { getPlanDetail, listPlans } from '../../api/plans'
import { formatApiError, isAbortError } from '../../api/client'
import type { PlanDetailRecord } from '../../types/planning'
import { OBJECTIVE_MODE_META } from '../../types/planning'
import { getComparisonHash } from '../../config/navigation'
import { fetchAllPaginated, formatPlanShortId } from '../../utils/planningHelpers'
import { savedResearchCostKind, sameSavedShipmentScope } from '../../utils/comparisonPlanRequest'

/** Explicit navigation only; never substitutes another plan's metrics or runs F5. */
export function SavedTlcPlans({ plan }: { plan: PlanDetailRecord }) {
  const [state, setState] = useState<{ id: string; plans: PlanDetailRecord[]; error: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const { items } = await fetchAllPaginated((page, signal) => listPlans({ page, limit: 50 }, signal), controller.signal)
      const details = await Promise.all(items.filter(p => p.status === 'succeeded' || p.status === 'feasible')
        .map(p => getPlanDetail(p.id, controller.signal)))
      if (!controller.signal.aborted) setState({ id: plan.id, plans: details.filter(p => savedResearchCostKind(p) === 'tlc' && sameSavedShipmentScope(plan, p)), error: '' })
    }
    load().catch((error: unknown) => {
      if (!controller.signal.aborted && !isAbortError(error)) setState({ id: plan.id, plans: [], error: formatApiError(error).message })
    })
    return () => controller.abort()
  }, [plan])
  const current = state?.id === plan.id ? state : null
  return <div className="page-stack">
    <p>Kế hoạch TLC đã lưu cho cùng kịch bản và tập lô:</p>
    {!current ? <p role="status">Đang tìm kế hoạch TLC…</p> : current.error ? <p role="alert">Không đọc được danh sách: {current.error}</p> : current.plans.length ?
      <div className="f6-header-controls">{current.plans.map(p => <a key={p.id} className="btn btn--secondary" href={`${getComparisonHash(p.id, 'api')}&view=tlc`}>
        TLC · {formatPlanShortId(p.id)} · {OBJECTIVE_MODE_META[p.objectiveMode].label} · {String((p.inputSnapshot.request as { costVariant?: string } | undefined)?.costVariant ?? 'Chưa có biến thể')}
      </a>)}</div> : <p>Chưa có kế hoạch TLC cùng tập lô. Chọn cấu hình TLC khi lập kế hoạch F5 để lưu cả MILP và đối chứng ALL_ROAD.</p>}
    <p>Chọn liên kết để mở kế hoạch đó; số liệu của kế hoạch hiện tại được giữ nguyên.</p>
  </div>
}
