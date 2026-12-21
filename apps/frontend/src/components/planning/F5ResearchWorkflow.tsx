import { useAuthSession } from '../../context/useAuthSession'
import { hasSessionPermission } from '../../context/authSession'
import { resolveBusinessAccess } from '../../context/businessAccess'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { createResearchPlan, listImportedScenarios, type ImportedScenario, type ResearchPlanRequest } from '../../api/researchPlanning'
import { formatApiError, isAbortError } from '../../api/client'
import { getPlanDetail } from '../../api/plans'
import { getHashQueryParam } from '../../config/navigation'
import type { ObjectiveMode, PlanDetailRecord } from '../../types/planning'
import { KpiCard } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { PlanningStepper, type PlanningStepItem } from './PlanningStepper'
import { formatDateTimeVn } from '../../utils/formatters'
import { F5TransportResults } from './F5TransportResults'
import { assertRequestedSelection, riskPercentToBps, transportPlanView } from './f5PlanPresentation'
import './f5Transport.css'
import { useDataMode } from '../../context/useDataMode'
import { resolveResearchAccess } from '../../context/researchAccess'

const subscribe = (onChange: () => void) => { window.addEventListener('hashchange', onChange); return () => window.removeEventListener('hashchange', onChange) }
const readPlanId = () => typeof window === 'undefined' ? null : getHashQueryParam(window.location.hash, 'planId')
const writePlanId = (id?: string) => window.history.replaceState(null, '', `#/planning?tab=f5&source=api${id ? `&planId=${encodeURIComponent(id)}` : ''}`)

