import { useState } from 'react'
import type { F7ComparisonBundle } from '../../types/comparison'
import { DOMAIN_DATA_STATUS_LABELS, OBJECTIVE_MODE_META, type F6PlanResultBundle } from '../../types/planning'
import { formatCo2eDifference, formatCo2eKg, parseDecimalMetric } from '../../utils/comparisonHelpers'
import { formatDateTimeVn, formatVndString, isoToDatetimeLocalVn } from '../../utils/formatters'
import { readGreenPlan, selectEmissionsWindows, type EmissionsWindow } from '../../utils/greenDashboard'
import { KpiCard, type KpiAccent } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { ModalSplitTrack, SingleMetricColumnChart } from './ComparisonCharts'

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const tickNumber = new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 3 })
const noData = 'Chưa có dữ liệu'

type GreenPlan = NonNullable<ReturnType<typeof readGreenPlan>>

export function GreenEmissionsByWindow({ windows, scope }: {
  windows: readonly EmissionsWindow[]
  scope: Pick<EmissionsWindow, 'dataOrigin' | 'domainDataStatus'>
}) {
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const result = selectEmissionsWindows(windows, scope, { fromDate, toDate })
  const items = result.windows.map((window) => ({
    alt: {
      key: window.planId,
      label: `${formatDateTimeVn(window.windowStart)} → ${formatDateTimeVn(window.windowEnd)}`,
      shortLabel: isoToDatetimeLocalVn(window.windowStart).slice(0, 10).split('-').reverse().join('/'),
      accentColor: 'var(--accent-primary)',
      availability: 'available' as const,
      availabilityReason: null,
    },
    numericValue: parseDecimalMetric(window.co2eKg),
    displayValue: formatCo2eKg(window.co2eKg),
    subValue: '',
  }))
  const knownCount = items.filter(({ numericValue }) => numericValue !== null).length

  return (
    <SectionCard title="CO₂e theo tuần" description="Ngày lọc theo giờ Việt Nam. Chỉ hiện cửa sổ kế hoạch nằm trọn trong khoảng chọn.">
      <div className="page-stack">
        <div className="form-skeleton__row">
          <label className="form-field">
            <span>Từ ngày</span>
            <input className="field-input" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          </label>
          <label className="form-field">
            <span>Đến ngày</span>
            <input className="field-input" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </label>
        </div>
        {result.invalidRange ? (
          <StateNotice kind="error" title="Khoảng ngày chưa hợp lệ" description="Từ ngày phải sớm hơn hoặc bằng Đến ngày." />
        ) : (
          <>
            {result.conflicts && (
              <StateNotice kind="error" title="Cửa sổ kế hoạch bị trùng hoặc chồng lấn" description="Chờ dữ liệu tuần đã xác nhận để chọn đúng phạm vi báo cáo." />
            )}
            <SingleMetricColumnChart
              title="Tổng CO₂e của cửa sổ kế hoạch"
              subtitle={knownCount === 1 ? 'Có một cửa sổ có số liệu. Chưa đủ dữ liệu đánh giá xu hướng.' : 'Mỗi cột thể hiện một cửa sổ từ cùng nguồn.'}
              unitLabel="kgCO₂e"
              items={items}
              emptyDescription="Khoảng ngày đang chọn chưa có cửa sổ kế hoạch với tổng CO₂e hợp lệ."
            />
            {items.length === 1 && <p className="cell-secondary">{items[0].alt.label} · Asia/Ho_Chi_Minh</p>}
          </>
        )}
      </div>
    </SectionCard>
  )
}

