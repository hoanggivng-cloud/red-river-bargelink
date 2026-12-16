import { useState } from 'react'
import type { PlanDetailRecord } from '../../types/planning'
import { PLAN_LIFECYCLE_META } from '../../types/planning'
import { formatDateTimeVn } from '../../utils/formatters'
import { allocationTotals, displayNumber, probabilityLabel, transportPlanView, type PlanningRow } from './f5PlanPresentation'

function TransportIcon({ barge = false }: { barge?: boolean }) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">{barge ? <><path d="M3 14h18l-3 6H6zM6 14V6h12v8M10 6V3h4v3M3 22l3-1 3 1 3-1 3 1 3-1 3 1" /></> : <><path d="M2 5h13v12H2zM15 10h4l3 4v3h-7" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="18" r="2" /></>}</svg>
}
function Totals({ rows }: { rows: PlanningRow[] }) {
  const n = allocationTotals(rows)
  return <span>{n.lots} lô · {n.containers} container · {n.teu} TEU</span>
}
function CostChart({ road, milp }: { road: string; milp: string }) {
  const value = (v: string) => { const [n, d = '1'] = v.split('/'); return Number(n) / Number(d) }
  const a = value(road), b = value(milp), max = Math.max(a, b)
  if (![a, b].every(n => Number.isFinite(n) && n >= 0)) return <p>Chưa đủ dữ liệu để vẽ biểu đồ chi phí.</p>
  return <figure className="f5-cost-chart" aria-label="Biểu đồ cột dọc so sánh tổng chi phí"><figcaption>So sánh tổng chi phí cùng phạm vi</figcaption><div className="f5-cost-columns">{[{ label: 'Toàn bộ xe tải', n: a, raw: road }, { label: 'Phương án tối ưu', n: b, raw: milp }].map((c, i) => <div className="f5-cost-column" key={c.label}><strong>{displayNumber(c.raw)} đ</strong><div className="f5-cost-plot"><div className={`f5-cost-bar ${i ? 'f5-cost-bar--milp' : ''}`} style={{ height: `${max ? c.n / max * 100 : 0}%` }} /></div><span>{c.label}</span></div>)}</div></figure>
}

