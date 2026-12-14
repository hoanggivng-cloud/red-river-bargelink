import { useEffect, useRef, useState, type FormEvent } from 'react'
import { listImportedScenarios, type ImportedScenario } from '../../api/researchPlanning'
import { calculateTlc, getTlcOptions, type TlcOptions, type TlcReply } from '../../api/researchTotalCost'
import { formatApiError, isAbortError } from '../../api/client'
import { formatDateTimeVn, formatVndString } from '../../utils/formatters'
import { SectionCard } from '../ui/SectionCard'
import { ResearchBreakevenPanel } from './ResearchBreakevenPanel'

const money = (v: string | number | null) => v === null ? 'Chưa xác định' : `${String(v).startsWith('-') ? '−' : ''}${formatVndString(String(v).replace(/^-/, ''))}`
const modeNames: Record<string, string> = { ROAD: 'Xe tải', MULTIMODAL: 'Xe tải + sà lan', COMMON: 'Chung: cộng một lần vào mỗi phương án' }
const sensitivityNames: Record<string, string> = {
  FX_LOW: 'FX giả định 24.000 VND/USD', FX_HIGH: 'FX giả định 28.000 VND/USD',
  BUNDLED_LIFTS: 'Giả thuyết slot đã gồm xếp ICD/dỡ HICT', TOLLS_SEPARATE: 'Cầu đường tính riêng: stress +500.000 VND/container',
  ROAD_TERMINAL_BUNDLED: 'Giả thuyết TTL đã gồm nhận xe HICT + phụ phí nhiên liệu',
  STORAGE_DOUBLE: 'Hai đơn vị lưu ICD + hai ngày tính phí HICT',
  CHARTER_LOW: 'Charter: proxy 48 slot 20ft', CHARTER_HIGH: 'Charter: proxy 72 slot 20ft',
  CAPACITY_STEP: 'Nhu cầu giả định vượt một chuyến: kiểm tra bậc phí; chưa có lịch đặt thêm',
}
function threshold(a: TlcReply['assessment'], teu?: number | null) {
  if (a.thresholdUnit === 'HETEROGENEOUS_RISK_NO_SCALAR') return 'Risk khác nhau: tổng phí tính đúng từng lô; chưa công bố ngưỡng scalar cho thay đổi cơ cấu lô'
  if (a.status === 'INSUFFICIENT_DATA') return 'Chưa đủ dữ liệu'
  if (a.thresholdUnit === 'MIXED_NO_SCALAR') return 'Tập lô trộn 20/40ft: không có một ngưỡng scalar'
  if (a.breakevenMinContainers === null) return 'Không có ngưỡng có lợi trong mô hình này'
  return `${a.breakevenMinContainers} container ${a.thresholdUnit === 'CONTAINER_40FT' ? '40ft' : '20ft'}${teu === null || teu === undefined ? '' : ` / ${teu} TEU`}`
}
export function TotalCostResult({ reply }: { reply: TlcReply }) {
  const a = reply.assessment
  return <div className="page-stack">
    <SectionCard title="Tổng chi phí logistics KCN → TC-HICT" description="Kết quả mô phỏng có giả định, chưa được xác minh. Không phải báo giá hay phân bổ F5.">
      <p>{reply.scenarioId} · {reply.cohort.origin} · {reply.cohort.lotCount} lô · {reply.cohort.containers20ft}×20ft + {reply.cohort.containers40ft}×40ft · {reply.cohort.totalTeu} TEU</p>
      <p>{reply.serviceType === 'FULL_CHARTER_COHORT' ? 'Thuê chuyến ở cấp toàn tập lô; không phân bổ xuống từng lô, không cộng giá slot.' : 'Mua chỗ định kỳ; không cộng phí thuê nguyên chuyến.'}</p>
      <p><strong>Phạm vi:</strong> container khô đã đóng tại cổng KCN → nhận bãi TC-HICT và lưu bãi theo giả định; chưa gồm dịch vụ sau điểm này.</p>
      {a.status === 'INSUFFICIENT_DATA' ? <p role="alert">Thiếu dữ liệu bắt buộc: {a.missingInputs.join(', ')}. Không có kết luận.</p> : <p role="status"><strong>Theo mô phỏng này: </strong>{a.recommendation === 'MULTIMODAL' ? 'Đa phương thức có chi phí thấp hơn.' : a.recommendation === 'INDIFFERENT' ? 'Hai phương án bằng chi phí.' : 'Xe tải có chi phí thấp hơn.'} Kết luận phụ thuộc các giả định phía dưới.</p>}
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Chỉ tiêu</th><th>Kết quả cho toàn tập lô</th></tr></thead><tbody>
        <tr><td>Tổng 100% xe tải</td><td>{money(a.roadCostVnd)}</td></tr>
        <tr><td>Tổng xe tải + sà lan</td><td>{money(a.multimodalCostVnd)}</td></tr>
        <tr><td>Xe tải − đa phương thức</td><td>{money(a.deltaVnd)}{a.savingsPercent !== null && ` (${a.savingsPercent}%)`}</td></tr>
        <tr><td>Phí cố định một chuyến</td><td>{money(reply.fixedTripCostVnd)}</td></tr>
        <tr><td>Số chuyến theo lõi F4</td><td>{reply.result.barge_trips ?? 'Chưa xác định'}</td></tr>
        <tr><td>Chi phí rủi ro kỳ vọng đa phương thức</td><td>{money(reply.risk.costVnd)}</td></tr>
        <tr><td>Hòa vốn n_min</td><td>{threshold(a, reply.breakevenMinTeu)}</td></tr>
        <tr><td>Ngưỡng liên tục một chuyến n* tham chiếu</td><td>{a.breakevenContinuous?.ratio ?? 'Không khả dụng'}</td></tr>
      </tbody></table></div>
      {a.thresholdWithinSelectedTrip === false && <p role="alert">Ngưỡng vượt sức chứa chuyến đã chọn. Không coi đây là lượng đặt được trên chuyến này.</p>}
      <ul>{a.notes.map((v) => <li key={v}>{v}</li>)}</ul>
    </SectionCard>
    <SectionCard title="Chi tiết từng khoản phí" description="SOURCE_BASED là giá tham chiếu có nguồn, không đồng nghĩa đã xác nhận áp dụng cho lô. Các khoản bao gồm/không phát sinh đều là giả định công khai.">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Phương án / khoản phí</th><th>Đơn giá và đơn vị</th><th>Số lượng</th><th>Thành tiền</th><th>Trạng thái / phạm vi bao gồm / nguồn</th></tr></thead><tbody>
        {reply.ledger.map((line) => <tr key={line.id}>
          <td>{modeNames[line.mode]}<br /><strong>{line.name}</strong>{line.containerFt && ` · ${line.containerFt}ft`}</td>
          <td>{money(line.unitAmountVnd)}<br />{line.unit}</td><td>{line.quantity ?? 'Chưa xác định'}</td>
          <td>{line.contributionVnd === null ? (line.includedIn ? 'Nằm trong khoản khác theo giả định' : line.inclusion === 'NOT_APPLICABLE_ASSUMPTION' ? 'Không phát sinh theo giả định; không coi giá thiếu là 0' : 'Thiếu giá trị áp dụng, chưa tính được') : money(line.contributionVnd)}</td>
          <td>{line.status}<br />{line.includedIn && `Giả định nằm trong ${line.includedIn}`}<br />{line.conditions}
            <details><summary>Nguồn và giả định của khoản này</summary>
              {[...line.sourceIds, ...line.assumptionIds].map((id) => {
                const source = reply.sources[id]
                return <p key={id} style={{ overflowWrap: 'anywhere' }}><strong>{id}</strong><br />{source?.quote ?? 'Thiếu nguồn'}<br />
                  {source?.source_url?.startsWith('https://') ? <a href={source.source_url} target="_blank" rel="noreferrer">Nguồn công bố</a> : source?.source_url}<br />{source?.effective_at && `Ngày tham chiếu: ${source.effective_at}`}<br />{source?.evidence_file}</p>
              })}
            </details>
          </td>
        </tr>)}
      </tbody></table></div>
    </SectionCard>
    <SectionCard title="Độ nhạy của các khoản chưa chắc chắn" description="Các phép tính mới từ lõi F4 với từng giả thuyết thay đổi; không phải biên giá thị trường hoặc khoảng tin cậy thống kê.">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Giả thuyết</th><th>TEU / số chuyến</th><th>Xe tải</th><th>Đa phương thức</th><th>Chênh lệch</th><th>Hòa vốn</th></tr></thead><tbody>
        {reply.sensitivity.map((s) => <tr key={s.variant}><td>{sensitivityNames[s.variant] ?? s.variant}</td><td>{s.result.total_teu} TEU / {s.result.barge_trips ?? '—'} chuyến</td><td>{money(s.assessment.roadCostVnd)}</td><td>{money(s.assessment.multimodalCostVnd)}</td><td>{money(s.assessment.deltaVnd)}</td><td>{threshold(s.assessment)}</td></tr>)}
      </tbody></table></div>
    </SectionCard>
    <SectionCard title="Giả định, khoản còn thiếu và giới hạn">
      {reply.riskPolicyOverride && <p><strong>F4–F5–F7 thử nghiệm:</strong> {reply.riskPolicyOverride}</p>}
      <p>Giả định chính: cước TTL bao gồm cầu đường; các sự kiện nâng hạ nhận hàng được tính riêng; giá lịch sử giữ cho năm mô phỏng; một đơn vị lưu ICD và một ngày lưu HICT tính phí. Không khẳng định đây là điều kiện thanh toán thực tế.</p>
      <ul>{reply.limitations.map((v) => <li key={v}>{v}</li>)}</ul>
      <details><summary>Danh sách giả định và dữ liệu nguồn còn thiếu</summary>
        <ul>{reply.assumptions.map((v) => <li key={v.id}><strong>{v.id} — {v.status}:</strong> {String(v.value)}. {v.reason}</li>)}</ul>
        <ul>{reply.sourceGaps.map((v) => <li key={v}>{v}</li>)}</ul>
      </details>
      <details><summary>Phiên bản và dấu vết tính toán</summary>
        <p style={{ overflowWrap: 'anywhere' }}>{reply.provenance.packageId} / {reply.provenance.datasetVersion}<br />Overlay: {reply.provenance.overlayPackageId}<br />Input SHA-256: {reply.provenance.inputHash}<br />Overlay manifest: {reply.provenance.overlayManifestSha256}</p>
      </details>
    </SectionCard>
  </div>
}

