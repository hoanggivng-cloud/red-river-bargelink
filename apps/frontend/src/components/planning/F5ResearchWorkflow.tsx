import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { createResearchPlan, listImportedScenarios, type ImportedScenario, type ResearchPlanRequest } from '../../api/researchPlanning'
import { formatApiError, isAbortError } from '../../api/client'
import { getPlanDetail } from '../../api/plans'
import { getHashQueryParam } from '../../config/navigation'
import type { ObjectiveMode, PlanDetailRecord } from '../../types/planning'
import { SectionCard } from '../ui/SectionCard'
import { formatDateTimeVn } from '../../utils/formatters'
import { F5TransportResults } from './F5TransportResults'
import { assertRequestedSelection, riskPercentToBps, transportPlanView } from './f5PlanPresentation'
import './f5Transport.css'
import { useDataMode } from '../../context/useDataMode'
import { resolveResearchAccess } from '../../context/researchAccess'
import { StatusBadge } from '../ui/StatusBadge'

const subscribe = (onChange: () => void) => { window.addEventListener('hashchange', onChange); return () => window.removeEventListener('hashchange', onChange) }
const readPlanId = () => typeof window === 'undefined' ? null : getHashQueryParam(window.location.hash, 'planId')
const writePlanId = (id?: string) => window.history.replaceState(null, '', `#/planning?tab=f5&source=api${id ? `&planId=${encodeURIComponent(id)}` : ''}`)

