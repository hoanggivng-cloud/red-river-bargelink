import { useEffect, useRef, useState, type ReactNode } from 'react'
import { computeSavedAllRoad, readSavedAllRoad, type SavedAllRoadResponse } from '../../api/savedAllRoad'
import { formatApiError, isAbortError } from '../../api/client'
import type { PlanDetailRecord } from '../../types/planning'
import { useDataMode } from '../../context/useDataMode'
import { useAuthSession } from '../../context/useAuthSession'
import { resolveBusinessAccess } from '../../context/businessAccess'
import { savedAllRoadView } from '../../utils/savedAllRoadView'
import { UnifiedComparison } from './UnifiedComparison'
import { SectionCard } from '../ui/SectionCard'
import { displayMetric } from './comparisonPresentation'

export function SavedAllRoadComparison({ plan, fallback, children }: { plan: PlanDetailRecord; fallback: ReactNode; children?: ReactNode }) {
  const { dataMode, capabilities } = useDataMode()
  const auth = useAuthSession()
  const access = resolveBusinessAccess('researchCalculate', dataMode, capabilities, auth)
  const [state, setState] = useState<{ id: string; response: SavedAllRoadResponse | null; error: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const active = useRef<AbortController | null>(null)
  const inFlight = useRef(false)
  useEffect(() => {
    const controller = new AbortController(); active.current?.abort(); active.current = controller
    inFlight.current = false
    readSavedAllRoad(plan.id, controller.signal).then(response => {
      if (response.planId !== plan.id) throw Error('Đối chứng thuộc kế hoạch khác.')
      if (!controller.signal.aborted) setState({ id: plan.id, response, error: '' })
    }).catch((error: unknown) => { if (!controller.signal.aborted && !isAbortError(error)) setState({ id: plan.id, response: null, error: formatApiError(error).message }) })
    return () => { controller.abort(); active.current?.abort() }
  }, [plan])
  const current = state?.id === plan.id ? state : null
  async function compute() {
    if (inFlight.current || !access.canWrite || !current?.response?.canCompute) return
    inFlight.current = true; setBusy(true)
    const controller = new AbortController(); active.current?.abort(); active.current = controller
    try {
      const response = await computeSavedAllRoad(plan.id, controller.signal)
      if (response.planId !== plan.id) throw Error('Đối chứng thuộc kế hoạch khác.')
      if (!controller.signal.aborted) setState({ id: plan.id, response, error: '' })
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setState({ id: plan.id, response: current?.response ?? null, error: formatApiError(error).message })
    } finally { if (!controller.signal.aborted) { inFlight.current = false; setBusy(false) } }
  }
  if (current?.response?.status === 'AVAILABLE' && !current.error) {
    let view: ReturnType<typeof savedAllRoadView> | null = null
    let failure = ''
    try { view = savedAllRoadView(current.response, plan) }
    catch (error) { failure = formatApiError(error).message }
    if (!view) return <><p role="alert">{failure}</p>{fallback}</>
      return <UnifiedComparison key={plan.id} view={view}>
        <p>Đối chứng lưu riêng · {current.response.calculatorVersion} · {current.response.createdAt}</p>
        <p>CO₂e ALL_ROAD − MILP: {displayMetric(current.response.result!.comparison.delta?.co2e_kg)} kg · {displayMetric(current.response.result!.comparison.delta?.co2e_percent)}%</p>
        {children}
        <details><summary>Chi phí và phát thải ALL_ROAD từng lô</summary><div className="table-wrap"><table className="data-table"><thead><tr><th>Lô</th><th>VND</th><th>kg CO₂e</th></tr></thead><tbody>{current.response.result!.comparison.all_road.assignments.map(a => <tr key={a.shipment_id}><td>{a.shipment_id}</td><td>{displayMetric(a.assignment_cost_vnd)}</td><td>{displayMetric(a.co2e_kg)}</td></tr>)}</tbody></table></div></details>
      </UnifiedComparison>
  }
  return <><SectionCard title="Đối chứng ALL_ROAD của kế hoạch này">
    {!current ? <p role="status">Đang đọc đối chứng đã lưu…</p> : <>
      {current.error && <p role="alert">{current.error}</p>}
      {current.response?.reasons.map(reason => <p key={reason}>{reason}</p>)}
      {current.response?.canCompute && <><button className="btn btn--primary" disabled={busy || !access.canWrite} onClick={() => void compute()}>{busy ? 'Đang tính và lưu đối chứng…' : 'Tính và lưu ALL_ROAD từ snapshot'}</button>{!access.canWrite && <p>{access.reason}</p>}</>}
    </>}
  </SectionCard>{fallback}</>
}