function CostEmissionsPoint({ result, comparison }: { result: GreenPlan; comparison: F7ComparisonBundle }) {
  const [pointActive, setPointActive] = useState(false)
  const { point } = result
  const epsilon = parseDecimalMetric(comparison.emissionLimitKg) === null ? noData : formatCo2eKg(comparison.emissionLimitKg)
  const objective = OBJECTIVE_MODE_META[comparison.objectiveMode].shortLabel
  const solver = comparison.solverStatus ?? noData

  return (
    <SectionCard title="Chi phí – CO₂e" headerRight={<StatusBadge tone="warning">Chờ bộ nghiệm ε của TV1</StatusBadge>}>
      {point ? (() => {
        const xMax = point.cost > 0 ? point.cost * 1.2 : 1_000_000
        const yMax = point.co2e > 0 ? point.co2e * 1.2 : 1
        const cx = 70 + (point.cost / xMax) * 366
        const cy = 180 - (point.co2e / yMax) * 150
        const tooltip = `${objective} · ε ${epsilon} · ${formatVndString(point.totalCostVnd)} · ${formatCo2eKg(point.co2eKg)} · ${solver}`
        return (
          <div className="f7-chart-card f7-chart-card--flat">
            <div className="f7-chart-canvas-wrap">
              <div className="f7-svg-wrap">
                <svg viewBox="0 0 460 228" className="f7-chart-svg" role="img" aria-label="Một nghiệm kế hoạch trên trục chi phí và CO₂e">
                  <text x="70" y="18" fontSize="11" fontWeight="500" fill="#64748b">Phát thải (kgCO₂e)</text>
                  {[0, 0.5, 1].map((fraction) => {
                    const y = 180 - 150 * fraction
                    const x = 70 + 366 * fraction
                    return (
                      <g key={fraction} fontSize="11" fill="#7c8b9e">
                        <line
                          x1="70"
                          x2="436"
                          y1={y}
                          y2={y}
                          stroke="#edf2f7"
                          strokeDasharray={fraction === 0 ? undefined : '3 4'}
                        />
                        <text x="63" y={y + 4} textAnchor="end">{tickNumber.format(yMax * fraction)}</text>
                        <text x={x} y="198" textAnchor="middle">{tickNumber.format((xMax * fraction) / 1_000_000)}</text>
                      </g>
                    )
                  })}
                  <line x1="70" x2="70" y1="30" y2="180" stroke="#e2e8f0" />
                  <text x="436" y="218" textAnchor="end" fontSize="11" fontWeight="500" fill="#64748b">Chi phí vận tải (triệu VND)</text>
                  <circle cx={cx} cy={cy} r="13" fill="rgba(13, 148, 136, 0.14)" />
                  <circle
                    cx={cx}
                    cy={cy}
                    r="6.5"
                    fill="#0d9488"
                    stroke="#ffffff"
                    strokeWidth="2"
                    tabIndex={0}
                    className="f7-bar-group"
                    aria-label={tooltip}
                    onMouseEnter={() => setPointActive(true)}
                    onMouseLeave={() => setPointActive(false)}
                    onFocus={() => setPointActive(true)}
                    onBlur={() => setPointActive(false)}
                    onClick={() => setPointActive((v) => !v)}
                  >
                    <title>{tooltip}</title>
                  </circle>
                </svg>
              </div>
              {pointActive && (
                <div className="analytics-tooltip" role="status">
                  <div className="analytics-tooltip__title">Nghiệm kế hoạch hiện tại</div>
                  <div className="analytics-tooltip__value">{tooltip}</div>
                </div>
              )}
            </div>
            <p className="cell-secondary">Một nghiệm hiện có. Chưa đủ nghiệm cùng snapshot để xác định đường đánh đổi hoặc biên Pareto.</p>
          </div>
        )
      })() : (
        <StateNotice
          kind="empty"
          title={comparison.optimal.availability === 'infeasible' ? 'Kế hoạch chưa có nghiệm khả thi' : 'Chưa có điểm chi phí – CO₂e đủ dữ liệu'}
          description={comparison.optimal.availabilityReason ?? 'Cần một nghiệm có cả tổng chi phí và tổng phát thải hợp lệ.'}
        />
      )}
    </SectionCard>
  )
}

