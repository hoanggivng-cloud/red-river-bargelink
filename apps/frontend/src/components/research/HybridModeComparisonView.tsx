import { useMemo } from 'react'
import { navigateToHash } from '../../config/navigation'
import { getHybridResearchPreview, type HybridResearchPreview } from '../../data/hybridResearchPreview'
import {
  compareHybridModes,
  describeHybridTradeOff,
  formatKgCo2e,
  formatSignedKgCo2e,
  formatSignedPercent,
  formatSignedVnd,
  getHybridComparisonHash,
  getHybridPlanningHash,
  getHybridResultsHash,
  getWhatIfResearchHash,
  HYBRID_MODE_META,
  resolveHybridScenario,
  type HybridModeComparison,
} from '../../utils/hybridResearch'
import { formatVndString } from '../../utils/formatters'
import { KpiCard } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import {
  AdmissionBadge,
  HybridRejectedNotice,
  HybridResearchBadge,
  HybridResearchDisclaimer,
  HybridScenarioMeta,
} from './HybridResearchParts'

function MetricBars({
  comparison,
  metric,
  title,
}: {
  comparison: HybridModeComparison
  metric: 'cost' | 'co2e'
  title: string
}) {
  const values = comparison.rows.map((row) =>
    BigInt(metric === 'cost' ? row.evidence.totalCostVnd : row.evidence.totalCo2eKg),
  )
  const max = values.reduce((a, b) => (b > a ? b : a), 0n)
  return (
    <figure className="hybrid-bars">
      <figcaption>{title}</figcaption>
      {comparison.rows.map((row, index) => {
        const value = values[index]
        const width = max === 0n ? 0 : Number((value * 10000n) / max) / 100
        return (
          <div className="hybrid-bars__row" key={row.mode}>
            <span className="hybrid-bars__label">{row.label}</span>
            <span className="hybrid-bars__track" aria-hidden="true">
              <span className={`hybrid-bars__fill hybrid-bars__fill--${metric}`} style={{ width: `${width}%` }} />
            </span>
            <span className="hybrid-bars__value">
              {metric === 'cost' ? formatVndString(value.toString()) : formatKgCo2e(value.toString())}
            </span>
          </div>
        )
      })}
    </figure>
  )
}

function loadPreview(): HybridResearchPreview | null {
  try {
    return getHybridResearchPreview()
  } catch {
    return null
  }
}

