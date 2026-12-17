import { useEffect, useState } from 'react'
import { apiGet, formatApiError, isAbortError } from '../../api/client'
import { SectionCard } from '../ui/SectionCard'
import { getPlanDetail, listPlans } from '../../api/plans'
import type { PlanDetailRecord, PlanSummaryRecord } from '../../types/planning'
import { PageHeader } from '../ui/PageHeader'
import { navigateToHash, getComparisonHash } from '../../config/navigation'
import { fetchAllPaginated, formatPlanShortId } from '../../utils/planningHelpers'
import { UnifiedComparison } from './UnifiedComparison'
import { tlcComparisonView } from './tlcComparisonView'
import { savedResearchCostKind } from '../../utils/comparisonPlanRequest'
import { SavedAllRoadComparison } from './SavedAllRoadComparison'

type Metrics = { total_cost_vnd: string; total_co2e_kg: string }
type Plan = { metrics: Metrics; verification: { violations: string[] }; assignments: { shipment_id: string; option: 'ROAD' | 'MULTIMODAL'; trip_id: string | null; assignment_cost_vnd?: string; co2e_kg?: string }[] }
type Fee = { shipmentId: string; tripId: string | null; name: string; basis: string; quantity: number; unitAmountVnd: number; amountVnd: string; sourceIds: string[]; status: string; inclusion: string }
export type TlcComparisonResponse = {
  planId: string; scenarioId: string; inputHash: string; counts: { lots: number; containers: number; teu: number }
  metadata: { modelId: string; variant: string; datasetVersion: string; artifactSha256: string; profileManifestSha256: string; boundary: string; co2Scope: string; cohortLimit: string; sourceGaps: string[]; assumptions: { id: string; value: string | number; reason: string; status: string }[]; ledger?: { lines: { id: string; name: string; status: string; inclusion: string; sourceIds: string[] }[] }[] }
  comparison: { all_road: Plan; delta: null | { vnd: string; percent: string | null; co2e_kg: string; co2e_percent: string | null }; heuristic_status: string }
  milp: { status: string; plan: Plan | null }
  costDetails: { allRoad: Fee[]; milp: Fee[]; fixedTrips: { trip_id: string; cost_vnd: string }[] }
}
const number = (value: string | number) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** Read-only F7 experimental surface. No repricing, Mock substitution or direct Python calls. */
export function ExperimentalCostComparison({ planId }: { planId?: string | null }) {
  const [response, setResponse] = useState<{ id: string; data: TlcComparisonResponse | null; detail: PlanDetailRecord | null; error: string } | null>(null)
  const [plans, setPlans] = useState<PlanSummaryRecord[]>([])
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    fetchAllPaginated((page, signal) => listPlans({ page, limit: 50 }, signal), controller.signal)
      .then(({ items }) => Promise.all(items.map(p => getPlanDetail(p.id, controller.signal))))
      .then(details => { if (!controller.signal.aborted) setPlans(details.filter(p => savedResearchCostKind(p) === 'tlc')) })
      .catch(() => { if (!controller.signal.aborted) setPlans([]) })
    return () => controller.abort()
  }, [])
  useEffect(() => {
    if (!planId) return
    const controller = new AbortController()
    Promise.all([apiGet<TlcComparisonResponse>(`/research-planning/plans/${encodeURIComponent(planId)}/cost-comparison`, controller.signal), getPlanDetail(planId, controller.signal)])
      .then(([value, detail]) => {
        if (value.planId !== planId || value.scenarioId !== detail.inputSnapshot.scenarioId || value.inputHash !== detail.inputSnapshot.inputHash) throw new Error('Kết quả đối chứng không khớp kế hoạch, kịch bản hoặc input hash.')
        if (!controller.signal.aborted) setResponse({ id: planId, data: value, detail, error: '' })
      })
      .catch((e: unknown) => { if (!controller.signal.aborted && !isAbortError(e)) setResponse({ id: planId, data: null, detail: null, error: formatApiError(e).message }) })
    return () => controller.abort()
  }, [planId, reload])
  if (!planId) return <SectionCard title="So sánh phương án"><p>Chưa chọn kế hoạch Backend để so sánh.</p></SectionCard>
  return <div className="page-stack">
    <PageHeader title="So sánh phương án" subtitle="Đối chiếu kết quả nghiên cứu trên cùng kịch bản và đầu vào đã lưu." stageLabel="Backend – Nghiên cứu Hybrid" stageTone="info" actions={<div className="f6-header-controls">
      <select className="f6-plan-select" aria-label="Chọn kế hoạch F7 để so sánh" value={planId} onChange={e => navigateToHash(getComparisonHash(e.target.value, 'api'))}>
        {!plans.some(p => p.id === planId) && <option value={planId}>Kế hoạch {formatPlanShortId(planId)}</option>}
        {plans.map(p => <option key={p.id} value={p.id}>TLC · {formatPlanShortId(p.id)}</option>)}
      </select>
      <button type="button" className="btn btn--secondary" onClick={() => { setResponse(null); setReload(n => n + 1) }}>Tải lại</button>
      <a className="btn btn--secondary" href={`#/results?source=api&planId=${encodeURIComponent(planId)}`}>Xem kết quả</a>
    </div>} />
    {response?.id === planId && response.data && response.detail && !response.error ?
      <SavedAllRoadComparison key={planId} plan={response.detail} fallback={<ExperimentalCostResult data={response.data} detail={response.detail} />}>
        <ExperimentalCostDetails data={response.data} detail={response.detail} />
      </SavedAllRoadComparison> :
      <ExperimentalCostResult data={null} error={response?.id === planId ? response.error : ''} />}
  </div>
}

