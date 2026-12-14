import { useEffect, useState } from 'react'
import { apiGet, formatApiError, isAbortError } from '../../api/client'
import { SectionCard } from '../ui/SectionCard'

type Metrics = { total_cost_vnd: string; total_co2e_kg: string }
type Plan = { metrics: Metrics; verification: { violations: string[] } }
type Fee = { shipmentId: string; tripId: string | null; name: string; basis: string; quantity: number; unitAmountVnd: number; amountVnd: string; sourceIds: string[]; status: string; inclusion: string }
type Response = {
  planId: string; scenarioId: string; inputHash: string; counts: { lots: number; containers: number; teu: number }
  metadata: { modelId: string; variant: string; datasetVersion: string; artifactSha256: string; profileManifestSha256: string; boundary: string; co2Scope: string; cohortLimit: string; sourceGaps: string[]; assumptions: { id: string; value: string | number; reason: string; status: string }[] }
  comparison: { all_road: Plan; delta: null | { vnd: string; percent: string | null; co2e_kg: string; co2e_percent: string | null }; heuristic_status: string }
  milp: { status: string; plan: Plan | null }
  costDetails: { allRoad: Fee[]; milp: Fee[]; fixedTrips: { trip_id: string; cost_vnd: string }[] }
}
const number = (value: string | number) => Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 4 })

/** Read-only F7 experimental surface. No repricing, Mock substitution or direct Python calls. */
export function ExperimentalCostComparison({ planId }: { planId?: string | null }) {
  const [response, setResponse] = useState<{ id: string; data: Response | null; error: string } | null>(null)
  useEffect(() => {
    if (!planId) return
    const controller = new AbortController()
    apiGet<Response>(`/research-planning/plans/${encodeURIComponent(planId)}/cost-comparison`, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResponse({ id: planId, data: value, error: '' }) })
      .catch((e: unknown) => { if (!controller.signal.aborted && !isAbortError(e)) setResponse({ id: planId, data: null, error: formatApiError(e).message }) })
    return () => controller.abort()
  }, [planId])
  if (!planId) return null
  return <ExperimentalCostResult data={response?.id === planId ? response.data : null} error={response?.id === planId ? response.error : ''} />
}

export function ExperimentalCostResult({ data, error = '' }: { data: Response | null; error?: string }) {
  return <SectionCard className="experimental-cost-comparison" title="F7 · Total Logistics Cost thử nghiệm" description="Mô hình nghiên cứu, chưa phê duyệt nghiệp vụ. Đối chứng từ cùng input và giả định đã lưu; không áp dụng ngưỡng F4 để chặn F5.">
    {error && <p role="status">{error}</p>}
    {!data && !error && <p role="status">Đang đọc đối chứng đã lưu…</p>}
    {data && <>
      <p>{data.scenarioId} · {data.metadata.variant} · {data.counts.lots} lô · {data.counts.containers} container · {data.counts.teu} TEU</p>
      <p>{data.metadata.boundary}</p>
      <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Phương án</th><th>Tổng VND</th><th>CO₂e kg (vận chuyển)</th><th>Validation</th></tr></thead><tbody>
        <tr><td>ALL_ROAD</td><td>{number(data.comparison.all_road.metrics.total_cost_vnd)}</td><td>{number(data.comparison.all_road.metrics.total_co2e_kg)}</td><td>{data.comparison.all_road.verification.violations.join('; ') || 'PASS'}</td></tr>
        <tr><td>MILP · {data.milp.status}</td><td>{data.milp.plan ? number(data.milp.plan.metrics.total_cost_vnd) : 'Chưa có nghiệm'}</td><td>{data.milp.plan ? number(data.milp.plan.metrics.total_co2e_kg) : '—'}</td><td>{data.milp.plan?.verification.violations.join('; ') || (data.milp.plan ? 'PASS' : 'Không có nghiệm')}</td></tr>
      </tbody></table></div>
      {data.comparison.delta && <p>ALL_ROAD − MILP: <strong>{number(data.comparison.delta.vnd)} VND ({data.comparison.delta.percent === null ? '—' : number(data.comparison.delta.percent)}%)</strong>; CO₂e: {number(data.comparison.delta.co2e_kg)} kg ({data.comparison.delta.co2e_percent === null ? '—' : number(data.comparison.delta.co2e_percent)}%). Đây là kết quả mô phỏng, không phải hiệu quả vận hành đã xác minh.</p>}
      <p>{data.metadata.co2Scope} · Heuristic: {data.comparison.heuristic_status}</p>
      {(['allRoad', 'milp'] as const).map((key) => <details key={key}><summary>Chi tiết phí {key === 'milp' ? 'MILP' : 'ALL_ROAD'}</summary>
        <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>Lô / chuyến</th><th>Khoản phí</th><th>Đơn vị</th><th>Số lượng</th><th>Đơn giá VND</th><th>Thành tiền VND</th><th>Trạng thái / nguồn</th></tr></thead><tbody>{data.costDetails[key].map((fee, i) => <tr key={i}><td>{fee.shipmentId}<br />{fee.tripId}</td><td>{fee.name}<br />{fee.inclusion}</td><td>{fee.basis}</td><td>{fee.quantity}</td><td>{number(fee.unitAmountVnd)}</td><td>{number(fee.amountVnd)}</td><td>{fee.status}<br />{fee.sourceIds.join(', ')}</td></tr>)}</tbody></table></div>
        {key === 'milp' && <p>Phí cố định tính một lần mỗi chuyến mở: {data.costDetails.fixedTrips.map((f) => `${f.trip_id}: ${number(f.cost_vnd)} VND`).join('; ') || 'Không mở chuyến'}. Không phân bổ tùy ý xuống từng lô.</p>}
      </details>)}
      <details><summary>Giả định, khoản thiếu và truy vết</summary>
        {data.metadata.assumptions.map((a) => <p key={a.id}>{a.id}: {String(a.value)} · {a.status} · {a.reason}</p>)}
        {data.metadata.sourceGaps.map((s, i) => <p key={i}>{s}</p>)}
        <p>{data.metadata.cohortLimit}</p><p style={{ overflowWrap: 'anywhere' }}>Dataset {data.metadata.datasetVersion}; model {data.metadata.modelId}; input {data.inputHash}; artifact {data.metadata.artifactSha256}; F4 profile {data.metadata.profileManifestSha256}</p>
      </details>
    </>}
  </SectionCard>
}
