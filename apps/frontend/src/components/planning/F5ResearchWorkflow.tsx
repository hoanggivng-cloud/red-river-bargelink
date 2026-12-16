import { useAuthSession } from '../../context/useAuthSession'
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
  const betaBps = riskPercentToBps(beta)
  const boundText = mode === 'balanced' ? epsilon : delta
  const bound = Number(boundText)
  const configIssue = !selected.length ? 'Chọn ít nhất một lô hàng ở bước 1.'
    : betaBps === null ? 'Nhập rủi ro từ 0 đến 100%, tối đa hai chữ số thập phân.'
    : mode !== 'cheapest' && (!boundText.trim() || !Number.isSafeInteger(bound) || bound < 0)
      ? mode === 'balanced' ? 'Nhập giới hạn phát thải là số nguyên không âm.' : 'Nhập ngân sách tăng thêm là số nguyên không âm.'
      : ''
  const blockedReason = !access.canWrite ? writeReason || 'Bạn chưa có quyền tạo kế hoạch.'
    : !canCreate ? 'Kịch bản chưa qua kiểm tra đầu vào cho phạm vi chi phí đang chọn. Xem lý do bên dưới hoặc chọn kịch bản khác.'
    : configIssue
  const objectiveDescription = mode === 'cheapest'
    ? 'Tìm phương án có tổng chi phí thấp nhất trong các lựa chọn đáp ứng ràng buộc. Hệ thống có thể chọn xe tải, sà lan hoặc kết hợp cả hai.'
    : mode === 'balanced'
      ? 'Tìm phương án có chi phí thấp nhất nhưng tổng phát thải không vượt mức bạn nhập. Giới hạn quá thấp có thể khiến không có phương án khả thi.'
      : 'Tìm phương án có phát thải thấp nhất, với tổng chi phí không vượt chi phí tối thiểu cộng ngân sách tăng thêm bạn cho phép.'
  const demandLabels = { LOW: 'Nhu cầu thấp', MEDIUM: 'Nhu cầu vừa', HIGH: 'Nhu cầu cao' }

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
      detail: configIssue || `Rủi ro tối đa ${beta}%`,
      state: plan ? 'completed' : selected.length > 0 ? 'active' : 'pending',
    },
    {
      number: 3,
      title: 'Tạo kế hoạch',
      detail: plan ? 'Đã lưu lần chạy' : busy ? 'Đang tính và lưu…' : blockedReason ? 'Cần hoàn tất thiết lập' : 'Sẵn sàng gửi yêu cầu',
      state: plan ? 'completed' : busy ? 'active' : !blockedReason ? 'active' : 'pending',
    },
  ]

  return <div className="f5-workflow">
    <aside className="f5-start-guide" aria-label="Cách lập kế hoạch tuần">
      <h2>Bạn muốn giao những lô nào trong tuần?</h2>
      <p>Chọn bộ dữ liệu và lô hàng → đặt mục tiêu, mức rủi ro → bấm lập kế hoạch. Hệ thống sẽ chọn xe tải hoặc chuyến sà lan cho từng lô, kiểm tra ràng buộc và lưu kết quả để bạn mở lại.</p>
      <p className="field-hint">Hiện dùng bộ dữ liệu nghiên cứu đã nhập. Lô tự thêm ở mục Lô hàng chưa tự đưa vào bộ tối ưu này. Bạn không cần tính hòa vốn trước và không cần tự chọn chuyến sà lan ở bước này.</p>
    </aside>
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
          title="1. Chọn hàng cần giao"
          description="Chọn bộ dữ liệu trước, sau đó đánh dấu lô cần lập kế hoạch. Khi đổi bộ dữ liệu, toàn bộ lô trong bộ mới được chọn sẵn."
          headerRight={
            <div className="catalog-actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={busy || reading}
                onClick={() => { invalidate(); setSelected(previous => Array.from(new Set([...previous, ...visibleLots.map(s => s.id)]))) }}
              >
                Chọn các lô đang hiển thị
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
          <label className="form-field f5-scenario-picker">
            <span>Bộ dữ liệu nghiên cứu</span>
            <select aria-label="Kịch bản nghiên cứu" className="field-select" value={scenarioId} disabled={busy || reading} onChange={e => { changeScenario(e.target.value); setLotSearch(''); setOriginFilter('all') }}>
              {(['LOW', 'MEDIUM', 'HIGH'] as const).map(tier => (
                <optgroup key={tier} label={demandLabels[tier]}>
                  {visibleScenarios.filter(s => s.demandTier === tier).map(s => (
                    <option key={s.id} value={s.id}>{demandLabels[s.demandTier]} · {s.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'} · {s.shipments.length} lô · {s.id.split('_').at(-1)} · {s.admission.status === 'ADMITTED' ? 'Đã qua kiểm tra đầu vào' : 'Có vướng mắc đầu vào'}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <span className="field-hint">Tuần bắt đầu {formatDateTimeVn(scenario.weekStart)} · Giờ Việt Nam. Mỗi bộ chứa lô, lịch chuyến và giả định riêng; không ghép lô từ các bộ khác nhau.</span>
          </label>
          <p className="field-hint">1 container 20ft = 1 TEU; 1 container 40ft = 2 TEU. Số lô không phải số xe.</p>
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
              {!visibleLots.length && <p role="status">Không có lô khớp bộ lọc. Xóa từ khóa hoặc chọn tất cả KCN để xem lại.</p>}
            </div>
            <p className="field-hint">Đang hiển thị {visibleLots.length}/{scenario.shipments.length} lô. Bộ lọc không tự bỏ các lô đã chọn ở ngoài danh sách đang xem.</p>
          </div>
        </SectionCard>

        <SectionCard
          title="2. Chọn mục tiêu và mức rủi ro"
          description="Hệ thống chọn phương án vận chuyển cho các lô đã đánh dấu. Bạn quyết định ưu tiên và giới hạn cần giữ."
          headerRight={<StatusBadge tone={sourceRejected ? 'warning' : 'info'}>{sourceRejected ? 'Có vướng mắc đầu vào' : 'Đã qua kiểm tra đầu vào'}</StatusBadge>}
        >
          {error && <p role="alert" className="form-error-banner">{error}</p>}
          {access.canRead && !access.canWrite && (
            <StateNotice kind="empty" title="Chế độ chỉ đọc (synthetic)" description="Có thể chọn kịch bản và xem lô hàng; tạo/lưu kế hoạch đang bị khóa." />
          )}
          {savedId && error && <button type="button" className="btn btn--secondary" onClick={() => { setError(''); setReadAttempt(n => n + 1) }}>Thử tải lại kế hoạch</button>}
          <form className="catalog-form" onSubmit={e => { void submit(e) }}>
            <fieldset className="f5-fieldset" disabled={busy || reading}>
              <div className="catalog-form">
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
                    <span>Rủi ro lỡ tàu tối đa cho mỗi lô (%)</span>
                    <input aria-label="Giới hạn rủi ro (%)" aria-describedby="f5-risk-help" className="field-input" type="text" inputMode="decimal" value={beta} onChange={e => { invalidate(); setBeta(e.target.value) }} />
                    <span id="f5-risk-help" className="field-hint">Loại lựa chọn sà lan có xác suất lỡ tàu lớn hơn mức này. Giảm mức rủi ro sẽ thu hẹp lựa chọn; đây không phải tỷ lệ lô được phép giao trễ.</span>
                  </label>
                </div>

                <p className="f5-objective-help">{objectiveDescription}</p>

                {mode === 'balanced' && (
                  <label className="form-field">
                    <span>Giới hạn phát thải (kg CO₂e)</span>
                    <input className="field-input" type="number" min="0" step="1" value={epsilon} onChange={e => { invalidate(); setEpsilon(e.target.value) }} required />
                    <span className="field-hint">Áp dụng cho toàn bộ tập lô đã chọn. Giá trị điền sẵn lấy từ bộ dữ liệu nghiên cứu; khi đổi số lô, bạn cần xem lại giới hạn này.</span>
                  </label>
                )}
                {mode === 'green' && (
                  <label className="form-field">
                    <span>Ngân sách tăng so với chi phí thấp nhất (đồng)</span>
                    <input className="field-input" type="number" min="0" step="1" value={delta} onChange={e => { invalidate(); setDelta(e.target.value) }} required />
                    <span className="field-hint">Đây là số tiền được chi thêm, không phải tổng ngân sách. Nhập 0 nghĩa là không chấp nhận tăng chi phí để giảm phát thải. Giá trị điền sẵn lấy từ bộ dữ liệu.</span>
                  </label>
                )}

                <details className="integration-diagnostics">
                  <summary>Nâng cao: phạm vi chi phí và nguồn dữ liệu</summary>
                  <div className="integration-diagnostics__content">
                    <p>Admission ({scenario.admission.policyVersion}): <strong>{scenario.admission.status}</strong>{scenario.admission.reason ? ` — ${scenario.admission.reason}` : ''}. Không phải phê duyệt vận hành.</p>
                    <p>Mã bộ dữ liệu: {scenario.id}. Giới hạn số chuyến thuê và các điều kiện về lịch, sức chứa, tải trọng lấy từ bộ này; hệ thống kiểm tra lại khi chạy.</p>
                    <label className="form-field">
                      <span>Phạm vi chi phí</span>
                      <select className="field-select" value={costVariant} onChange={e => { invalidate(); setCostVariant(e.target.value) }}>
                        <option value="LEGACY">Hybrid gốc · giữ cấu hình hiện tại</option>
                        {scenario.tlc?.available && scenario.tlc.variants.map(v => <option key={v} value={v}>Tổng chi phí logistics thử nghiệm · {v}</option>)}
                      </select>
                    </label>
                    <p>{costVariant === 'LEGACY' ? 'Đang dùng các hệ số chi phí Hybrid gốc. Tổng tiền có thể khác phần Hòa vốn TLC vì phạm vi phí khác nhau; không so trực tiếp hai tổng này. Đối chứng toàn bộ xe tải chỉ hiện khi máy chủ cung cấp.' : 'Chi phí logistics theo giả định nghiên cứu. Chưa phải báo giá hay mức tiết kiệm vận hành đã xác minh.'}</p>
                    {!scenario.tlc?.available && <p>Tổng chi phí logistics chưa được nhận cho kịch bản này.</p>}
                  </div>
                </details>

                <div className="f5-review" aria-label="Kiểm tra trước khi tạo kế hoạch">
                  <h3>3. Kiểm tra và tạo kế hoạch</h3>
                  <p>{selected.length} lô · {containers} container · {teu} TEU · {mode === 'cheapest' ? 'Chi phí thấp nhất' : mode === 'balanced' ? 'Chi phí thấp nhất trong giới hạn phát thải' : 'Phát thải thấp nhất trong giới hạn chi phí'} · Rủi ro tối đa {beta || '—'}%.</p>
                  <p className="field-hint">Bấm nút sẽ gửi yêu cầu tối ưu và lưu lần chạy. Sau khi hoàn tất, xem lô đi xe tải, lô đi sà lan và trạng thái kiểm tra bên dưới. Nếu vô nghiệm, hệ thống lưu trạng thái nhưng không có phân bổ khả thi.</p>
                  {mode === 'balanced' && <p>Phát thải tối đa cho tập lô: {epsilon || 'Chưa nhập'} kg CO₂e.</p>}
                  {mode === 'green' && <p>Cho phép tăng chi phí tối đa: {delta || 'Chưa nhập'} đồng so với phương án chi phí thấp nhất.</p>}
                  <p>Phạm vi chi phí: {costVariant === 'LEGACY' ? 'Hybrid gốc' : `Logistics thử nghiệm · ${costVariant}`}.</p>
                  {blockedReason && <p id="f5-blocked-reason" role="status" className="f5-blocked-reason">{blockedReason}</p>}
                  {sourceRejected && <p className="field-hint">{scenario.admission.reason?.includes('gross') ? 'Bộ dữ liệu có vướng mắc ở kiểm tra tải trọng của mô hình gốc.' : 'Máy chủ ghi nhận vướng mắc đầu vào của bộ dữ liệu này.'} Lý do gốc được giữ trong phần Nâng cao; thay lựa chọn trên giao diện không tự phê duyệt dữ liệu.</p>}
                </div>

                <button className="btn btn--primary f5-primary-cta" type="submit" aria-describedby={blockedReason ? 'f5-blocked-reason' : undefined} disabled={!!blockedReason || busy}>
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
    {access.canRead && plan && (!savedId || plan.id === savedId) && <div ref={resultRef} tabIndex={-1}><F5TransportResults key={plan.id} plan={plan} /><button type="button" className="btn btn--secondary" disabled={!access.canWrite} onClick={() => { invalidate(); attempt.current = null }}>Chuẩn bị kế hoạch mới</button></div>}
  </div>
}