export function F5ResearchWorkflow() {
  const { dataMode, capabilities } = useDataMode()
  const auth = useAuthSession()
  const access = resolveResearchAccess(dataMode, capabilities, auth)
  const writeReason = resolveBusinessAccess('researchPlanCreate', dataMode, capabilities, auth).reason
  const savedId = useSyncExternalStore(subscribe, readPlanId, () => null)
  const [scenarios, setScenarios] = useState<ImportedScenario[]>([])
  const [scenarioId, setScenarioId] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [mode, setMode] = useState<ObjectiveMode>('cheapest')
  const [costVariant, setCostVariant] = useState('LEGACY')
  const [beta, setBeta] = useState('10')
  const [epsilon, setEpsilon] = useState('')
  const [delta, setDelta] = useState('')
  const [lotSearch, setLotSearch] = useState('')
  const [originFilter, setOriginFilter] = useState('all')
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
  const containers20ft = lots.reduce((n, s) => n + s.containers20ft, 0)
  const containers40ft = lots.reduce((n, s) => n + s.containers40ft, 0)
  const containers = containers20ft + containers40ft
  const teu = containers20ft + 2 * containers40ft
  const originCodes = Array.from(new Set(lots.map(s => s.origin))).sort()
  const allScenarioOrigins = scenario ? Array.from(new Set(scenario.shipments.map(s => s.origin))).sort() : []
  const visibleLots = (scenario?.shipments ?? []).filter(s => {
    if (originFilter !== 'all' && s.origin !== originFilter) return false
    const q = lotSearch.trim().toLowerCase()
    if (!q) return true
    return `${s.referenceCode} ${s.origin} ${s.id}`.toLowerCase().includes(q)
  })
  const stepperSteps: PlanningStepItem[] = [
    {
      number: 1,
      title: 'Chọn lô hàng',
      detail: scenario ? `${selected.length}/${scenario.shipments.length} lô` : 'Chờ kịch bản',
      state: selected.length > 0 ? 'completed' : 'active',
    },
    {
      number: 2,
      title: 'Thiết lập tham số',
      detail: `β=${beta || '—'}%`,
      state: plan ? 'completed' : selected.length > 0 ? 'active' : 'pending',
    },
    {
      number: 3,
      title: 'Tạo kế hoạch',
      detail: plan ? 'Đã lưu kế hoạch' : busy ? 'Đang giải & lưu…' : 'Sẵn sàng tối ưu',
      state: plan ? 'completed' : busy ? 'active' : selected.length > 0 ? 'active' : 'pending',
    },
  ]

  return <div className="f5-workflow">
    {scenario && (
      <>
        <div className="f5-kpi-grid" aria-label="Tổng hợp lô hàng đang chọn">
          <KpiCard
            label="Lô hàng đã chọn"
            value={selected.length}
            unit="lô"
            accent="blue"
            hint={`${scenario.shipments.length} lô trong kịch bản ${scenario.id}`}
          />
          <KpiCard
            label="Container"
            value={containers}
            unit="cont"
            accent="navy"
            hint={`${containers20ft}×20ft · ${containers40ft}×40ft`}
          />
          <KpiCard
            label="Tổng TEU"
            value={teu}
            unit="TEU"
            accent="barge"
            hint={`Khung: ${scenario.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'} · ${scenario.demandTier}`}
          />
          <KpiCard
            label="Số khu công nghiệp"
            value={originCodes.length}
            unit="KCN"
            accent="road"
            hint={originCodes.length > 0 ? originCodes.join(', ') : 'Chưa chọn KCN'}
          />
        </div>
        <PlanningStepper steps={stepperSteps} />
      </>
    )}

    {!scenario ? (
      <SectionCard title="Thiết lập kế hoạch vận tải" description="Duyệt từng kịch bản và lô hàng nghiên cứu bán giả lập đã nhập từ Backend; chưa xác minh vận hành.">
        {capabilities.kind === 'loading' && <p role="status">Đang kiểm tra quyền đọc nghiên cứu…</p>}
        {capabilities.kind === 'error' && <p role="alert">Không xác định được quyền đọc; chưa tải dữ liệu nghiên cứu.</p>}
        {capabilities.kind === 'ready' && !access.canRead && <p role="status">Máy chủ chưa cho phép đọc kịch bản nghiên cứu. Quyền tạo kế hoạch không được tự bật.</p>}
        {access.canRead && loading && <p role="status">Đang tải kịch bản đã nhập…</p>}{error && <p role="alert" className="form-error-banner">{error}</p>}
        {access.canRead && !access.canWrite && <p role="status">{writeReason} Chỉ đọc · synthetic. Có thể chọn kịch bản và xem lô hàng; tạo/lưu kế hoạch đang bị khóa. Đây không phải lần chạy solver mới.</p>}
        {access.canRead && error && !savedId && <button type="button" className="btn btn--secondary" onClick={() => { setError(''); setLoading(true); setReadAttempt(n => n + 1) }}>Thử tải lại danh sách</button>}
        {savedId && error && <button type="button" className="btn btn--secondary" onClick={() => { setError(''); setReadAttempt(n => n + 1) }}>Thử tải lại kế hoạch</button>}
        {access.canRead && !loading && !error && !visibleScenarios.length && <p>Chưa có kịch bản nghiên cứu đã nhập.</p>}
      </SectionCard>
    ) : (
      <div className="f5-workspace-grid">
        <SectionCard
          title="1. Danh sách lô hàng kịch bản"
          description={`Kịch bản ${scenario.id} (${scenario.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'}) · dữ liệu nghiên cứu synthetic.`}
          headerRight={
            <div className="catalog-actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={busy || reading}
                onClick={() => { invalidate(); setSelected(visibleLots.map(s => s.id)) }}
              >
                Chọn tất cả
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={selected.length === 0 || busy || reading}
                onClick={() => { invalidate(); setSelected([]) }}
              >
                Bỏ chọn
              </button>
            </div>
          }
        >
          <div className="f5-shipment-picker">
            <div className="f5-table-toolbar">
              <input
                type="search"
                className="field-input"
                value={lotSearch}
                onChange={e => setLotSearch(e.target.value)}
                placeholder="Tìm mã lô hoặc KCN…"
                aria-label="Tìm lô hàng trong kịch bản"
              />
              <select
                className="field-select"
                aria-label="Lọc theo KCN"
                value={originFilter}
                onChange={e => setOriginFilter(e.target.value)}
              >
                <option value="all">Tất cả KCN ({allScenarioOrigins.length})</option>
                {allScenarioOrigins.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </div>
            <div className="table-wrap f5-shipment-table-wrap" tabIndex={0} role="region" aria-label="Danh sách chọn lô">
              <table className="data-table f5-shipment-table">
                <thead>
                  <tr>
                    <th scope="col" className="f5-col-check">
                      <input
                        type="checkbox"
                        aria-label="Chọn tất cả lô đang hiển thị"
                        disabled={busy || reading}
                        checked={visibleLots.length > 0 && visibleLots.every(s => selected.includes(s.id))}
                        onChange={e => {
                          invalidate()
                          if (e.target.checked) {
                            setSelected(Array.from(new Set([...selected, ...visibleLots.map(s => s.id)])))
                          } else {
                            const visibleIds = new Set(visibleLots.map(s => s.id))
                            setSelected(selected.filter(id => !visibleIds.has(id)))
                          }
                        }}
                      />
                    </th>
                    <th scope="col">Mã lô</th>
                    <th scope="col">KCN</th>
                    <th scope="col" className="f5-col-num">20ft / 40ft</th>
                    <th scope="col" className="f5-col-num">TEU</th>
                    <th scope="col">Hạn giao cảng</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLots.map(s => {
                    const isChecked = selected.includes(s.id)
                    const rowTeu = s.containers20ft + 2 * s.containers40ft
                    return (
                      <tr
                        key={s.id}
                        className={isChecked ? 'f5-shipment-row f5-shipment-row--selected' : 'f5-shipment-row'}
                        onClick={() => {
                          if (busy || reading) return
                          invalidate()
                          setSelected(prev => prev.includes(s.id) ? prev.filter(id => id !== s.id) : [...prev, s.id])
                        }}
                      >
                        <td className="f5-col-check" onClick={e => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Chọn ${s.referenceCode}`}
                            checked={isChecked}
                            disabled={busy || reading}
                            onChange={e => {
                              invalidate()
                              setSelected(previous => e.target.checked ? [...new Set([...previous, s.id])] : previous.filter(id => id !== s.id))
                            }}
                          />
                        </td>
                        <td><div className="cell-primary">{s.referenceCode}</div></td>
                        <td><strong>{s.origin}</strong></td>
                        <td className="f5-col-num">{s.containers20ft} / {s.containers40ft}</td>
                        <td className="f5-col-num"><strong>{rowTeu}</strong></td>
                        <td>{formatDateTimeVn(s.cutoffAt)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="2. Thiết lập kế hoạch vận tải"
          description="Cấu hình mục tiêu, ngưỡng rủi ro và kiểm tra nguồn nghiên cứu."
          headerRight={<StatusBadge tone={sourceRejected ? 'warning' : 'info'}>{scenario.admission.status}</StatusBadge>}
        >
          {error && <p role="alert" className="form-error-banner">{error}</p>}
          {access.canRead && !access.canWrite && (
            <StateNotice kind="empty" title="Chế độ chỉ đọc (synthetic)" description="Có thể chọn kịch bản và xem lô hàng; tạo/lưu kế hoạch đang bị khóa." />
          )}
          {savedId && error && <button type="button" className="btn btn--secondary" onClick={() => { setError(''); setReadAttempt(n => n + 1) }}>Thử tải lại kế hoạch</button>}
          <form className="catalog-form" onSubmit={e => { void submit(e) }}>
            <fieldset className="f5-fieldset" disabled={busy || reading}>
              <div className="catalog-form">
                <label className="form-field">
                  <span>Kịch bản nghiên cứu</span>
                  <select aria-label="Kịch bản nghiên cứu" className="field-select" value={scenarioId} onChange={e => changeScenario(e.target.value)}>
                    {(['LOW', 'MEDIUM', 'HIGH'] as const).map(tier => (
                      <optgroup key={tier} label={tier}>
                        {visibleScenarios.filter(s => s.demandTier === tier).map(s => (
                          <option key={s.id} value={s.id}>
                            {s.id} · {s.shipments.length} lô · {s.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'} · {s.admission.status}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>

                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Mục tiêu tối ưu</span>
                    <select className="field-select" value={mode} onChange={e => { invalidate(); setMode(e.target.value as ObjectiveMode) }}>
                      <option value="cheapest">Chi phí thấp nhất</option>
                      <option value="balanced">Cân bằng chi phí và phát thải</option>
                      <option value="green">Phát thải thấp nhất</option>
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Giới hạn rủi ro (%)</span>
                    <input aria-label="Giới hạn rủi ro (%)" className="field-input" type="text" inputMode="decimal" value={beta} onChange={e => { invalidate(); setBeta(e.target.value) }} />
                    <span className="field-hint">Tối đa 100%, đến 0,01%</span>
                  </label>
                </div>

                {mode === 'balanced' && (
                  <label className="form-field">
                    <span>Giới hạn phát thải (kg CO₂e)</span>
                    <input className="field-input" type="number" min="0" step="1" value={epsilon} onChange={e => { invalidate(); setEpsilon(e.target.value) }} required />
                  </label>
                )}
                {mode === 'green' && (
                  <label className="form-field">
                    <span>Ngân sách tăng so với chi phí thấp nhất (đồng)</span>
                    <input className="field-input" type="number" min="0" step="1" value={delta} onChange={e => { invalidate(); setDelta(e.target.value) }} required />
                  </label>
                )}

                <details className="integration-diagnostics">
                  <summary>Phạm vi chi phí &amp; admission nghiên cứu</summary>
                  <div className="integration-diagnostics__content">
                    <p>Admission ({scenario.admission.policyVersion}): <strong>{scenario.admission.status}</strong>{scenario.admission.reason ? ` — ${scenario.admission.reason}` : ''}. Không phải phê duyệt vận hành.</p>
                    <label className="form-field">
                      <span>Phạm vi chi phí</span>
                      <select className="field-select" value={costVariant} onChange={e => { invalidate(); setCostVariant(e.target.value) }}>
                        <option value="LEGACY">Hybrid gốc · giữ cấu hình hiện tại</option>
                        {scenario.tlc?.available && scenario.tlc.variants.map(v => <option key={v} value={v}>Tổng chi phí logistics thử nghiệm · {v}</option>)}
                      </select>
                    </label>
                    <p>{costVariant === 'LEGACY' ? 'Không tự bổ sung đối chứng toàn bộ xe tải nếu máy chủ chưa cung cấp.' : 'Chi phí logistics theo giả định nghiên cứu. Chưa phải báo giá hay mức tiết kiệm vận hành đã xác minh.'}</p>
                    {!scenario.tlc?.available && <p>Tổng chi phí logistics chưa được nhận cho kịch bản này.</p>}
                  </div>
                </details>

                <div className="f5-window-summary">
                  <div>
                    <span>Tổng đang chọn</span>
                    <strong>{selected.length} lô · {containers} container · {teu} TEU</strong>
                  </div>
                </div>

                <button className="btn btn--primary f5-primary-cta" type="submit" hidden={auth.kind==='authenticated'&&!hasSessionPermission('research:plan:create',auth)} disabled={!canCreate || !selected.length || busy}>
                  {busy ? 'Đang tối ưu và lưu…' : 'Lập kế hoạch tối ưu'}
                </button>
              </div>
            </fieldset>
          </form>
          {(busy || reading) && (
            <div className="f4-solving-bar" role="status" style={{ marginTop: 12 }}>
              <div className="f4-solving-bar__track"><div className="f4-solving-bar__sweep" /></div>
              <span>{busy ? 'Máy chủ đang giải tối ưu MILP và lưu kế hoạch…' : 'Đang đọc kế hoạch đã lưu từ máy chủ…'}</span>
            </div>
          )}
        </SectionCard>
      </div>
    )}
    {access.canRead && plan && (!savedId || plan.id === savedId) && <div ref={resultRef} tabIndex={-1}><F5TransportResults key={plan.id} plan={plan} /><button type="button" className="btn btn--secondary" hidden={auth.kind==='authenticated'&&!hasSessionPermission('research:plan:create',auth)} disabled={!access.canWrite} onClick={() => { invalidate(); attempt.current = null }}>Chuẩn bị kế hoạch mới</button></div>}
  </div>
}
