import { useEffect, useMemo, useState } from 'react'
import {
  HybridAllocationEvidenceError,
  loadHybridAllocationEvidence,
  type HybridAllocationEvidence,
} from '../../data/hybridAllocationEvidence'
import {
  getHybridResearchPreview,
  HYBRID_MODES,
  type HybridMode,
  type HybridResearchPreview,
  type HybridScenarioPreview,
} from '../../data/hybridResearchPreview'
import { formatVndString } from '../../utils/formatters'
import {
  formatKgCo2e,
  formatSignedKgCo2e,
  formatSignedPercent,
  formatSignedVnd,
  getHybridComparisonHash,
  getHybridPlanningHash,
  getHybridResultsHash,
  HYBRID_MODE_META,
  parseHybridMode,
} from '../../utils/hybridResearch'
import { compareResearchScenarios } from '../../utils/whatIfResearchComparison'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { formatKgCo2ePerTeu, formatKgCo2eValue, formatTeu, formatVnd, formatVndPerTeu } from '../../utils/numberFormat'
import { getHashQueryParam } from '../../config/navigation'

type LoadState = { status: 'loading' } | { status: 'ready'; evidence: HybridAllocationEvidence } | { status: 'error'; message: string }

function getPreview(): HybridResearchPreview | null {
  try { return getHybridResearchPreview() } catch { return null }
}

function modeLabel(mode: HybridMode) { return HYBRID_MODE_META[mode].label }

type Selection = { a: string; modeA: HybridMode; b: string; modeB: HybridMode }

/**
 * Reads ?a=&modeA=&b=&modeB= from #/what-if. Unknown scenario ids or modes fall
 * back to the defaults instead of showing a scenario that is not in the preview.
 */
function initialSelection(preview: HybridResearchPreview | null): Selection {
  const hash = typeof window === 'undefined' ? '' : window.location.hash
  const known = (id: string | null) =>
    id && preview?.scenarios.some((row) => row.scenarioId === id) ? id : null
  const admitted = preview?.scenarios.filter((row) => row.admission.status === 'ADMITTED') ?? []
  const a = known(getHashQueryParam(hash, 'a')) ?? admitted[0]?.scenarioId ?? preview?.scenarios[0]?.scenarioId ?? ''
  const b =
    known(getHashQueryParam(hash, 'b')) ??
    admitted.find((row) => row.scenarioId !== a)?.scenarioId ??
    preview?.scenarios.find((row) => row.scenarioId !== a)?.scenarioId ??
    ''
  return {
    a,
    modeA: parseHybridMode(getHashQueryParam(hash, 'modeA')) ?? 'cheapest',
    b,
    modeB: parseHybridMode(getHashQueryParam(hash, 'modeB')) ?? 'cheapest',
  }
}

/** Keeps the chosen pair in the URL (other #/what-if params are preserved). */
function writeSelection(selection: Selection) {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#/what-if')) return
  const hash = window.location.hash
  const queryIndex = hash.indexOf('?')
  const params = new URLSearchParams(queryIndex < 0 ? '' : hash.slice(queryIndex + 1))
  params.set('a', selection.a)
  params.set('modeA', selection.modeA)
  params.set('b', selection.b)
  params.set('modeB', selection.modeB)
  window.history.replaceState(window.history.state, '', `#/what-if?${params.toString()}`)
}

