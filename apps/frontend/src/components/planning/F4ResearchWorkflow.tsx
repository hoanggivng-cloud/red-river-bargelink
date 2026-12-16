import { useAuthSession } from '../../context/useAuthSession'
import { useDataMode } from '../../context/useDataMode'
import { resolveBusinessAccess } from '../../context/businessAccess'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { checkResearchBreakeven, listBreakevenOptions, listImportedScenarios, type ImportedScenario, type ResearchBreakevenResponse } from '../../api/researchPlanning'
import { calculateTlc, getTlcOptions, type TlcReply } from '../../api/researchTotalCost'
import { formatApiError, isAbortError } from '../../api/client'
import { SectionCard } from '../ui/SectionCard'
import { ResearchBreakevenResult } from './ResearchBreakevenPanel'
import { TotalCostResult, TotalCostSensitivity } from './TotalCostResult'
import { F4CorridorPreview } from './F4CorridorPreview'
import { F4ShipmentSelection, F4TripSelection } from './F4Selection'
import { percentToBps, scenarioDescription, scenarioLabel, selectedLots, selectionTotals, type DisplayTrip } from './f4Presentation'
import './f4Workflow.css'

// Preserve the existing F4 initial configuration (1000 bps); only the input unit changes.
const INITIAL_BETA_BPS = 1000

