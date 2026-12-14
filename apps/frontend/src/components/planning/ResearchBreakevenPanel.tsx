import { useEffect, useRef, useState, type FormEvent } from 'react'
import { checkResearchBreakeven, listBreakevenOptions, listImportedScenarios, type ImportedScenario, type ResearchBreakevenOptions, type ResearchBreakevenResponse } from '../../api/researchPlanning'
import { formatApiError, isAbortError } from '../../api/client'
import { formatDateTimeVn, formatVndString } from '../../utils/formatters'
import { SectionCard } from '../ui/SectionCard'

const money = (v: string | null) => v === null ? 'Chưa đủ dữ liệu' : `${v.startsWith('-') ? '−' : ''}${formatVndString(v.replace(/^-/, ''))}`
const componentNames: Record<string, string> = {
  TTL_LINEHAUL_REFERENCE: 'Cước xe tải tham chiếu', HICT_TRUCK_RECEIPT: 'Phí nhận xe tại HICT',
  HICT_YARD_TRUCK_FUEL: 'Phụ phí nhiên liệu tại HICT', FEEDER_DERIVED: 'Cước xe tải đến ICD (suy ra)',
  ICD_TRUCK_RECEIPT: 'Phí nhận xe tại ICD', MSC_BARGE_SLOT: 'Giá slot sà lan tham chiếu',
  ICD_BARGE_LIFT_QV: 'Phí nâng hạ sà lan tại ICD', HICT_BARGE_LIFT: 'Phí nâng hạ sà lan tại HICT',
}
function missingLabel(v: string): string {
  if (v.includes('R_TOLL')) return 'Phí cao tốc xe tải: chưa rõ tính riêng hay đã bao gồm.'
  if (v.includes('R_INFRA') || v.includes('M_INFRA')) return 'Phí hạ tầng cảng: chưa xác nhận giá trị/phạm vi áp dụng.'
  if (v.includes('M_LIFT')) return 'Phí nâng hạ ICD: chưa rõ tính riêng hay đã bao gồm.'
  if (v.includes('M_DISCHARGE')) return 'Phí dỡ tại cảng: chưa rõ tính riêng hay đã bao gồm.'
  if (v.includes('M_FREIGHT')) return 'Phí thuê chuyến chia cho lô: chưa có cơ sở phân bổ.'
  return v.replace(/^[A-Z_]+: /, '')
}

