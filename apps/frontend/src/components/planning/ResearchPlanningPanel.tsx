import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createResearchPlan, listImportedScenarios, type ImportedScenario, type ResearchPlanRequest } from '../../api/researchPlanning'
import { formatApiError, isAbortError } from '../../api/client'
import { getPlanDetail } from '../../api/plans'
import { navigateToHash } from '../../config/navigation'
import type { ObjectiveMode, PlanDetailRecord } from '../../types/planning'
import { SectionCard } from '../ui/SectionCard'
import { formatDateTimeVn, formatVndString } from '../../utils/formatters'
import { ExperimentalCostComparison } from '../comparison/ExperimentalCostComparison'

export function ResearchPlanningPanel() {
  const [scenarios, setScenarios] = useState<ImportedScenario[]>([])
  const [scenarioId, setScenarioId] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [mode, setMode] = useState<ObjectiveMode>('cheapest')
  const [costVariant, setCostVariant] = useState('LEGACY')
  const [beta, setBeta] = useState('1000')
  const [epsilon, setEpsilon] = useState('')
  const [delta, setDelta] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState<PlanDetailRecord | null>(null)
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null)
  const scenario = scenarios.find((s) => s.id === scenarioId)

  useEffect(() => {
    const controller = new AbortController()
    listImportedScenarios(controller.signal).then((rows) => {
      if (controller.signal.aborted) return
      setScenarios(rows)
      const initial = rows.find((s) => s.id === 'HYB_MEDIUM_WET_R3') ?? rows[0]
      if (initial) {
        setScenarioId(initial.id); setSelected(initial.shipments.map((s) => s.id))
        setEpsilon(String(initial.parameters.epsilon_kgco2e)); setDelta(String(initial.parameters.delta_vnd))
      }
    }).catch((e: unknown) => {
      if (!isAbortError(e)) setError(formatApiError(e).message)
    }).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])

  function changeScenario(id: string) {
    setCostVariant('LEGACY')
    const row = scenarios.find((s) => s.id === id)
    setScenarioId(id); setSelected(row?.shipments.map((s) => s.id) ?? [])
    setEpsilon(String(row?.parameters.epsilon_kgco2e ?? ''))
    setDelta(String(row?.parameters.delta_vnd ?? '')); setPlan(null); setError('')
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const betaBps = Number(beta)
    const bound = Number(mode === 'balanced' ? epsilon : delta)
    if (!scenario || !selected.length || !Number.isInteger(betaBps) || betaBps < 0 || betaBps > 10000 ||
      (mode !== 'cheapest' && (!Number.isSafeInteger(bound) || bound < 0 || !(mode === 'balanced' ? epsilon : delta).trim()))) {
      setError('Chọn lô và nhập tham số hợp lệ; β từ 0 đến 10000 bps.'); return
    }
    const body = { scenarioId, shipmentIds: [...selected].sort(), mode, betaBps,
      ...(costVariant !== 'LEGACY' ? { costModelId: 'tlc-alignment-experimental-v1-2026-12-14' as const, costVariant } : {}),
      ...(mode === 'balanced' ? { epsilonKgco2e: bound } : {}),
      ...(mode === 'green' ? { deltaVnd: bound } : {}) }
    const fingerprint = JSON.stringify(body)
    if (attempt.current?.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() }
    const request: ResearchPlanRequest = { ...body, idempotencyKey: attempt.current!.key }
    setBusy(true); setError(''); setPlan(null)
    try {
      let detail = await createResearchPlan(request)
      // Reload a still-running idempotent request without starting a second solve.
      for (let i = 0; ['queued', 'running'].includes(detail.status) && i < 45; i++) {
        await new Promise((resolve) => window.setTimeout(resolve, 1500))
        detail = await getPlanDetail(detail.id)
      }
      setPlan(detail)
    } catch (e: unknown) { setError(formatApiError(e).message) }
    finally { setBusy(false) }
  }

  const lots = scenario?.shipments.filter((s) => selected.includes(s.id)) ?? []
  const containers = lots.reduce((sum, s) => sum + s.containers20ft + s.containers40ft, 0)
  const teu = lots.reduce((sum, s) => sum + s.containers20ft + 2 * s.containers40ft, 0)
  return <SectionCard title="Lập kế hoạch từ lô trong Backend" description="Chạy solver qua NestJS và lưu kết quả vào DB. Bộ Hybrid là nghiên cứu bán giả lập, chưa được duyệt vận hành; lịch chuyến là giả định.">
    {loading && <p role="status">Đang tải kịch bản đã nhập…</p>}
    {error && <p role="alert" className="form-error-banner">{error}</p>}
    {!loading && scenarios.length === 0 && <p>Chưa có kịch bản nghiên cứu đã nhập hoặc chức năng chưa bật.</p>}
    {scenario && <form onSubmit={(e) => { void submit(e) }}>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, minWidth: 0 }}>
        <div className="form-grid-2">
          <label className="form-field">Phạm vi chi phí
            <select className="field-select" value={costVariant} onChange={(e) => { setCostVariant(e.target.value); setPlan(null) }}>
              <option value="LEGACY">Hybrid gốc · bảo toàn luồng hiện tại</option>
              {scenario?.tlc?.available && scenario.tlc.variants.map((v) => <option key={v} value={v}>TLC thử nghiệm · {v}</option>)}
            </select>
          </label>
          <label className="form-field">Kịch bản đã nhập
            <select className="field-select" value={scenarioId} onChange={(e) => changeScenario(e.target.value)}>
              {scenarios.map((s) => <option key={s.id} value={s.id}>{s.id} · {s.shipments.length} lô</option>)}
            </select>
          </label>
          <label className="form-field">Mục tiêu
            <select className="field-select" value={mode} onChange={(e) => { setMode(e.target.value as ObjectiveMode); setPlan(null) }}>
              <option value="cheapest">Rẻ nhất</option><option value="balanced">Cân bằng</option><option value="green">Xanh nhất</option>
            </select>
          </label>
          <label className="form-field">β (bps; 1000 = 10%)
            <input className="field-input" type="number" min="0" max="10000" step="1" value={beta} onChange={(e) => { setBeta(e.target.value); setPlan(null) }} />
          </label>
          {mode === 'balanced' && <label className="form-field">Giới hạn CO₂e (kg)
            <input className="field-input" type="number" min="0" step="1" value={epsilon} onChange={(e) => { setEpsilon(e.target.value); setPlan(null) }} required />
          </label>}
          {mode === 'green' && <label className="form-field">Ngân sách tăng so với rẻ nhất (VND)
            <input className="field-input" type="number" min="0" step="1" value={delta} onChange={(e) => { setDelta(e.target.value); setPlan(null) }} required />
          </label>}
        </div>
        {!scenario.tlc?.available && <p>TLC chưa được nhận: {scenario.tlc?.reason ?? 'Chưa xác minh registry/version của kịch bản'}. Luồng Hybrid gốc vẫn giữ nguyên admission.</p>}
        <p><strong>{selected.length} lô · {containers} container · {teu} TEU</strong> · {scenario.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'} · Dữ liệu giả lập · Chỉ nghiên cứu</p>
        <button type="button" className="btn btn--secondary" onClick={() => { setSelected(scenario.shipments.map((s) => s.id)); setPlan(null) }}>Chọn tất cả</button>{' '}
        <button type="button" className="btn btn--secondary" onClick={() => { setSelected([]); setPlan(null) }}>Bỏ chọn</button>
        <div className="table-responsive" style={{ overflowX: 'auto', maxHeight: 420, marginTop: 12 }}>
          <table className="data-table"><thead><tr><th>Chọn</th><th>Lô</th><th>KCN</th><th>20ft</th><th>40ft</th><th>Cut-off</th></tr></thead>
            <tbody>{scenario.shipments.map((s) => <tr key={s.id}>
              <td><input type="checkbox" aria-label={`Chọn ${s.referenceCode}`} checked={selected.includes(s.id)} onChange={(e) => {
                setSelected((previous) => e.target.checked ? [...previous, s.id] : previous.filter((id) => id !== s.id)); setPlan(null)
              }} /></td>
              <td>{s.referenceCode}</td><td>{s.origin}</td><td>{s.containers20ft}</td><td>{s.containers40ft}</td><td>{formatDateTimeVn(s.cutoffAt)}</td>
            </tr>)}</tbody></table>
        </div>
        <button className="btn btn--primary" type="submit" disabled={!selected.length || busy} style={{ marginTop: 12 }}>
          {busy ? 'Đang tối ưu và lưu…' : 'Tối ưu và lưu kế hoạch nghiên cứu'}
        </button>
      </fieldset>
    </form>}
    {plan && <div role="status" style={{ marginTop: 16 }}>
      {plan.inputSnapshot.costAlignment != null && <><ExperimentalCostComparison planId={plan.id} /><button type="button" className="btn btn--secondary" onClick={() => navigateToHash(`#/comparison?planId=${encodeURIComponent(plan.id)}&source=api&view=tlc`)}>Mở F7 TLC thử nghiệm</button></>}
      <p>Kế hoạch <strong>{plan.status}</strong> · {plan.assignments.length} phân bổ · {plan.totalCostVnd ? formatVndString(plan.totalCostVnd) : 'Chưa có chi phí'} · {plan.totalCo2eKg ?? '—'} kgCO₂e</p>
      <button className="btn btn--primary" onClick={() => navigateToHash(`#/results?planId=${encodeURIComponent(plan.id)}&source=api`)}>Mở kết quả đã lưu</button>
      {' '}<button className="btn btn--secondary" onClick={() => { attempt.current = null; setPlan(null) }}>Chuẩn bị lần chạy mới</button>
    </div>}
  </SectionCard>
}