export function GreenLogisticsDashboard({ plan, comparison }: { plan: F6PlanResultBundle; comparison: F7ComparisonBundle }) {
  const result = readGreenPlan(plan, comparison)
  if (!result) {
    return <StateNotice kind="error" title="Chưa đối chiếu được chỉ tiêu xanh" description="Kiểm tra kế hoạch, nguồn dữ liệu và evidence trước khi đọc Dashboard." />
  }
  const { split } = result
  const research = plan.researchSummary

  return (
    <div className="page-stack">
      <div className="kpi-grid" aria-label="KPI phát thải">
        {([
          {
            label: 'Tổng phát thải',
            value: formatCo2eKg(result.co2eKg),
            accent: 'green',
          },
          {
            label: 'Tổng TEU',
            value: result.totalTeu === null ? noData : `${number.format(result.totalTeu)} TEU`,
            accent: 'cyan',
          },
          {
            label: 'Cường độ phát thải',
            value: result.intensity === null ? noData : `${number.format(result.intensity)} kgCO₂e/TEU`,
            accent: 'teal',
          },
          {
            label: 'Chi phí vận tải',
            value: result.totalCostVnd === null ? noData : formatVndString(result.totalCostVnd),
            accent: 'amber',
          },
        ] as Array<{ label: string; value: string; accent: KpiAccent }>).map((item) => (
          <KpiCard
            key={item.label}
            label={item.label}
            value={item.value}
            accent={item.accent}
          />
        ))}
      </div>

      <GreenEmissionsByWindow windows={[result.window]} scope={result.window} />

      <SectionCard title="Cơ cấu vận tải theo TEU" description="Đa phương thức gồm các lô có chặng sà lan trong hành trình.">
        {split ? (
          <div className="f7-stacked-list">
            <ModalSplitTrack
              roadPct={100 - split.sharePercent}
              bargePct={split.sharePercent}
              roadValue={split.roadTeu}
              multimodalValue={split.multimodalTeu}
              unitLabel="TEU"
            />
            <div className="f7-stacked-legend">
              <span><span className="f7-swatch f7-swatch--barge" /> Đa phương thức {split.multimodalTeu} TEU ({number.format(split.sharePercent)}%)</span>
              <span><span className="f7-swatch f7-swatch--road" /> Xe tải thẳng {split.roadTeu} TEU ({number.format(100 - split.sharePercent)}%)</span>
            </div>
          </div>
        ) : (
          <StateNotice kind="empty" title="Chưa có cơ cấu TEU hợp lệ" description="Cần phân bổ đủ TEU theo phương thức và tổng TEU lớn hơn 0." />
        )}
      </SectionCard>

      <CostEmissionsPoint result={result} comparison={comparison} />

      <SectionCard title="Chi tiết và nguồn dữ liệu">
        <div className="page-stack">
          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                <tr><th scope="row">Plan ID</th><td className="cell-mono">{plan.planId}</td></tr>
                <tr><th scope="row">Nguồn</th><td>{comparison.optimal.sourceLabel} · {DOMAIN_DATA_STATUS_LABELS[plan.domainDataStatus]}</td></tr>
                <tr><th scope="row">Cửa sổ kế hoạch</th><td>{formatDateTimeVn(plan.windowStart)} → {formatDateTimeVn(plan.windowEnd)} (Asia/Ho_Chi_Minh)</td></tr>
                <tr><th scope="row">Số lô / container</th><td>{comparison.shipmentCount ?? noData} lô · {comparison.containerCount ?? noData} container</td></tr>
                <tr><th scope="row">CO₂e so với All-Truck</th><td>{formatCo2eDifference(comparison.co2eVsAllTruck)}</td></tr>
                <tr><th scope="row">CO₂e so với Heuristic</th><td>{formatCo2eDifference(comparison.co2eVsHeuristic)}</td></tr>
                {research && (
                  <tr><th scope="row">Evidence TV1</th><td>{research.scenarioId} · {research.decisionId} · logistics_ready={String(research.logisticsReady)} · Validator {research.validatorViolationsCount} vi phạm</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {research && <p className="cell-secondary">Evidence {research.artifacts.map(({ fileName }) => fileName).join(', ')}.</p>}
          {plan.dataOrigin === 'real_read_api' && <p className="cell-secondary">Chỉ tiêu kế hoạch đọc từ NestJS. API chuỗi tuần và bộ nghiệm F11 đang chờ bàn giao.</p>}
        </div>
      </SectionCard>
    </div>
  )
}