function ScenarioSelect({
  label, preview, value, onChange,
}: { label: string; preview: HybridResearchPreview; value: string; onChange: (value: string) => void }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      <select className="field-select" value={value} onChange={(event) => onChange(event.target.value)}>
        {preview.scenarios.map((scenario) => (
          <option key={scenario.scenarioId} value={scenario.scenarioId}>
            {scenario.scenarioId} · {scenario.admission.status}{scenario.admission.status === 'REJECTED' ? ` · ${scenario.admission.reason}` : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

function ScenarioEvidence({ scenario, mode, evidence }: { scenario: HybridScenarioPreview; mode: HybridMode; evidence: HybridAllocationEvidence | null }) {
  if (scenario.admission.status === 'REJECTED') {
    return <div className="page-stack"><h3 className="hybrid-subheading">{scenario.scenarioId} · {modeLabel(mode)}</h3><StateNotice kind="error" title="REJECTED · Không có kết quả solver" description={`Lý do admission: ${scenario.admission.reason} (${scenario.admission.classification}). Không thay bằng BASE CONTROL hoặc kịch bản khác.`} /></div>
  }
  if (!evidence) return <StateNotice kind="loading" title={`${scenario.scenarioId} · Đang xác minh evidence`} description="Chỉ số sẽ hiển thị sau khi SHA-256 và đối soát F6 hợp lệ." />
  const allocation = evidence.scenarios.find((row) => row.scenarioId === scenario.scenarioId)
  const result = allocation?.modes[mode]
  if (!result) return <StateNotice kind="error" title="Không có bằng chứng hợp lệ cho mode đã chọn" description="Không thể hiển thị chỉ số hoặc tính chênh lệch cho phía này." />
  const road = result.assignments.filter((item) => item.option === 'ROAD').length
  const barge = result.assignments.length - road
  const opened = result.openedTrips.length
  const rows: [string, string][] = [
    ['Nhu cầu · điều kiện', `${scenario.demandTier} · ${scenario.season === 'dry' ? 'Mùa khô' : 'Mùa lũ'}`],
    ['Seed mô phỏng', String(scenario.seed)],
    ['Lô · container · TEU', `${scenario.shipmentCount} lô · ${scenario.containerCount} container · ${formatTeu(scenario.teu)}`],
    ['Trạng thái kịch bản', scenario.admission.status === 'ADMITTED' ? 'Được nhận (ADMITTED)' : 'Bị loại (REJECTED)'],
    ['Chi phí · /TEU', `${formatVnd(result.totalCostVnd)} · ${formatVndPerTeu(result.totalCostVnd, scenario.teu, '—')}`],
    ['CO₂e · /TEU', `${formatKgCo2eValue(result.totalCo2eKg)} · ${formatKgCo2ePerTeu(result.totalCo2eKg, scenario.teu, '—')}`],
    ['Xe tải / sà lan', `${road} / ${barge} lô`],
    ['Chuyến mở', String(opened)],
  ]
  return (
    <div className="page-stack">
      <h3 className="hybrid-subheading">{scenario.scenarioId} · {modeLabel(mode)}</h3>
      <div className="f4-result-badges"><StatusBadge tone="success">Bằng chứng mode đã đối soát</StatusBadge><StatusBadge tone="neutral">{modeLabel(mode)}</StatusBadge></div>
      <div className="table-wrap"><table className="data-table"><tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table></div>
      <p className="cell-secondary">Gói {scenario.provenance.packageId} · dữ liệu {scenario.provenance.dataStatus} · trạng thái registry {scenario.provenance.verificationStatus} · manifest SHA-256 {scenario.provenance.manifestSha256.slice(0, 12)}… · logistics_ready=false</p>
      <nav className="catalog-actions" aria-label={`Điều hướng ${scenario.scenarioId}`}>
        <a className="btn btn--secondary" href={getHybridPlanningHash(scenario.scenarioId)}>Kịch bản (F5)</a>
        <a className="btn btn--secondary" href={getHybridResultsHash(scenario.scenarioId, mode)}>Phân bổ chi tiết (F6)</a>
        <a className="btn btn--secondary" href={getHybridComparisonHash(scenario.scenarioId)}>So sánh 3 mode (F7)</a>
      </nav>
    </div>
  )
}

export function WhatIfResearchComparison({
  loadEvidence = loadHybridAllocationEvidence,
}: { loadEvidence?: (preview: HybridResearchPreview) => Promise<HybridAllocationEvidence> }) {
  const preview = useMemo(() => getPreview(), [])
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [selection, setSelection] = useState<Selection>(() => initialSelection(preview))
  const { a: scenarioAId, modeA, b: scenarioBId, modeB } = selection
  const select = (change: Partial<Selection>) => {
    const next = { ...selection, ...change }
    setSelection(next)
    writeSelection(next)
  }
  const setScenarioAId = (value: string) => select({ a: value })
  const setScenarioBId = (value: string) => select({ b: value })
  const setModeA = (value: HybridMode) => select({ modeA: value })
  const setModeB = (value: HybridMode) => select({ modeB: value })

  useEffect(() => {
    if (!preview) return
    let active = true
    loadEvidence(preview).then(
      (evidence) => active && setState({ status: 'ready', evidence }),
      (error: unknown) => active && setState({
        status: 'error',
        message: error instanceof HybridAllocationEvidenceError ? error.problems.join('; ') : String(error),
      }),
    )
    return () => { active = false }
  }, [preview, loadEvidence])

  if (!preview) return <SectionCard title="Đối chiếu kịch bản nghiên cứu"><StateNotice kind="error" title="Preview Hybrid không hợp lệ" description="Không tải được danh mục kịch bản nghiên cứu." /></SectionCard>
  const scenarioA = preview.scenarios.find((row) => row.scenarioId === scenarioAId)
  const scenarioB = preview.scenarios.find((row) => row.scenarioId === scenarioBId)
  const comparison = state.status === 'ready' && scenarioA && scenarioB
    ? compareResearchScenarios(preview, state.evidence, scenarioAId, modeA, scenarioBId, modeB)
    : null
  const canCompare = Boolean(comparison?.a.allocation && comparison.b.allocation)
  const costDelta = comparison?.costDeltaVnd ?? null
  const co2Delta = comparison?.co2eDeltaKg ?? null

  return (
    <SectionCard title="Đối chiếu kịch bản nghiên cứu" description="So sánh hai kịch bản và mode từ các phân bổ offline đã xác minh; không chạy lại bộ tối ưu.">
      <div className="page-stack">
        <div className="f4-warning-box hybrid-disclaimer" role="note">
          <div>
            <p className="f4-warning-box__title">Nghiên cứu offline · không phải dữ liệu Backend live</p>
            <p className="f4-warning-box__desc">Đây là phép so sánh các kịch bản đã được tối ưu hóa offline, không phải kết quả chạy What-if mới hoặc bằng chứng tác động nhân quả.</p>
            <p className="f4-warning-box__desc">F12 không gọi Hybrid HTTP hay tạo kế hoạch. Thực thi What-if thật vẫn chưa được hỗ trợ; các điều khiển What-if hiện có bên dưới tiếp tục bị khóa.</p>
          </div>
        </div>
        {preview.counts.total !== 30 || preview.counts.admitted !== 19 || preview.counts.rejected !== 11
          ? <StateNotice kind="error" title="Danh mục kịch bản không đúng số lượng đã ghim" description={`Preview hiện có ${preview.counts.total} kịch bản: ${preview.counts.admitted} ADMITTED / ${preview.counts.rejected} REJECTED.`} />
          : <p className="cell-secondary">Danh mục {preview.counts.total} kịch bản có thể chọn · {preview.counts.admitted} ADMITTED / {preview.counts.rejected} REJECTED · evidence F6 được xác minh trước khi hiển thị.</p>}
        {state.status === 'ready' && <p className="f5-status-box" role="status"><strong>Integrity F6 đạt:</strong> SHA-256 tệp khớp giá trị ghim · digest quyết định từng mode và đối soát preview khớp · artifact {state.evidence.artifactSha256.slice(0, 12)}…</p>}
        <div className="two-col-grid">
          <div className="page-stack">
            <ScenarioSelect label="Kịch bản A" preview={preview} value={scenarioAId} onChange={setScenarioAId} />
            <label className="form-field"><span>Mode A</span><select className="field-select" value={modeA} onChange={(event) => setModeA(event.target.value as HybridMode)}>{HYBRID_MODES.map((mode) => <option key={mode} value={mode}>{modeLabel(mode)}</option>)}</select></label>
            {scenarioA && <ScenarioEvidence scenario={scenarioA} mode={modeA} evidence={state.status === 'ready' ? state.evidence : null} />}
          </div>
          <div className="page-stack">
            <ScenarioSelect label="Kịch bản B" preview={preview} value={scenarioBId} onChange={setScenarioBId} />
            <label className="form-field"><span>Mode B</span><select className="field-select" value={modeB} onChange={(event) => setModeB(event.target.value as HybridMode)}>{HYBRID_MODES.map((mode) => <option key={mode} value={mode}>{modeLabel(mode)}</option>)}</select></label>
            {scenarioB && <ScenarioEvidence scenario={scenarioB} mode={modeB} evidence={state.status === 'ready' ? state.evidence : null} />}
          </div>
        </div>
        {state.status === 'loading' && <StateNotice kind="loading" title="Đang xác minh bằng chứng phân bổ" description="Kiểm tra SHA-256 ghim, digest quyết định và các phép đối soát F6." />}
        {state.status === 'error' && <StateNotice kind="error" title="Bằng chứng phân bổ không hợp lệ" description={`${state.message} Không có chỉ số thay thế hoặc kết quả BASE CONTROL.`} />}
        {comparison && !canCompare && <StateNotice kind="empty" title="Chưa thể tính chênh lệch" description={comparison.a.unavailableReason ?? comparison.b.unavailableReason ?? 'Cần bằng chứng hợp lệ cho cả hai kịch bản và mode đã chọn.'} />}
        {comparison && canCompare && (
          <SectionCard title="Chênh lệch B − A" description="Chênh lệch và phần trăm tính trực tiếp từ tổng trong bằng chứng đã xác minh; phần trăm lấy A làm mẫu số.">
            <div className="table-wrap"><table className="data-table"><thead><tr><th scope="col">Chỉ tiêu</th><th scope="col">Chênh lệch có dấu (B − A)</th><th scope="col">Chênh lệch tuyệt đối |B − A|</th><th scope="col">Tỷ lệ có dấu so với A</th></tr></thead><tbody>
              <tr><th scope="row">Tổng chi phí</th><td>{costDelta === null ? 'Không khả dụng' : formatSignedVnd(costDelta)}</td><td>{comparison.costAbsoluteDifferenceVnd === null ? 'Không khả dụng' : formatVndString(comparison.costAbsoluteDifferenceVnd)}</td><td>{comparison.costDeltaPercent === null ? 'Không khả dụng (A = 0 hoặc thiếu evidence)' : formatSignedPercent(comparison.costDeltaPercent)}</td></tr>
              <tr><th scope="row">Tổng CO₂e</th><td>{co2Delta === null ? 'Không khả dụng' : formatSignedKgCo2e(co2Delta)}</td><td>{comparison.co2eAbsoluteDifferenceKg === null ? 'Không khả dụng' : formatKgCo2e(comparison.co2eAbsoluteDifferenceKg)}</td><td>{comparison.co2eDeltaPercent === null ? 'Không khả dụng (A = 0 hoặc thiếu evidence)' : formatSignedPercent(comparison.co2eDeltaPercent)}</td></tr>
            </tbody></table></div>
            <p className="f5-status-box" role="status">{comparison.shipmentTotalsDiffer || comparison.teuTotalsDiffer
              ? `Khối lượng hai kịch bản khác nhau: số lô ${scenarioA?.shipmentCount} so với ${scenarioB?.shipmentCount}; TEU ${scenarioA?.teu} so với ${scenarioB?.teu}. Chỉ số /TEU được hiển thị để tham khảo, không loại bỏ khác biệt về cơ cấu.`
              : `Hai kịch bản có cùng số lô (${scenarioA?.shipmentCount}) và TEU (${scenarioA?.teu}).`}</p>
          </SectionCard>
        )}
      </div>
    </SectionCard>
  )
}