export function ExperimentalCostResult({ data, detail = null, error = '' }: { data: TlcComparisonResponse | null; detail?: PlanDetailRecord | null; error?: string }) {
  if (!data || error) return <SectionCard title="So sánh phương án"><p role={error ? 'alert' : 'status'}>{error || 'Đang đọc đối chứng đã lưu…'}</p></SectionCard>
  return <UnifiedComparison key={data.planId} view={tlcComparisonView(data, detail)}>
    <ExperimentalCostDetails data={data} detail={detail} />
    </UnifiedComparison>
}

export function ExperimentalCostDetails({ data, detail }: { data: TlcComparisonResponse; detail: PlanDetailRecord | null }) {
  return <>
      <p>{data.metadata.boundary}</p><p>{data.metadata.co2Scope}</p>
      <p>Luật kinh nghiệm · trạng thái gốc: {data.comparison.heuristic_status}</p>
      <details><summary>Danh mục các nhóm phí TLC từ dữ liệu nguồn</summary>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Nhóm phí / mã gốc</th><th>Trạng thái</th><th>Phạm vi tính phí</th><th>Nguồn</th></tr></thead><tbody>
          {[...new Map((data.metadata.ledger ?? []).flatMap(e => e.lines).map(l => [JSON.stringify([l.id, l.status, l.inclusion, l.sourceIds]), l])).values()].map((l, i) => <tr key={i}><td>{l.name}<br />{l.id}</td><td>{l.status}</td><td>{l.inclusion}</td><td>{l.sourceIds.join(', ')}</td></tr>)}
        </tbody></table></div>
        {!data.metadata.ledger?.length && <p>Chưa có danh mục nhóm phí trong phản hồi.</p>}
      </details>
      {(['allRoad', 'milp'] as const).map((key) => <details key={key}><summary>Chi tiết phí {key === 'milp' ? 'MILP' : 'ALL_ROAD'}</summary>
        <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Lô / chuyến</th><th>Khoản phí</th><th>Đơn vị</th><th>Số lượng</th><th>Đơn giá VND</th><th>Thành tiền VND</th><th>Trạng thái / nguồn</th></tr></thead><tbody>{data.costDetails[key].map((fee, i) => <tr key={i}><td>{fee.shipmentId}<br />{fee.tripId}</td><td>{fee.name}<br />{fee.inclusion}</td><td>{fee.basis}</td><td>{fee.quantity}</td><td>{number(fee.unitAmountVnd)}</td><td>{number(fee.amountVnd)}</td><td>{fee.status}<br />{fee.sourceIds.join(', ')}</td></tr>)}</tbody></table></div>
        {key === 'milp' && <p>Phí cố định tính một lần mỗi chuyến mở: {data.costDetails.fixedTrips.map((f) => `${f.trip_id}: ${number(f.cost_vnd)} VND`).join('; ') || 'Không mở chuyến'}. Không phân bổ tùy ý xuống từng lô.</p>}
      </details>)}
      <details><summary>Giả định, khoản thiếu và truy vết</summary>
        {data.metadata.assumptions.map((a) => <p key={a.id}>{a.id}: {String(a.value)} · {a.status} · {a.reason}</p>)}
        {data.metadata.sourceGaps.map((s, i) => <p key={i}>{s}</p>)}
        <p>{data.metadata.cohortLimit}</p><p style={{ overflowWrap: 'anywhere' }}>Dataset {data.metadata.datasetVersion}; model {data.metadata.modelId}; input {data.inputHash}; artifact {data.metadata.artifactSha256}; F4 profile {data.metadata.profileManifestSha256}</p>
        <p>Output hash: API hiện chưa cung cấp.</p>
      </details>

      {detail && <details><summary>Snapshot đầu vào / đầu ra gốc</summary><pre>{JSON.stringify({ inputSnapshot: detail.inputSnapshot, outputSnapshot: detail.outputSnapshot }, null, 2)}</pre></details>}
    </>
}