export function ResearchTotalCostPanel() {
  const auth = useAuthSession()
  const {dataMode,capabilities} = useDataMode()
  const access=resolveBusinessAccess('researchCalculate',dataMode,capabilities,auth)
  const canCalculate=dataMode==='api' && access.canWrite
  const [scenarios, setScenarios] = useState<ImportedScenario[]>([])
  const [scenarioId, setScenarioId] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [tripId, setTripId] = useState('')
  const [riskPercent, setRiskPercent] = useState(String(INITIAL_BETA_BPS / 100))
  const [sourceOnly, setSourceOnly] = useState(false)
  const [aligned, setAligned] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [options, setOptions] = useState<{ key: string; trips: DisplayTrip[]; raw: unknown; error: string } | null>(null)
  const [result, setResult] = useState<{ key: string; reply: TlcReply | null; sourceReply: ResearchBreakevenResponse | null } | null>(null)
  const [pending, setPending] = useState(false)
  const active = useRef<AbortController | null>(null)
  const scenario = scenarios.find(s => s.id === scenarioId)
  const lots = selectedLots(scenario, ids)
  const totals = selectionTotals(lots)
  const betaBps = percentToBps(riskPercent)
  const validSelection = ids.length > 0 && lots.length === ids.length && (!sourceOnly || ids.length === 1)
  const idsKey = [...ids].sort().join(',')
  const selectionKey = JSON.stringify([scenarioId, idsKey, betaBps, sourceOnly, reload])
  const ready = validSelection && betaBps !== null && options?.key === selectionKey && !options.error
  const trip = ready ? options.trips.find(t => t.id === tripId) : undefined
  const calculationKey = JSON.stringify([selectionKey, tripId, aligned])
  const reply = result?.key === calculationKey ? result.reply : null
  const sourceReply = result?.key === calculationKey ? result.sourceReply : null

  useEffect(() => {
    const controller = new AbortController()
    listImportedScenarios(controller.signal).then(rows => {
      if (controller.signal.aborted) return
      setScenarios(rows)
      const first = rows.find(s => s.id === 'HYB_MEDIUM_WET_R3') ?? rows[0]
      if (first) { setScenarioId(first.id); setIds(first.shipments[0] ? [first.shipments[0].id] : []) }
    }).catch((e: unknown) => { if (!controller.signal.aborted && !isAbortError(e)) setError(formatApiError(e).message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => { controller.abort(); active.current?.abort() }
  }, [])

  useEffect(() => {
    if (!scenarioId || !validSelection || betaBps === null || (!sourceOnly && !canCalculate)) return
    const controller = new AbortController()
    const selectedIds = idsKey.split(',')
    const read = async () => {
      if (sourceOnly) {
        const data = await listBreakevenOptions({ scenarioId, shipmentId: selectedIds[0], betaBps }, controller.signal)
        if (data.scenarioId !== scenarioId || data.shipmentId !== selectedIds[0] || data.betaBps !== betaBps) throw new Error('Kết quả kiểm tra chuyến không khớp lựa chọn hiện tại.')
        return { trips: data.trips, raw: data }
      }
      const data = await getTlcOptions({ scenarioId, shipmentIds: selectedIds, betaBps }, controller.signal)
      if (data.scenarioId !== scenarioId || [...data.shipmentIds].sort().join(',') !== idsKey || data.betaBps !== betaBps) throw new Error('Kết quả kiểm tra tập lô không khớp lựa chọn hiện tại.')
      return { trips: data.trips, raw: data }
    }
    void read().then(data => {
      if (controller.signal.aborted) return
      setOptions({ key: selectionKey, ...data, error: '' })
      setTripId(data.trips.find(t => t.selectable)?.id ?? '')
    }).catch((e: unknown) => {
      if (!controller.signal.aborted && !isAbortError(e)) setOptions({ key: selectionKey, trips: [], raw: null, error: formatApiError(e).message })
    })
    return () => controller.abort()
  }, [scenarioId, idsKey, betaBps, sourceOnly, validSelection, selectionKey, canCalculate])

  function invalidate() {
    active.current?.abort()
    setPending(false); setResult(null); setError('')
  }
  function changeSelection(nextIds: string[]) {
    invalidate(); setTripId('')
    setIds([...new Set(nextIds)].filter(id => scenario?.shipments.some(s => s.id === id)))
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!canCalculate || !ready || !trip?.selectable || betaBps === null || pending) return
    active.current?.abort()
    const controller = new AbortController(); active.current = controller
    setPending(true); setResult(null); setError('')
    try {
      if (sourceOnly) {
        const data = await checkResearchBreakeven({ scenarioId, shipmentId: ids[0], tripId, betaBps }, controller.signal)
        if (data.scenarioId !== scenarioId || data.shipmentId !== ids[0] || data.tripId !== tripId) throw new Error('Kết quả chi phí không khớp lô và chuyến đã chọn.')
        if (!controller.signal.aborted) setResult({ key: calculationKey, reply: null, sourceReply: data })
      } else {
        const data = await calculateTlc({ scenarioId, shipmentIds: [...ids].sort(), tripId, betaBps, profileId: 'TLC_RESEARCH_SEPARATE_V1', ...(aligned && scenario?.tlc?.available ? { costModelId: 'tlc-alignment-experimental-v1-2026-12-14' } : {}) }, controller.signal)
        if (data.scenarioId !== scenarioId || [...data.shipmentIds].sort().join(',') !== idsKey || data.tripId !== tripId) throw new Error('Kết quả chi phí không khớp tập lô và chuyến đã chọn.')
        if (!controller.signal.aborted) setResult({ key: calculationKey, reply: data, sourceReply: null })
      }
    } catch (e: unknown) { if (!controller.signal.aborted && !isAbortError(e)) setError(formatApiError(e).message) }
    finally { if (!controller.signal.aborted) setPending(false) }
  }

  const originLabel = Array.from(new Set(lots.map(l => l.origin))).join(', ')

  return <form className="f4-workflow page-stack" onSubmit={e => { void submit(e) }}>
    <div className="f4-research-label">Nghiên cứu · Chưa xác minh vận hành</div>
    <p>Hòa vốn giúp trả lời: với các lô và chuyến này, đi xe tải hay kết hợp sà lan có chi phí thấp hơn? Kết quả chỉ là so sánh, không lưu kế hoạch phân bổ. Để giao toàn bộ lô trong tuần, chọn tab Kế hoạch tuần.</p>
    {!canCalculate && <p role="status">{access.reason} Tính toán Backend chưa được phép; dữ liệu nghiên cứu vẫn giữ nhãn synthetic.</p>}
    <div className="f4-demo-grid">
      <div className="f4-demo-col page-stack">
        <SectionCard title="1. Chọn hàng cần vận chuyển" description="Chọn kịch bản và đánh dấu các lô muốn so sánh. Hạn giao hiển thị theo giờ Việt Nam.">
          {loading && <p role="status">Đang tải kịch bản từ Backend…</p>}
          {!loading && !scenario && <p>Chưa có kịch bản nghiên cứu hoặc Backend chưa khả dụng. Không sử dụng dữ liệu thay thế.</p>}
          {scenario && <>
            <label className="form-field f4-scenario-field">Kịch bản nghiên cứu<select aria-label="Kịch bản nghiên cứu" className="field-select" value={scenarioId} onChange={e => { invalidate(); setScenarioId(e.target.value); setIds([]); setTripId(''); setAligned(false) }}>
              {scenarios.map((s, i) => <option key={s.id} value={s.id}>{scenarioLabel(s, i)}</option>)}
            </select></label>
            <p className="f4-scenario-description">{scenarioDescription(scenario)}<small className="f4-raw-code">{scenario.id}</small></p>
            <F4ShipmentSelection key={scenario.id} scenario={scenario} ids={ids} onChange={changeSelection} />
          </>}
        </SectionCard>
        <SectionCard title="2. Chọn chuyến sà lan" description="Khả năng ghép được kiểm tra bởi Backend cho đúng các lô đang chọn.">
          <label className="form-field f4-risk-field">Mức rủi ro lỡ tàu tối đa: {riskPercent || '—'}%<span className="f4-percent-input"><input className="field-input" aria-label="Mức rủi ro lỡ tàu tối đa (%)" type="number" min="0" max="100" step="0.01" value={riskPercent} onChange={e => { invalidate(); setRiskPercent(e.target.value); setTripId('') }} /><span>%</span></span></label>
          {betaBps === null && <p role="alert">Nhập tỷ lệ từ 0 đến 100%, tối đa hai chữ số thập phân.</p>}
          {!ids.length && <p>Chọn ít nhất một lô ở bước 1 để kiểm tra chuyến.</p>}
          {sourceOnly && ids.length > 1 && <p role="status">Chế độ chỉ dữ liệu nguồn hiện chỉ hỗ trợ một lô qua Backend. Chọn một lô hoặc đổi cách tính trong Tùy chọn nâng cao.</p>}
          {validSelection && betaBps !== null && options?.key !== selectionKey && <p role="status">Đang kiểm tra lịch, tuyến, sức chứa, tải trọng và rủi ro…</p>}
          {options?.key === selectionKey && options.error && <div role="alert"><p>{options.error}</p><button type="button" className="btn btn--secondary" onClick={() => { invalidate(); setTripId(''); setReload(n => n + 1) }}>Kiểm tra lại chuyến</button></div>}
          {ready && <F4TripSelection trips={options.trips} tripId={tripId} onChange={id => { invalidate(); setTripId(id) }} />}
          {ready && !options.trips.length && <p>Backend chưa cung cấp chuyến cho lựa chọn này.</p>}
          {ready && options.trips.length > 0 && !options.trips.some(t => t.selectable) && <div className="f4-help" role="status"><p>Chưa có chuyến đủ điều kiện để so chi phí cho tập lô này. Xem lý do từng chuyến, bổ sung dữ liệu còn thiếu hoặc chọn tập lô/chuyến khác.</p><p>Bạn cũng có thể sang Kế hoạch tuần để xét xe tải trực tiếp cùng các chuyến sà lan. Xe tải chỉ được chọn khi đáp ứng điều kiện của mô hình; nếu cả hai cách đều không khả thi, hệ thống phải báo vô nghiệm.</p><a className="btn btn--secondary" href="#/planning?tab=f5">Xét phương án xe tải và sà lan</a><p>Ở Kế hoạch tuần, chọn lại đúng bộ dữ liệu và các lô cần giao; lựa chọn ở đây chưa tự chuyển sang đó.</p></div>}
          <details className="f4-disclosure"><summary>Tùy chọn nâng cao</summary><div className="f4-disclosure-body">
            <label className="form-field">Cách tính chi phí<select aria-label="Cách tính chi phí" className="field-select" value={sourceOnly ? 'SOURCE' : 'TLC'} onChange={e => { invalidate(); setSourceOnly(e.target.value === 'SOURCE'); setTripId('') }}><option value="TLC">TLC nghiên cứu · Có giả định công khai</option><option value="SOURCE">Chỉ dữ liệu nguồn · Không bổ sung giả định</option></select></label>
            {!sourceOnly && scenario?.tlc?.available && <label className="form-field">Mô hình nghiên cứu<select className="field-select" aria-label="Mô hình nghiên cứu" value={aligned ? 'ALIGNED' : 'ORIGINAL'} onChange={e => { invalidate(); setAligned(e.target.value === 'ALIGNED') }}><option value="ORIGINAL">TLC gốc · Rủi ro lớn nhất của tập lô</option><option value="ALIGNED">F4–F5–F7 thử nghiệm · Kỳ vọng theo từng lô</option></select></label>}
            <p>Giới hạn rủi ro đang dùng: {riskPercent || '—'}%. Đơn vị hiển thị được chuyển chính xác sang đơn vị Backend, giữ nguyên cấu hình và cách tính.</p>
            <p>{sourceOnly ? 'Không bổ sung giá thiếu bằng giả định. Chưa hỗ trợ so sánh nhiều lô trong một yêu cầu.' : 'Mua chỗ tính theo giá slot và các phí liên quan. Thuê nguyên chuyến tính phí cố định theo số chuyến cho toàn tập lô, không tự chia xuống từng lô.'}</p>
            <p>Ngưỡng hòa vốn giữ nguyên loại container và giả định của mô hình. Tập lô không đồng nhất có thể không có một ngưỡng chung chính xác.</p>
            {reply && <TotalCostSensitivity reply={reply} />}
            {!reply && <p>Phân tích độ nhạy sẽ xuất hiện tại đây khi Backend trả kết quả TLC.</p>}
            {ready && <details><summary>Kiểm tra ghép chuyến gốc từ Backend</summary><pre>{JSON.stringify(options.raw, null, 2)}</pre></details>}
          </div></details>
          <div className="f4-compare-action f4-compare-action--sticky"><div><strong>{totals.lots} lô · {totals.containers} container · {totals.teu} TEU</strong><p>{trip ? `${trip.fullCharter ? 'Thuê nguyên chuyến' : 'Mua chỗ định kỳ'} · ${trip.code}` : 'Chưa chọn chuyến đáp ứng điều kiện'}</p></div>
            <button type="submit" className="btn btn--primary f4-compare-button" disabled={!canCalculate || !ready || !trip?.selectable || pending}>{pending ? 'Đang so sánh…' : 'SO SÁNH CHI PHÍ'}</button>
          </div>
        </SectionCard>
      </div>

      <div className="f4-demo-col page-stack">
        <F4CorridorPreview
          lotsCount={totals.lots}
          containersCount={totals.containers}
          teuTotal={totals.teu}
          originLabel={originLabel}
          tripCode={trip?.code ?? null}
          fullCharter={Boolean(trip?.fullCharter)}
          pending={pending}
          reply={reply}
        />
        <SectionCard title="3. So sánh chi phí và hòa vốn" description="Kết quả cho đúng tập lô và chuyến đang chọn; chưa phải báo giá vận hành.">
          {error && <p role="alert" className="form-error-banner">{error}</p>}
          {pending && <p role="status">Đang đọc kết quả tính toán từ Backend…</p>}
          {reply && <div className="f4-result-reveal"><TotalCostResult reply={reply} hideSensitivity /></div>}
          {sourceReply && <div className="f4-result-reveal"><ResearchBreakevenResult reply={sourceReply} /></div>}
          {!reply && !sourceReply && !pending && <p className="f4-help">Chọn hàng, chọn chuyến rồi bấm so sánh. Nếu thiếu chi phí quan trọng, hệ thống sẽ nêu phần thiếu thay vì đưa ra khuyến nghị.</p>}
        </SectionCard>
      </div>
    </div>
  </form>
}