export function HybridModeComparisonView({ requestedScenarioId }: { requestedScenarioId: string | null }) {
  const preview = useMemo(() => loadPreview(), [])
  if (!preview) {
    return <StateNotice kind="error" title="Bản xem trước Hybrid không hợp lệ" description="Không đọc được dữ liệu nghiên cứu đã kiểm chứng." />
  }
  const scenario = resolveHybridScenario(preview, requestedScenarioId)
  const comparison = scenario ? compareHybridModes(scenario) : null

  return (
    <div className="page-stack hybrid-comparison">
      <SectionCard
        title="So sánh 3 mode tối ưu · Hybrid"
        description="Chi phí thấp nhất, Cân bằng và Xanh nhất trên cùng một kịch bản Hybrid."
        headerRight={<HybridResearchBadge />}
      >
        <HybridResearchDisclaimer />
        <label className="form-field hybrid-select">
          <span>Kịch bản Hybrid</span>
          <select
            className="field-select"
            value={scenario?.scenarioId ?? ''}
            onChange={(event) => navigateToHash(getHybridComparisonHash(event.target.value || null))}
          >
            <option value="">-- Chọn kịch bản --</option>
            {preview.scenarios.map((row) => (
              <option key={row.scenarioId} value={row.scenarioId}>
                {row.scenarioId} · {row.admission.status}
              </option>
            ))}
          </select>
        </label>
        {requestedScenarioId && !scenario && (
          <StateNotice kind="error" title="Mã kịch bản không có trong bộ đã kiểm chứng" description="Chọn lại một trong 30 kịch bản." />
        )}
        {!requestedScenarioId && (
          <StateNotice kind="empty" title="Chưa chọn kịch bản" description="Chọn một kịch bản ADMITTED để so sánh các mode." />
        )}
      </SectionCard>

      {scenario && (
        <SectionCard
          title={`Kịch bản ${scenario.scenarioId}`}
          headerRight={<AdmissionBadge scenario={scenario} />}
        >
          <HybridScenarioMeta scenario={scenario} />
          <HybridRejectedNotice scenario={scenario} />
          <div className="hybrid-actions">
            <button type="button" className="btn btn--secondary" onClick={() => navigateToHash(getHybridPlanningHash(scenario.scenarioId))}>
              Mở trong Lập kế hoạch · Hybrid (F5)
            </button>
            {comparison && (
              <button type="button" className="btn btn--secondary" onClick={() => navigateToHash(getHybridResultsHash(scenario.scenarioId, 'cheapest'))}>
                Xem phân bổ chi tiết (F6)
              </button>
            )}
            {comparison && (
              <button type="button" className="btn btn--secondary" onClick={() => navigateToHash(getWhatIfResearchHash(scenario.scenarioId))}>
                Đối chiếu với kịch bản khác (F12)
              </button>
            )}
          </div>
        </SectionCard>
      )}

      {comparison && (
        <SectionCard title="Đánh đổi chi phí – phát thải" description="Mốc so sánh là mode Chi phí thấp nhất. Chênh lệch tính trực tiếp từ bằng chứng, không làm tròn trung gian.">
          <div className="kpi-grid hybrid-kpi-grid">
            {comparison.rows.map((row) => (
              <KpiCard
                key={row.mode}
                label={row.label}
                value={formatVndString(row.evidence.totalCostVnd)}
                hint={`${formatKgCo2e(row.evidence.totalCo2eKg)} · ${row.evidence.solveStatus}`}
                accent={row.mode === 'green' ? 'green' : row.mode === 'balanced' ? 'cyan' : 'navy'}
              />
            ))}
          </div>
          <div className="two-col-grid">
            <MetricBars comparison={comparison} metric="cost" title="Tổng chi phí (VND)" />
            <MetricBars comparison={comparison} metric="co2e" title="Phát thải (kgCO₂e)" />
          </div>
          <div className="table-wrap">
            <table className="data-table hybrid-delta-table">
              <thead>
                <tr>
                  <th scope="col">Mode</th>
                  <th scope="col">Định nghĩa</th>
                  <th scope="col" className="cell-num">Δ chi phí</th>
                  <th scope="col" className="cell-num">Δ chi phí %</th>
                  <th scope="col" className="cell-num">Δ CO₂e</th>
                  <th scope="col" className="cell-num">Δ CO₂e %</th>
                  <th scope="col" className="cell-num">Lô ROAD / sà lan</th>
                  <th scope="col">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {comparison.rows.map((row) => (
                  <tr key={row.mode}>
                    <th scope="row">{row.label}</th>
                    <td className="cell-secondary">{HYBRID_MODE_META[row.mode].definition}</td>
                    <td className="cell-num">{formatSignedVnd(row.costDeltaVnd)}</td>
                    <td className="cell-num">{formatSignedPercent(row.costDeltaPercent)}</td>
                    <td className="cell-num">{formatSignedKgCo2e(row.co2eDeltaKg)}</td>
                    <td className="cell-num">{formatSignedPercent(row.co2eDeltaPercent)}</td>
                    <td className="cell-num">{row.evidence.roadLots} / {row.evidence.bargeLots}</td>
                    <td>
                      {row.mode === 'cheapest'
                        ? 'Mốc so sánh'
                        : row.identicalToCheapest
                          ? 'Trùng lời giải chi phí thấp nhất'
                          : row.abatementVndPerKg
                            ? `${formatVndString(row.abatementVndPerKg)}/kgCO₂e giảm được`
                            : 'Khác lời giải, không giảm phát thải'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hybrid-note">{describeHybridTradeOff(comparison)}</p>
          <p className="hybrid-note">
            Chi phí thấp nhất: {comparison.lowestCostModes.map((mode) => HYBRID_MODE_META[mode].label).join(', ')} · Phát thải thấp nhất:{' '}
            {comparison.lowestCo2eModes.map((mode) => HYBRID_MODE_META[mode].label).join(', ')}.
          </p>
        </SectionCard>
      )}
    </div>
  )
}