export function ResearchBreakevenResult({ reply }: { reply: ResearchBreakevenResponse }) {
  const a = reply.assessment
  const incomplete = a.status === 'INSUFFICIENT_DATA'
  const recommendation: Record<string, string> = { ROAD: 'Xe tải', MULTIMODAL: 'Đa phương thức', INDIFFERENT: 'Hai phương án bằng chi phí' }
  return <div className="page-stack">
    <SectionCard title="So sánh chi phí lô hàng và điểm hòa vốn" description="Kết quả từ Backend → lõi TV1 f4.1; không thay đổi phân bổ F5.">
      <p>{reply.scenarioId} · {reply.serviceType === 'FULL_CHARTER' ? 'Thuê nguyên chuyến' : 'Mua chỗ chuyến định kỳ'} · {reply.result.total_teu} TEU · synthetic · Chỉ nghiên cứu</p>
      {incomplete ? <div role="status"><strong>Chưa đủ dữ liệu để kết luận hoặc khuyến nghị.</strong>
        <p>Không coi khoản thiếu bằng 0. Bảng hệ số tham khảo phía dưới chưa phải tổng chi phí đủ phí.</p>
        <ul>{a.missingInputs.map((m) => <li key={m}>{missingLabel(m)}</li>)}</ul>
      </div> : <p role="status">Trạng thái: {a.status}. {a.recommendation && `Theo phạm vi mô hình: ${recommendation[a.recommendation] ?? a.recommendation}.`}</p>}
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Kết quả cho lô</th><th>Giá trị</th></tr></thead><tbody>
        <tr><td>Chi phí xe tải</td><td>{money(a.roadCostVnd)}</td></tr>
        <tr><td>Chi phí đa phương thức</td><td>{money(a.multimodalCostVnd)}</td></tr>
        <tr><td>Chênh lệch xe tải − đa phương thức</td><td>{money(a.deltaVnd)}{a.savingsPercent !== null && ` (${a.savingsPercent}%)`}</td></tr>
        <tr><td>Số container tối thiểu n_min</td><td>{a.breakevenMinContainers === null ? (incomplete ? 'Chưa đủ dữ liệu' : 'Không có ngưỡng đơn loại khả dụng') : `${a.breakevenMinContainers} container ${a.thresholdUnit === 'CONTAINER_40FT' ? '40ft' : '20ft'}`}</td></tr>
        <tr><td>Ngưỡng liên tục n* tham chiếu</td><td>{a.breakevenContinuous?.ratio ?? 'Chưa có ngưỡng khả dụng'}</td></tr>
      </tbody></table></div>
      {a.thresholdWithinSelectedTrip === false && <p role="alert">Ngưỡng vượt sức chứa chuyến đã chọn, không phải lượng có thể đặt trên chuyến này.</p>}
      <ul>{a.notes.map((note) => <li key={note}>{note}</li>)}</ul>
    </SectionCard>
    <SectionCard title="Các hệ số hiện có của đúng lô và chuyến" description="Phạm vi mô hình nghiên cứu, chưa xác nhận đủ phí cửa đến cửa. Không phải kết luận hòa vốn.">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Khoản tham khảo</th><th>Giá trị</th></tr></thead><tbody>
        <tr><td>Hệ số xe tải × số container</td><td>{money(reply.comparison.roadCostVnd)}</td></tr>
        <tr><td>Đa phương thức: biến phí của lô</td><td>{money(reply.comparison.multimodalVariableCostVnd)}</td></tr>
        <tr><td>Phí cố định toàn chuyến, chưa phải phần của lô</td><td>{money(reply.comparison.fixedTripCostVnd)}</td></tr>
        <tr><td>Phí cố định đã phân bổ cho lô</td><td>{reply.comparison.allocatedFixedCostVnd === null ? 'Chưa xác định cách chia phí' : money(reply.comparison.allocatedFixedCostVnd)}</td></tr>
        <tr><td>Chi phí rủi ro kỳ vọng theo giả định</td><td>{money(reply.comparison.riskCostVnd)}</td></tr>
        <tr><td>Tổng các hệ số đa phương thức đã xác định cho lô</td><td>{money(reply.comparison.multimodalCostVnd)}</td></tr>
      </tbody></table></div>
      <ul>{reply.limitations.map((note) => <li key={note}>{note}</li>)}</ul>
      <details><summary>Nguồn, giả định và điều kiện áp dụng</summary>
        <p>{reply.provenance.packageId} · {reply.provenance.datasetVersion} · logistics_ready=false</p>
        <p style={{ overflowWrap: 'anywhere' }}>Manifest SHA-256: {reply.provenance.manifestSha256}<br />Input F4 SHA-256: {reply.provenance.inputHash}<br />Input nguồn SHA-256: {reply.provenance.sourceInputHash}</p>
        <ul>{reply.provenance.sourceFiles.map((f) => <li key={f} style={{ overflowWrap: 'anywhere' }}>{f}</li>)}</ul>
        <ul>{reply.eligibility.unverifiedConditions.map((v) => <li key={v}>{v}</li>)}</ul>
        {(['road', 'multimodal'] as const).map((scope) => <div key={scope}><strong>{scope === 'road' ? 'Đường bộ' : 'Đa phương thức'} · VND/container</strong>
          <ul>{reply.components[scope].map((c) => <li key={c.code}>{componentNames[c.code] ?? c.code}: {money(String(c.amount_vnd))}</li>)}</ul>
        </div>)}
      </details>
    </SectionCard>
  </div>
}