export function ResearchTotalCostPanel() {
  const [aligned, setAligned] = useState(false)
  const [sourceOnly, setSourceOnly] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [scenarios, setScenarios] = useState<ImportedScenario[]>([])
  const [scenarioId, setScenarioId] = useState(''), [anchorId, setAnchorId] = useState(''), [extraIds, setExtraIds] = useState<string[]>([])
  const [beta, setBeta] = useState('1000'), [tripId, setTripId] = useState('')
  const [options, setOptions] = useState<{ key: string; data: TlcOptions } | null>(null)
  const [reply, setReply] = useState<TlcReply | null>(null), [error, setError] = useState(''), [pending, setPending] = useState(false)
  const active = useRef<AbortController | null>(null)
  const scenario = scenarios.find((s) => s.id === scenarioId), anchor = scenario?.shipments.find((s) => s.id === anchorId)
  const ids = anchorId ? [anchorId, ...extraIds].sort() : []
  const idsKey = ids.join(',')
  const validBeta = beta.trim() !== '' && Number.isInteger(Number(beta)) && Number(beta) >= 0 && Number(beta) <= 10000
  const key = `${scenarioId}|${idsKey}|${beta}`
  const ready = validBeta && options?.key === key
  const trip = ready ? options.data.trips.find((t) => t.id === tripId) : undefined
  useEffect(() => {
    const controller = new AbortController()
    listImportedScenarios(controller.signal).then((rows) => {
      if (controller.signal.aborted) return
      setScenarios(rows)
      const first = rows.find((s) => s.id === 'HYB_MEDIUM_WET_R3') ?? rows[0]
      if (first) { setScenarioId(first.id); setAnchorId(first.shipments[0]?.id ?? '') }
    }).catch((e: unknown) => { if (!isAbortError(e)) setError(formatApiError(e).message) })
      .finally(() => { if (!controller.signal.aborted) setLoaded(true) })
    return () => { controller.abort(); active.current?.abort() }
  }, [])
  useEffect(() => {
    if (!scenarioId || !idsKey || !validBeta || sourceOnly) return
    const controller = new AbortController()
    getTlcOptions({ scenarioId, shipmentIds: idsKey.split(','), betaBps: Number(beta) }, controller.signal).then((data) => {
      if (controller.signal.aborted) return
      setOptions({ key, data }); setTripId(data.trips.find((t) => t.selectable)?.id ?? '')
    }).catch((e: unknown) => { if (!isAbortError(e)) setError(formatApiError(e).message) })
    return () => controller.abort()
  }, [scenarioId, idsKey, beta, key, validBeta, sourceOnly])
  function reset() { setReply(null); setError(''); setTripId('') }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready || !trip?.selectable) return
    const controller = new AbortController(); active.current = controller
    setPending(true); setError(''); setReply(null)
    try { setReply(await calculateTlc({ scenarioId, shipmentIds: ids, tripId, betaBps: Number(beta), profileId: 'TLC_RESEARCH_SEPARATE_V1', ...(aligned && scenario?.tlc?.available ? { costModelId: 'tlc-alignment-experimental-v1-2026-12-14' } : {}) }, controller.signal)) }
    catch (e: unknown) { if (!isAbortError(e)) setError(formatApiError(e).message) }
    finally { if (!controller.signal.aborted) setPending(false) }
  }
  return <div className="page-stack">
    <SectionCard title="F4 — Tổng chi phí logistics và hòa vốn" description="Chọn Scenario → Lô/tập lô cùng KCN → Chuyến. Lõi TV1 f4.1 tính lại chi phí và ngưỡng; không gọi MILP F5.">
      <div className="segmented"><button type="button" className="btn" disabled={pending} onClick={() => setSourceOnly(false)}>Mô phỏng TLC có giả định</button><button type="button" className="btn" disabled={pending} onClick={() => setSourceOnly(true)}>Chỉ dữ liệu nguồn, không bổ sung giả định</button></div>
      {!sourceOnly && <p><strong>Nghiên cứu — chưa xác minh:</strong> mô hình tính cả các khoản tham chiếu bổ sung, dùng giả định bao gồm/phát sinh được công bố và phân tích độ nhạy. Không dùng làm báo giá vận hành.</p>}
      {error && !sourceOnly && <p role="alert" className="form-error-banner">{error}</p>}
      {!scenario && !error && !sourceOnly && <p role="status">{loaded ? 'Chưa có kịch bản Hybrid đã nhập.' : 'Đang tải kịch bản từ Backend…'}</p>}
      {!sourceOnly && scenario && <form onSubmit={(e) => { void submit(e) }}><fieldset disabled={pending} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <div className="form-grid-2">
          {scenario.tlc?.available && <label className="form-field">Mô hình nghiên cứu<select className="field-select" value={aligned ? 'ALIGNED' : 'ORIGINAL'} onChange={(e) => { setAligned(e.target.value === 'ALIGNED'); setReply(null) }}><option value="ORIGINAL">F4 TLC gốc · cohort max-p</option><option value="ALIGNED">F4–F5–F7 thử nghiệm · kỳ vọng theo từng lô</option></select></label>}
          <label className="form-field">Kịch bản<select className="field-select" value={scenarioId} onChange={(e) => { const next = scenarios.find((s) => s.id === e.target.value); setScenarioId(e.target.value); setAnchorId(next?.shipments[0]?.id ?? ''); setExtraIds([]); reset() }}>{scenarios.map((s) => <option key={s.id} value={s.id}>{s.id}</option>)}</select></label>
          <label className="form-field">Lô hàng gốc<select className="field-select" value={anchorId} onChange={(e) => { setAnchorId(e.target.value); setExtraIds([]); reset() }}>{scenario.shipments.map((s) => <option key={s.id} value={s.id}>{s.referenceCode} · {s.origin} · {s.containers20ft}×20 + {s.containers40ft}×40</option>)}</select></label>
          <label className="form-field">Gộp thêm lô cùng KCN (tùy chọn, chọn nhiều)<select multiple size={4} style={{ height: 'auto' }} className="field-select" value={extraIds} onChange={(e) => { setExtraIds([...e.target.selectedOptions].map((o) => o.value)); reset() }}>{scenario.shipments.filter((s) => s.origin === anchor?.origin && s.id !== anchorId).map((s) => <option key={s.id} value={s.id}>{s.referenceCode} · {s.containers20ft}×20 + {s.containers40ft}×40</option>)}</select><small>Trên máy tính giữ Ctrl để chọn nhiều. Không chia phí charter xuống từng lô.</small></label>
          <label className="form-field">Chuyến sà lan<select className="field-select" disabled={!ready} value={tripId} onChange={(e) => { setTripId(e.target.value); setReply(null); setError('') }}><option value="">{ready ? 'Chọn chuyến phù hợp' : 'Đang kiểm tra tập lô…'}</option>{ready && options.data.trips.map((t) => <option key={t.id} value={t.id} disabled={!t.selectable}>{t.code} · {t.fullCharter ? 'Thuê nguyên chuyến' : 'Định kỳ, mua chỗ'} · {t.capacityTeu} TEU{t.selectable ? '' : ' · Không phù hợp'}</option>)}</select></label>
          <label className="form-field">β (bps; 1000 = 10%)<input className="field-input" type="number" min="0" max="10000" value={beta} onChange={(e) => { setBeta(e.target.value); reset() }} /></label>
        </div>
        {trip && <p>{trip.fullCharter ? 'Thuê nguyên chuyến cho tập lô' : 'Mua chỗ theo container'} · {formatDateTimeVn(trip.departureAt)} · {trip.totalTeu}/{trip.capacityTeu} TEU</p>}
        {ready && options.data.trips.filter((t) => !t.selectable).map((t) => <p key={t.id}>{t.code}: {t.reasons.join(' ')}</p>)}
        <button type="submit" className="btn btn--primary" disabled={pending || !trip?.selectable}>{pending ? 'Đang tính tổng chi phí và độ nhạy…' : 'Tính tổng chi phí và hòa vốn'}</button>
      </fieldset></form>}
    </SectionCard>
    {sourceOnly ? <ResearchBreakevenPanel /> : reply && <TotalCostResult reply={reply} />}
  </div>
}