export function F5TransportResults({ plan }: { plan: PlanDetailRecord }) {
  const [method, setMethod] = useState('ALL')
  const [tripId, setTripId] = useState('ALL')
  let view: ReturnType<typeof transportPlanView>
  try { view = transportPlanView(plan) } catch (error) { return <p role="alert" className="form-error-banner">{(error as Error).message}</p> }
  const validation = view.validation === true ? 'Đạt kiểm tra' : view.validation === false ? 'Có vi phạm' : 'Chưa có kết quả kiểm tra'
  const baselineInvalid = (view.baseline?.verification?.violations?.length ?? 0) > 0
  const visible = view.rows.filter(r => (method === 'ALL' || r.method === method) && (tripId === 'ALL' || r.trip?.id === tripId))
  const roadRows = view.rows.filter(r => r.method === 'ROAD'), bargeRows = view.rows.filter(r => r.method === 'MULTIMODAL')
  return <section className="f5-results f5-results-reveal" id="f5-transport-results" aria-label="Kết quả kế hoạch vận tải" tabIndex={-1}>
    <header className="f5-section-heading"><div><p className="f5-eyebrow">Kế hoạch đã lưu trên máy chủ</p><h2>Kế hoạch vận tải tối ưu</h2><p>{view.scenarioId} · {PLAN_LIFECYCLE_META[plan.status].label}</p></div><span className={`f5-status ${view.validation === true ? 'f5-status--ok' : ''}`}>{validation}</span></header>
    {!view.totals ? <p role="status">{PLAN_LIFECYCLE_META[plan.status].description} Chưa có phân bổ khả thi để hiển thị.</p> : <>
      <div className="f5-kpis">
        <div className="f5-kpi f5-kpi--primary"><span>Tổng chi phí tối ưu</span><strong>{displayNumber(view.cost)} <small>đ</small></strong><small>Theo phạm vi chi phí đã lưu</small></div>
        <div className="f5-kpi"><span>Toàn bộ xe tải</span><strong>{displayNumber(view.baseline?.metrics.total_cost_vnd)}{view.baseline && <small> đ</small>}</strong><small>{baselineInvalid ? 'Tham chiếu không khả thi' : view.baseline ? 'Đối chứng từ cùng đầu vào' : 'Kế hoạch này chưa có đối chứng'}</small></div>
        <div className="f5-kpi"><span>Chênh lệch so với toàn bộ xe tải</span><strong>{displayNumber(view.delta?.vnd)}{view.delta && <small> đ</small>}</strong><small>{view.delta ? `${displayNumber(view.delta.percent, 2)}% · Số dương là giảm chi phí` : 'Không tự suy ra mức tiết kiệm'}</small></div>
        <div className="f5-kpi"><span>Số lô đi xe tải</span><strong>{view.road!.lots} <small>lô</small></strong><small>{view.road!.containers} container · {view.road!.teu} TEU</small></div>
        <div className="f5-kpi"><span>Số lô kết hợp sà lan</span><strong>{view.multimodal!.lots} <small>lô</small></strong><small>{view.multimodal!.containers} container · {view.multimodal!.teu} TEU</small></div>
        <div className="f5-kpi"><span>Phát thải vận chuyển</span><strong>{displayNumber(view.co2, 2)} <small>kg CO₂e</small></strong><small>Chưa bao gồm phát thải nâng hạ, lưu bãi</small></div>
      </div>
      <div className="f5-validation-summary"><strong>{view.totals.lots} lô · {view.totals.containers} container · {view.totals.teu} TEU</strong><span>Xe tải: {view.road!.lots} lô · Sà lan: {view.multimodal!.lots} lô</span><p>{view.validation === true ? 'Theo validator của máy chủ: kế hoạch đáp ứng các ràng buộc đã cấu hình, gồm thời gian, sức chứa và rủi ro. Đây là kiểm chứng mô hình nghiên cứu.' : 'Chưa xác nhận kế hoạch đáp ứng đầy đủ ràng buộc. Xem kết quả kiểm tra gốc bên dưới.'}</p></div>
      {baselineInvalid && <p className="f5-reference-warning" role="note">Toàn bộ xe tải là phương án tham chiếu không khả thi trong các ràng buộc đã cấu hình. Chênh lệch chi phí không phải mức tiết kiệm so với một phương án khả thi.</p>}
      {view.baseline && view.cost && <CostChart road={view.baseline.metrics.total_cost_vnd} milp={view.cost} />}
      <div className="f5-transport-grid">
        <section className={`f5-transport f5-transport--road${method === 'ROAD' ? ' f5-transport--active' : method === 'MULTIMODAL' ? ' f5-transport--dimmed' : ''}`}><header><TransportIcon /><div><h3>Vận chuyển trực tiếp bằng xe tải</h3><Totals rows={roadRows} /></div></header><p>KCN xuất phát → cảng của từng lô</p><p className="f5-muted">Số lô phân bổ, không phải số xe.</p>{roadRows.length ? <ul className="f5-lot-list">{roadRows.map(r => <li key={r.uuid}><strong>{r.id}</strong><span>{r.park} → {r.terminal}</span><span>{r.n20 + r.n40} container · {r.n20 + 2 * r.n40} TEU</span></li>)}</ul> : <p>Không có lô đi xe tải trực tiếp.</p>}</section>
        <section className={`f5-transport f5-transport--barge${method === 'MULTIMODAL' ? ' f5-transport--active' : method === 'ROAD' ? ' f5-transport--dimmed' : ''}`}><header><TransportIcon barge /><div><h3>Vận chuyển kết hợp sà lan</h3><Totals rows={bargeRows} /></div></header><p>Xe tải từ KCN → ICD → sà lan đến cảng</p><p className="f5-muted">{view.trips.length} chuyến được sử dụng · Giữ nguyên lô của bộ giải.</p>{view.trips.map(t => { const rows = bargeRows.filter(r => r.trip?.id === t.id), totals = allocationTotals(rows); return <details className="f5-trip-group" key={t.id}><summary><strong>{t.id}</strong><span>{t.chartered ? 'Thuê nguyên chuyến' : 'Mua chỗ chuyến định kỳ'} · {totals.lots} lô</span><span>{totals.teu}/{t.capacity_teu} TEU{t.capacity_teu > 0 ? ` (${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(totals.teu / t.capacity_teu * 100)}%)` : ''}</span></summary><p>{t.icd} → {t.terminal} · Khởi hành {formatDateTimeVn(t.departure_at)}</p><p>Đến cảng theo lịch: {formatDateTimeVn(t.arrival_at)}</p><ul className="f5-lot-list">{rows.map(r => <li key={r.uuid}><strong>{r.id}</strong><span>{r.park} → {t.icd} → {r.terminal}</span><span>{r.n20} × 20ft · {r.n40} × 40ft</span></li>)}</ul></details> })}{!bargeRows.length && <p>Không có lô đi sà lan.</p>}</section>
      </div>
      <section className="f5-detail-plan"><h3>Bảng kế hoạch chi tiết</h3><div className="f5-filters"><label>Phương thức<select className="field-select" value={method} onChange={e => { setMethod(e.target.value); setTripId('ALL') }}><option value="ALL">Tất cả</option><option value="ROAD">Xe tải trực tiếp</option><option value="MULTIMODAL">Kết hợp sà lan</option></select></label><label>Chuyến sà lan<select className="field-select" value={tripId} onChange={e => { setTripId(e.target.value); if (e.target.value !== 'ALL') setMethod('MULTIMODAL') }}><option value="ALL">Tất cả chuyến</option>{view.trips.map(t => <option key={t.id} value={t.id}>{t.id}</option>)}</select></label><span>{visible.length}/{view.rows.length} lô</span></div>
        <p className="f5-muted">Kéo bảng sang ngang để xem đầy đủ chuyến, lịch đến và kết quả kiểm tra.</p>
        <div className="f5-table-scroll" tabIndex={0} role="region" aria-label="Bảng phân bổ có thể cuộn ngang"><table className="data-table"><thead><tr><th>Mã lô</th><th>KCN xuất phát</th><th>20ft / 40ft</th><th>Phương thức</th><th>Chuyến sà lan</th><th>Đến cảng theo lịch</th><th>Ràng buộc</th></tr></thead><tbody>{visible.map(r => <tr key={r.uuid}><td>{r.id}</td><td>{r.park}</td><td>{r.n20} / {r.n40}</td><td><span className={`f5-method f5-method--${r.method === 'ROAD' ? 'road' : 'barge'}`}><TransportIcon barge={r.method === 'MULTIMODAL'} />{r.method === 'ROAD' ? 'Xe tải' : 'Kết hợp sà lan'}</span></td><td>{r.trip?.id ?? 'Không áp dụng'}</td><td>{r.trip ? formatDateTimeVn(r.trip.arrival_at) : 'Máy chủ chưa cung cấp'}</td><td>{validation}<small className="f5-muted">Theo kiểm tra toàn kế hoạch{r.method === 'MULTIMODAL' ? ` · Rủi ro: ${probabilityLabel(r.probability)}` : ''}</small></td></tr>)}</tbody></table>{!visible.length && <p>Không có lô phù hợp bộ lọc.</p>}</div>
      </section>
    </>}
    <details className="f5-technical"><summary>Nguồn dữ liệu, giả định và kiểm tra kỹ thuật</summary><p>Dữ liệu nghiên cứu bán giả lập; chưa xác minh hiệu quả vận hành. Thời gian hiển thị theo múi giờ Việt Nam. Không bổ sung thời gian, giá từng lô hoặc lý do phân bổ khi máy chủ chưa cung cấp.</p><p>Mã kế hoạch: {plan.id}</p><p>Phiên bản đầu vào: {String(plan.inputSnapshot.snapshotVersion ?? 'Chưa có')}</p><pre>{JSON.stringify({ inputHash: plan.inputSnapshot.inputHash, provenance: plan.inputSnapshot.costAlignment, assumptions: plan.inputSnapshot.assumptions, validator: (plan.outputSnapshot?.result as { plan?: { verification?: unknown } } | undefined)?.plan?.verification, costLedger: plan.outputSnapshot?.cost_comparison }, null, 2)}</pre></details>
    <div className="f5-actions"><a className="btn btn--secondary" href={`#/results?source=api&planId=${encodeURIComponent(plan.id)}`}>Mở chi tiết kết quả đã lưu</a>{plan.inputSnapshot.costAlignment != null && <a className="btn btn--secondary" href={`#/comparison?view=tlc&source=api&planId=${encodeURIComponent(plan.id)}`}>So sánh phương án</a>}</div>
  </section>
}