export function ResearchBreakevenPanel() {
  const [scenarios, setScenarios] = useState<ImportedScenario[]>([])
  const [scenarioId, setScenarioId] = useState('')
  const [shipmentId, setShipmentId] = useState('')
  const [tripId, setTripId] = useState('')
  const [beta, setBeta] = useState('1000')
  const [options, setOptions] = useState<ResearchBreakevenOptions | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [reply, setReply] = useState<ResearchBreakevenResponse | null>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const scenario = scenarios.find((s) => s.id === scenarioId)
  const shipment = scenario?.shipments.find((s) => s.id === shipmentId)
  const validBeta = beta.trim() !== '' && Number.isInteger(Number(beta)) && Number(beta) >= 0 && Number(beta) <= 10000
  const optionsReady = options?.scenarioId === scenarioId && options?.shipmentId === shipmentId && options?.betaBps === Number(beta) && validBeta
  const trip = optionsReady ? options.trips.find((t) => t.id === tripId) : undefined

  useEffect(() => {
    const controller = new AbortController()
    listImportedScenarios(controller.signal).then((rows) => {
      if (controller.signal.aborted) return
      setScenarios(rows)
      const initial = rows.find((s) => s.id === 'HYB_MEDIUM_WET_R3') ?? rows[0]
      if (initial) { setScenarioId(initial.id); setShipmentId(initial.shipments[0]?.id ?? '') }
    }).catch((e: unknown) => { if (!isAbortError(e)) setError(formatApiError(e).message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => { controller.abort(); activeRequest.current?.abort() }
  }, [])

  useEffect(() => {
    if (!scenarioId || !shipmentId || !validBeta) return
    const controller = new AbortController()
    listBreakevenOptions({ scenarioId, shipmentId, betaBps: Number(beta) }, controller.signal).then((rows) => {
      if (controller.signal.aborted) return
      setOptions(rows); setTripId(rows.trips.find((t) => t.selectable)?.id ?? '')
    }).catch((e: unknown) => { if (!isAbortError(e)) setError(formatApiError(e).message) })
    return () => controller.abort()
  }, [scenarioId, shipmentId, beta, validBeta])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!optionsReady || !trip?.selectable || !validBeta) { setError('Chọn chuyến đáp ứng điều kiện Backend và β hợp lệ.'); return }
    const controller = new AbortController(); activeRequest.current = controller
    setPending(true); setReply(null); setError('')
    try { setReply(await checkResearchBreakeven({ scenarioId, shipmentId, tripId, betaBps: Number(beta) }, controller.signal)) }
    catch (e: unknown) { if (!isAbortError(e)) setError(formatApiError(e).message) }
    finally { if (!controller.signal.aborted) setPending(false) }
  }

  function clearResult() { setReply(null); setError('') }
  return <div className="page-stack">
    <SectionCard title="Hòa vốn theo lô và chuyến nghiên cứu" description="So sánh chi phí một lô và tính số container tối thiểu theo lõi F4 khi đủ dữ liệu. Không thay thế tối ưu tuần F5.">
      {loading && <p role="status">Đang tải dữ liệu từ Backend…</p>}
      {error && <p role="alert" className="form-error-banner">{error}</p>}
      {!loading && !scenario && <p>Chưa có dữ liệu nghiên cứu đã nhập hoặc chức năng đang tắt.</p>}
      {scenario && <form onSubmit={(e) => { void submit(e) }}><fieldset disabled={pending} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <div className="form-grid-2">
          <label className="form-field">Kịch bản<select className="field-select" value={scenarioId} onChange={(e) => {
            const next = scenarios.find((s) => s.id === e.target.value)
            setScenarioId(e.target.value); setShipmentId(next?.shipments[0]?.id ?? ''); setTripId(''); clearResult()
          }}>{scenarios.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}</select></label>
          <label className="form-field">Lô hàng<select className="field-select" value={shipmentId} onChange={(e) => { setShipmentId(e.target.value); setTripId(''); clearResult() }}>
            {scenario.shipments.map((s) => <option key={s.id} value={s.id}>{s.referenceCode} · {s.containers20ft}×20ft + {s.containers40ft}×40ft</option>)}
          </select></label>
          <label className="form-field">Chuyến sà lan<select className="field-select" disabled={!optionsReady} value={tripId} onChange={(e) => { setTripId(e.target.value); clearResult() }}>
            <option value="">{optionsReady ? 'Chọn chuyến phù hợp' : 'Đang kiểm tra điều kiện chuyến…'}</option>
            {optionsReady && options.trips.map((t) => <option key={t.id} value={t.id} disabled={!t.selectable}>{t.code} · {t.fullCharter ? 'Thuê nguyên chuyến' : 'Định kỳ, mua chỗ'} · {t.capacityTeu} TEU{!t.selectable ? ' · Không phù hợp' : ''}</option>)}
          </select></label>
          <label className="form-field">β (bps; 1000 = 10%)<input className="field-input" type="number" min="0" max="10000" value={beta} onChange={(e) => { setBeta(e.target.value); setTripId(''); clearResult() }} /></label>
        </div>
        {shipment && <p>{shipment.containers20ft + shipment.containers40ft} container · {shipment.containers20ft + 2 * shipment.containers40ft} TEU · synthetic · Chỉ nghiên cứu</p>}
        {trip && <p>{trip.fullCharter ? 'Thuê nguyên chuyến — chưa xác định cách chia phí giữa các lô' : 'Mua chỗ chuyến định kỳ — không thu phí thuê nguyên chuyến'} · {formatDateTimeVn(trip.departureAt)} · {trip.capacityTeu} TEU</p>}
        {optionsReady && <ul>{options.trips.filter((t) => !t.selectable).map((t) => <li key={t.id}>{t.code}: {t.reasons.join(' ')}</li>)}</ul>}
        {trip && <ul>{trip.unverifiedConditions.map((v) => <li key={v}>{v}</li>)}</ul>}
        <button className="btn btn--primary" type="submit" disabled={pending || !trip?.selectable || !optionsReady}>{pending ? 'Đang tính F4…' : 'So sánh chi phí và tính hòa vốn'}</button>
      </fieldset></form>}
    </SectionCard>
    {reply && <ResearchBreakevenResult reply={reply} />}
  </div>
}