export function F5ResearchWorkflow() {
  const { dataMode, capabilities } = useDataMode()
  const access = resolveResearchAccess(dataMode, capabilities)
  const savedId = useSyncExternalStore(subscribe, readPlanId, () => null)
  const [scenarios, setScenarios] = useState<ImportedScenario[]>([])
  const [scenarioId, setScenarioId] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [mode, setMode] = useState<ObjectiveMode>('cheapest')
  const [costVariant, setCostVariant] = useState('LEGACY')
  const [beta, setBeta] = useState('10')
  const [epsilon, setEpsilon] = useState('')
  const [delta, setDelta] = useState('')
  const [failure, setFailure] = useState({ scope: '', message: '' })
  const error = failure.scope === (savedId ?? 'new') ? failure.message : ''
  const setError = useCallback((message: string) => setFailure({ scope: readPlanId() ?? 'new', message }), [])
  const [loading, setLoading] = useState(true)
  const [readAttempt, setReadAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState<PlanDetailRecord | null>(null)
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null)
  const active = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const resultRef = useRef<HTMLDivElement>(null)
  const visibleScenarios = access.canRead ? scenarios : []
  const scenario = visibleScenarios.find(s => s.id === scenarioId)
  const sourceRejected = scenario?.admission.status === 'REJECTED'
  const canCreate = access.canWrite && (!sourceRejected || (costVariant !== 'LEGACY' && scenario?.tlc?.available === true))
  const reading = access.canRead && !!savedId && plan?.id !== savedId && !error

  useEffect(() => {
    if (!access.canRead) return
    const controller = new AbortController()
    listImportedScenarios(controller.signal).then(rows => {
      if (controller.signal.aborted) return
      setScenarios(rows)
      if (!readPlanId()) {
        const initial = rows.find(s => s.id === 'HYB_MEDIUM_WET_R3') ?? rows[0]
        if (initial) { setScenarioId(initial.id); setSelected(initial.shipments.map(s => s.id)); setEpsilon(String(initial.parameters.epsilon_kgco2e)); setDelta(String(initial.parameters.delta_vnd)) }
      }
    }).catch((e: unknown) => { if (!controller.signal.aborted && !isAbortError(e)) { setScenarios([]); setError(formatApiError(e).message) } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [access.canRead, setError, readAttempt])

  useEffect(() => {
    if (!savedId || !access.canRead) return
    active.current?.abort()
    const controller = new AbortController(); active.current = controller
    const current = ++generation.current
    getPlanDetail(savedId, controller.signal).then(detail => {
      if (controller.signal.aborted || current !== generation.current) return
      const view = transportPlanView(detail)
      const request = detail.inputSnapshot.request as Partial<ResearchPlanRequest> | undefined
      const source = detail.inputSnapshot.sourceSnapshot as { prechecks?: { solver_mode_parameters?: { epsilon_kgco2e?: number; delta_vnd?: number } } } | undefined
      const bindings = detail.inputSnapshot.uuidBindings as { shipments: Record<string, string> }
      const input = detail.inputSnapshot.f5Input as { model: { shipments: { id: string }[] } }
      setScenarioId(view.scenarioId); setSelected(request?.shipmentIds ?? input.model.shipments.map(s => bindings.shipments[s.id])); setMode(detail.objectiveMode)
      setBeta(request?.betaBps !== undefined ? String(request.betaBps / 100) : String(Number(detail.riskBeta) * 100))
      setCostVariant(request?.costModelId ? request.costVariant ?? 'BASE' : 'LEGACY')
      setEpsilon(String(request?.epsilonKgco2e ?? source?.prechecks?.solver_mode_parameters?.epsilon_kgco2e ?? ''))
      setDelta(String(request?.deltaVnd ?? source?.prechecks?.solver_mode_parameters?.delta_vnd ?? ''))
      setError(''); setPlan(detail)
    }).catch((e: unknown) => { if (!controller.signal.aborted && current === generation.current && !isAbortError(e)) setError(formatApiError(e).message) })
      .finally(() => { if (!controller.signal.aborted && current === generation.current) setBusy(false) })
    return () => controller.abort()
  }, [savedId, setError, readAttempt, access.canRead])

  useEffect(() => () => { ++generation.current; active.current?.abort() }, [])
  useEffect(() => {
    if (!plan) return
    const timer = window.setTimeout(() => { resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); resultRef.current?.focus({ preventScroll: true }) }, 100)
    return () => window.clearTimeout(timer)
  }, [plan])

  function invalidate() { ++generation.current; active.current?.abort(); setPlan(null); setError(''); setBusy(false); writePlanId() }
  function changeScenario(id: string) {
    invalidate(); setCostVariant('LEGACY'); attempt.current = null
    const row = scenarios.find(s => s.id === id)
    setScenarioId(id); setSelected(row?.shipments.map(s => s.id) ?? [])
    setEpsilon(String(row?.parameters.epsilon_kgco2e ?? '')); setDelta(String(row?.parameters.delta_vnd ?? ''))
  }
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!canCreate) {
      setError('Chỉ được duyệt dữ liệu; chưa có quyền tạo hoặc lưu kế hoạch nghiên cứu.')
      return
    }
    const betaBps = riskPercentToBps(beta), boundText = mode === 'balanced' ? epsilon : delta, bound = Number(boundText)
    if (!scenario || !selected.length || !selected.every(id => scenario.shipments.some(s => s.id === id)) || betaBps === null || (mode !== 'cheapest' && (!boundText.trim() || !Number.isSafeInteger(bound) || bound < 0))) {
      setError('Chọn lô thuộc đúng kịch bản, nhập rủi ro từ 0 đến 100% (tối đa hai chữ số thập phân) và giới hạn hợp lệ.'); return
    }
    const body = { scenarioId, shipmentIds: [...selected].sort(), mode, betaBps,
      ...(costVariant !== 'LEGACY' ? { costModelId: 'tlc-alignment-experimental-v1-2026-12-14' as const, costVariant } : {}),
      ...(mode === 'balanced' ? { epsilonKgco2e: bound } : {}), ...(mode === 'green' ? { deltaVnd: bound } : {}) }
    const fingerprint = JSON.stringify(body)
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() }
    const controller = new AbortController(); active.current?.abort(); active.current = controller
    const current = ++generation.current
    setBusy(true); setError(''); setPlan(null)
    try {
      let detail = await createResearchPlan({ ...body, idempotencyKey: attempt.current.key }, controller.signal)
      for (let i = 0; ['queued', 'running'].includes(detail.status) && i < 45 && !controller.signal.aborted; i++) {
        await new Promise(resolve => window.setTimeout(resolve, 1500)); detail = await getPlanDetail(detail.id, controller.signal)
      }
      // Render the persisted read API response, never an optimistic or offline allocation.
      detail = await getPlanDetail(detail.id, controller.signal)
      if (controller.signal.aborted || current !== generation.current) return
      assertRequestedSelection(detail, body.scenarioId, body.shipmentIds)
      if (detail.objectiveMode !== body.mode) throw Error('Máy chủ trả kế hoạch khác mục tiêu đã chọn.')
      setPlan(detail); writePlanId(detail.id)
    } catch (e: unknown) { if (!controller.signal.aborted && current === generation.current && !isAbortError(e)) setError(formatApiError(e).message) }
    finally { if (!controller.signal.aborted && current === generation.current) setBusy(false) }
  }

  const lots = scenario?.shipments.filter(s => selected.includes(s.id)) ?? []
  const containers = lots.reduce((n, s) => n + s.containers20ft + s.containers40ft, 0), teu = lots.reduce((n, s) => n + s.containers20ft + 2 * s.containers40ft, 0)
  return <div className="f5-workflow">
    <SectionCard title="Thiết lập kế hoạch vận tải" description="Duyệt từng kịch bản và lô hàng nghiên cứu bán giả lập đã nhập từ Backend; chưa xác minh vận hành.">
      {capabilities.kind === 'loading' && <p role="status">Đang kiểm tra quyền đọc nghiên cứu…</p>}
      {capabilities.kind === 'error' && <p role="alert">Không xác định được quyền đọc; chưa tải dữ liệu nghiên cứu.</p>}
      {capabilities.kind === 'ready' && !access.canRead && <p role="status">Máy chủ chưa cho phép đọc kịch bản nghiên cứu. Quyền tạo kế hoạch không được tự bật.</p>}
      {access.canRead && loading && <p role="status">Đang tải kịch bản đã nhập…</p>}{error && <p role="alert" className="form-error-banner">{error}</p>}
      {access.canRead && !access.canWrite && <p role="status">Chỉ đọc · synthetic. Có thể chọn kịch bản và xem lô hàng; tạo/lưu kế hoạch đang bị khóa. Đây không phải lần chạy solver mới.</p>}
      {access.canRead && error && !savedId && <button type="button" className="btn btn--secondary" onClick={() => { setError(''); setLoading(true); setReadAttempt(n => n + 1) }}>Thử tải lại danh sách</button>}
      {savedId && error && <button type="button" className="btn btn--secondary" onClick={() => { setError(''); setReadAttempt(n => n + 1) }}>Thử tải lại kế hoạch</button>}
      {access.canRead && !loading && !error && !visibleScenarios.length && <p>Chưa có kịch bản nghiên cứu đã nhập.</p>}
      {scenario && <form onSubmit={e => { void submit(e) }}><fieldset className="f5-fieldset" disabled={busy || reading}>
        <div className="f5-setup-grid"><label className="form-field">Kịch bản nghiên cứu<select aria-label="Kịch bản nghiên cứu" className="field-select" value={scenarioId} onChange={e => changeScenario(e.target.value)}>{(['LOW', 'MEDIUM', 'HIGH'] as const).map(tier => <optgroup key={tier} label={tier}>{visibleScenarios.filter(s => s.demandTier === tier).map(s => <option key={s.id} value={s.id}>{s.id} · {s.shipments.length} lô · {s.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'} · {s.admission.status}</option>)}</optgroup>)}</select></label>
          <label className="form-field">Mục tiêu tối ưu<select className="field-select" value={mode} onChange={e => { invalidate(); setMode(e.target.value as ObjectiveMode) }}><option value="cheapest">Chi phí thấp nhất</option><option value="balanced">Cân bằng chi phí và phát thải</option><option value="green">Phát thải thấp nhất</option></select></label>
          <label className="form-field">Giới hạn rủi ro (%)<input aria-label="Giới hạn rủi ro (%)" className="field-input" type="text" inputMode="decimal" value={beta} onChange={e => { invalidate(); setBeta(e.target.value) }} /><small>Tối đa 100%, chính xác đến 0,01%</small></label></div>
        {mode === 'balanced' && <label className="form-field f5-bound">Giới hạn phát thải (kg CO₂e)<input className="field-input" type="number" min="0" step="1" value={epsilon} onChange={e => { invalidate(); setEpsilon(e.target.value) }} required /></label>}
        {mode === 'green' && <label className="form-field f5-bound">Ngân sách tăng so với chi phí thấp nhất (đồng)<input className="field-input" type="number" min="0" step="1" value={delta} onChange={e => { invalidate(); setDelta(e.target.value) }} required /></label>}
        <p><StatusBadge tone={sourceRejected ? 'warning' : 'info'}>{scenario.admission.status}</StatusBadge> · Admission nguồn ({scenario.admission.policyVersion}){scenario.admission.reason ? `: ${scenario.admission.reason}` : ''}. Không phải phê duyệt vận hành.</p>
        <div className="f5-selection-summary"><strong>{selected.length} lô <span>·</span> {containers} container <span>·</span> {teu} TEU</strong><button className="btn btn--primary" type="submit" disabled={!canCreate || !selected.length || busy}>{busy ? 'Đang tối ưu và lưu…' : 'Lập kế hoạch tối ưu'}</button></div>
        <details className="f5-setup-details"><summary>Danh sách lô được chọn ({selected.length}/{scenario.shipments.length})</summary><div className="f5-actions"><button type="button" className="btn btn--secondary" onClick={() => { invalidate(); setSelected(scenario.shipments.map(s => s.id)) }}>Chọn tất cả</button><button type="button" className="btn btn--secondary" onClick={() => { invalidate(); setSelected([]) }}>Bỏ chọn</button></div><div className="f5-table-scroll" tabIndex={0} role="region" aria-label="Danh sách chọn lô"><table className="data-table"><thead><tr><th>Chọn</th><th>Mã lô</th><th>KCN</th><th>20ft</th><th>40ft</th><th>Hạn giao cảng</th></tr></thead><tbody>{scenario.shipments.map(s => <tr key={s.id}><td><input type="checkbox" aria-label={`Chọn ${s.referenceCode}`} checked={selected.includes(s.id)} onChange={e => { invalidate(); setSelected(previous => e.target.checked ? [...new Set([...previous, s.id])] : previous.filter(id => id !== s.id)) }} /></td><td>{s.referenceCode}</td><td>{s.origin}</td><td>{s.containers20ft}</td><td>{s.containers40ft}</td><td>{formatDateTimeVn(s.cutoffAt)}</td></tr>)}</tbody></table></div></details>
        <details className="f5-setup-details"><summary>Phạm vi chi phí và giả định nghiên cứu</summary><label className="form-field">Phạm vi chi phí<select className="field-select" value={costVariant} onChange={e => { invalidate(); setCostVariant(e.target.value) }}><option value="LEGACY">Hybrid gốc · giữ cấu hình hiện tại</option>{scenario.tlc?.available && scenario.tlc.variants.map(v => <option key={v} value={v}>Tổng chi phí logistics thử nghiệm · {v}</option>)}</select></label><p>{costVariant === 'LEGACY' ? 'Không tự bổ sung đối chứng toàn bộ xe tải nếu máy chủ chưa cung cấp.' : 'Chi phí logistics theo giả định nghiên cứu. Chưa phải báo giá hay mức tiết kiệm vận hành đã xác minh.'}</p>{!scenario.tlc?.available && <p>Tổng chi phí logistics chưa được nhận cho kịch bản này. Giữ nguyên kiểm tra đầu vào hiện tại; không bỏ qua kiểm tra tải trọng.</p>}</details>
      </fieldset></form>}
      {(busy || reading) && <p role="status">{busy ? 'Máy chủ đang giải và lưu kế hoạch. Bạn có thể đọc lại qua đường dẫn kế hoạch sau khi hoàn tất.' : 'Đang đọc kế hoạch đã lưu từ máy chủ…'}</p>}
    </SectionCard>
    {access.canRead && plan && (!savedId || plan.id === savedId) && <div ref={resultRef} tabIndex={-1}><F5TransportResults key={plan.id} plan={plan} /><button type="button" className="btn btn--secondary" disabled={!access.canWrite} onClick={() => { invalidate(); attempt.current = null }}>Chuẩn bị kế hoạch mới</button></div>}
  </div>
}
