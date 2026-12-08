import { useState } from 'react'
import type {
  F7AlternativeSummary,
  F7ComparisonBundle,
  F7ModalSplitDenominator,
} from '../../types/comparison'
import { formatVndString } from '../../utils/formatters'
import {
  formatCo2eKg,
  formatCo2eTonnesFromKg,
  formatSharePercent,
  getModalSplitSlice,
  parseDecimalMetric,
} from '../../utils/comparisonHelpers'
import { StateNotice } from '../ui/StateNotice'

type ComparisonChartsProps = {
  bundle: F7ComparisonBundle
}

type BarDatum = {
  alt: Pick<F7AlternativeSummary, 'label' | 'shortLabel' | 'accentColor' | 'availability' | 'availabilityReason'> & { key: string }
  numericValue: number | null
  displayValue: string
  subValue: string
}

const DENOMINATOR_OPTIONS: ReadonlyArray<{
  key: F7ModalSplitDenominator
  label: string
}> = [
  { key: 'teu', label: 'Theo TEU' },
  { key: 'shipments', label: 'Theo số lô' },
  { key: 'containers', label: 'Theo số container' },
]

export function SingleMetricColumnChart({
  title,
  subtitle,
  unitLabel,
  items,
  emptyDescription = 'Không vẽ cột giá trị bằng 0 cho các phương án vô nghiệm hoặc thiếu dữ liệu đối chứng.',
}: {
  title: string
  subtitle: string
  unitLabel: string
  items: BarDatum[]
  emptyDescription?: string
}) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null)
  const validValues = items
    .map((item) => item.numericValue)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0)
  const maxVal = validValues.length > 0 ? Math.max(...validValues) : 0

  const svgWidth = Math.max(460, 74 + items.length * 105)
  const svgHeight = 230
  const padLeft = 58
  const padRight = 16
  const padTop = 34
  const padBottom = 46
  const plotWidth = svgWidth - padLeft - padRight
  const plotHeight = svgHeight - padTop - padBottom
  const slotWidth = plotWidth / items.length
  const barWidth = Math.min(64, slotWidth * 0.5)

  const activeHover = items.find((i) => i.alt.key === hoveredKey) ?? null

  return (
    <div className="f7-chart-card">
      <div className="f7-chart-card__head">
        <div>
          <h3 className="f7-chart-card__title">{title}</h3>
          <p className="f7-chart-card__sub">{subtitle}</p>
        </div>
        <span className="f7-chart-unit-pill">{unitLabel}</span>
      </div>

      {validValues.length === 0 ? (
        <StateNotice
          kind="empty"
          title={`Chưa có số liệu ${unitLabel} hợp lệ`}
          description={emptyDescription}
        />
      ) : (
        <>
          <div className="f7-svg-wrap">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="f7-chart-svg"
              style={items.length > 4 ? { minWidth: svgWidth } : undefined}
              role="img"
              aria-label={`${title} (${unitLabel})`}
            >
              {(maxVal > 0 ? [0, 0.25, 0.5, 0.75, 1] : [0]).map((ratio) => {
                const y = padTop + plotHeight * (1 - ratio)
                const tickVal = maxVal > 0 ? maxVal * ratio : 0
                const tickText =
                  tickVal >= 1_000_000
                    ? `${(tickVal / 1_000_000).toFixed(1)}M`
                    : tickVal >= 1_000
                      ? `${Math.round(tickVal / 1_000)}k`
                      : String(Math.round(tickVal))
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray={ratio === 0 ? undefined : '3 4'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="10"
                      fill="#64748b"
                    >
                      {tickText}
                    </text>
                  </g>
                )
              })}

              {items.map((item, idx) => {
                const centerX = padLeft + slotWidth * idx + slotWidth / 2
                const x = centerX - barWidth / 2
                const value = item.alt.availability === 'available' ? item.numericValue : null
                const isAvail = value !== null
                const barH = value !== null && maxVal > 0 ? value / maxVal * plotHeight : 0
                const y = padTop + plotHeight - barH

                return (
                  <g
                    key={item.alt.key}
                    className="f7-bar-group"
                    onMouseEnter={() => setHoveredKey(item.alt.key)}
                    onMouseLeave={() => setHoveredKey(null)}
                  >
                    <title>
                      {`${item.alt.label}: ${item.displayValue}${item.subValue ? ` (${item.subValue})` : ''}`}
                    </title>
                    {isAvail ? (
                      <>
                        {barH > 0 && <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={barH}
                          rx={5}
                          fill={item.alt.accentColor}
                          opacity={hoveredKey === item.alt.key ? 1 : 0.9}
                        />}
                        <text
                          x={centerX}
                          y={Math.max(14, y - 6)}
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="700"
                          fill="#0f172a"
                        >
                          {item.displayValue}
                        </text>
                      </>
                    ) : (
                        <text
                          x={centerX}
                          y={padTop + plotHeight - 15}
                          textAnchor="middle"
                          fontSize="9.5"
                          fill="#64748b"
                        >
                          {item.displayValue}
                        </text>
                    )}
                    <text
                      x={centerX}
                      y={padTop + plotHeight + 18}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill="#1e293b"
                    >
                      {item.alt.shortLabel}
                    </text>
                    {item.subValue && isAvail && (
                      <text
                        x={centerX}
                        y={padTop + plotHeight + 33}
                        textAnchor="middle"
                        fontSize="9.5"
                        fill="#64748b"
                      >
                        {item.subValue}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>
          <div className="f7-chart-tooltip-bar" role="status">
            {activeHover ? (
              <span>
                <strong>{activeHover.alt.label}:</strong>{' '}
                {activeHover.displayValue}
                {activeHover.subValue ? ` · ${activeHover.subValue}` : ''}
                {activeHover.alt.availabilityReason
                  ? ` (${activeHover.alt.availabilityReason})`
                  : ''}
              </span>
            ) : (
              <span className="cell-secondary">
                Di chuột vào từng cột để xem giá trị đầy đủ theo đơn vị{' '}
                {unitLabel}.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function ModalSplitTrack({ roadPct, bargePct, roadValue, multimodalValue, unitLabel }: {
  roadPct: number
  bargePct: number
  roadValue: number | null
  multimodalValue: number | null
  unitLabel: string
}) {
  return (
    <div className="f7-stacked-track">
      {bargePct > 0 && (
        <div
          className="f7-stacked-seg f7-stacked-seg--barge"
          style={{ width: `${bargePct}%` }}
          title={`Đa phương thức: ${multimodalValue} ${unitLabel}`}
        >
          {bargePct >= 14 ? `${Math.round(bargePct)}%` : ''}
        </div>
      )}
      {roadPct > 0 && (
        <div
          className="f7-stacked-seg f7-stacked-seg--road"
          style={{ width: `${roadPct}%` }}
          title={`Xe tải trực tiếp: ${roadValue} ${unitLabel}`}
        >
          {roadPct >= 14 ? `${Math.round(roadPct)}%` : ''}
        </div>
      )}
      {bargePct === 0 && roadPct === 0 && <div className="f7-stacked-empty">Chưa có phân bổ</div>}
    </div>
  )
}

export function ComparisonCharts({ bundle }: ComparisonChartsProps) {
  const [denominator, setDenominator] = useState<F7ModalSplitDenominator>('teu')
  const alternatives = [bundle.optimal, bundle.allTruck, bundle.heuristic]

  const costData: BarDatum[] = alternatives.map((alt) => {
    const val = parseDecimalMetric(alt.totalCostVnd)
    return {
      alt,
      numericValue: alt.availability === 'available' ? val : null,
      displayValue:
        alt.availability === 'available' && alt.totalCostVnd !== null
          ? formatVndString(alt.totalCostVnd)
          : alt.availability === 'infeasible'
            ? 'Không khả thi'
            : 'Chưa có dữ liệu',
      subValue: '',
    }
  })

  const co2Data: BarDatum[] = alternatives.map((alt) => {
    const val = parseDecimalMetric(alt.totalCo2eKg)
    return {
      alt,
      numericValue: alt.availability === 'available' ? val : null,
      displayValue:
        alt.availability === 'available' && alt.totalCo2eKg !== null
          ? formatCo2eKg(alt.totalCo2eKg)
          : alt.availability === 'infeasible'
            ? 'Không khả thi'
            : 'Chưa có dữ liệu',
      subValue:
        alt.availability === 'available' && alt.totalCo2eKg !== null
          ? formatCo2eTonnesFromKg(alt.totalCo2eKg)
          : '',
    }
  })

  const splitRows = alternatives.map((alt) => ({
    alt,
    slice: getModalSplitSlice(alt, denominator),
  }))

  const hasAnyModalSplit = splitRows.some(
    (r) =>
      r.alt.availability === 'available' &&
      r.slice.totalValue !== null &&
      r.slice.totalValue > 0 &&
      r.slice.roadValue !== null &&
      r.slice.multimodalValue !== null,
  )

  const hasContractTimeOrRisk = alternatives.some(
    (a) => a.aggregateTransitHours !== null || a.aggregateMissRisk !== null,
  )

  return (
    <div className="page-stack">
      <div className="f7-charts-two-col">
        <SingleMetricColumnChart
          title="Biểu đồ 1 — Tổng chi phí kế hoạch"
          subtitle="Đối chiếu chi phí kế hoạch trên cùng tập lô hàng (không nội suy chi phí thiếu)."
          unitLabel="VND"
          items={costData}
        />

        <SingleMetricColumnChart
          title="Biểu đồ 2 — Tổng phát thải CO₂e"
          subtitle="Phát thải theo kết quả nguồn, hiển thị bằng kgCO₂e và tCO₂e."
          unitLabel="kgCO₂e"
          items={co2Data}
        />
      </div>

      <div className="f7-chart-card">
        <div className="f7-chart-card__head">
          <div>
            <h3 className="f7-chart-card__title">
              Biểu đồ 3 — Cơ cấu phân bổ phương thức vận tải (ROAD vs MULTIMODAL)
            </h3>
            <p className="f7-chart-card__sub">
              Tách biệt rõ từng mẫu số: TEU, số lô và số container; không gộp chung mẫu số.
            </p>
          </div>
          <div className="f7-denom-tabs" role="tablist" aria-label="Chọn mẫu số tỷ lệ phương thức">
            {DENOMINATOR_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={denominator === opt.key}
                className={
                  denominator === opt.key
                    ? 'f7-denom-tab f7-denom-tab--active'
                    : 'f7-denom-tab'
                }
                onClick={() => setDenominator(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {!hasAnyModalSplit ? (
          <StateNotice
            kind="empty"
            title={`Chưa có cơ cấu phân bổ theo ${DENOMINATOR_OPTIONS.find((d) => d.key === denominator)?.label.toLowerCase()}`}
            description="Cần ít nhất một phương án khả thi có đầy đủ metadata phương thức và số lượng tương ứng."
          />
        ) : (
          <div className="f7-stacked-list">
            {splitRows.map(({ alt, slice }) => {
              const ready =
                alt.availability === 'available' &&
                slice.totalValue !== null &&
                slice.totalValue > 0 &&
                slice.roadValue !== null &&
                slice.multimodalValue !== null

              const bargePct = ready
                ? (slice.multimodalValue! / slice.totalValue!) * 100
                : 0
              const roadPct = ready ? Math.max(0, 100 - bargePct) : 0

              return (
                <div key={alt.key} className="f7-stacked-row">
                  <div className="f7-stacked-row__meta">
                    <span className="f7-stacked-row__title">
                      <span
                        className="f7-dot"
                        style={{ backgroundColor: alt.accentColor }}
                      />
                      <strong>{alt.shortLabel}</strong>
                    </span>
                    <span className="cell-secondary cell-mono">
                      {ready
                        ? `Đa phương thức: ${slice.multimodalValue} ${slice.unitLabel} (${formatSharePercent(slice.multimodalSharePercent)}) · Xe tải: ${slice.roadValue} ${slice.unitLabel} · Tổng ${slice.totalValue} ${slice.unitLabel}`
                        : alt.availability === 'infeasible'
                          ? 'Không khả thi (chưa có phân bổ)'
                          : `Chưa có dữ liệu theo ${slice.unitLabel}`}
                    </span>
                  </div>
                  <ModalSplitTrack
                    bargePct={bargePct}
                    roadPct={roadPct}
                    roadValue={slice.roadValue}
                    multimodalValue={slice.multimodalValue}
                    unitLabel={slice.unitLabel}
                  />
                </div>
              )
            })}
            <div className="f7-stacked-legend">
              <span>
                <span className="f7-swatch f7-swatch--barge" /> Đa phương thức (Sà lan)
              </span>
              <span>
                <span className="f7-swatch f7-swatch--road" /> Xe tải trực tiếp (ROAD)
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="f7-chart-card">
        <div className="f7-chart-card__head">
          <div>
            <h3 className="f7-chart-card__title">
              Biểu đồ 4 — Thời gian vận chuyển &amp; Rủi ro lỡ tàu tổng hợp
            </h3>
            <p className="f7-chart-card__sub">
              Chỉ hiển thị khi contract của TV1/TV5 trả về chỉ tiêu tổng hợp cấp kế hoạch.
            </p>
          </div>
          <span className="f7-chart-unit-pill">Giờ / Xác suất</span>
        </div>

        {!hasContractTimeOrRisk ? (
          <StateNotice
            kind="empty"
            title="Chờ định nghĩa chỉ tiêu thời gian &amp; rủi ro tổng hợp từ TV1/TV5"
            description="Nguồn dữ liệu hiện tại chỉ có readyAt/cutoffAt và xác suất lỡ tàu riêng từng lô đa phương thức (missProbability). Frontend không tự tính thời gian vận chuyển thực tế hoặc trung bình xác suất lỡ tàu toàn kế hoạch."
          />
        ) : (
          <div className="three-col-grid">
            {alternatives.map((alt) => (
              <div key={alt.key} className="f7-mini-stat">
                <strong>{alt.shortLabel}</strong>
                <div>
                  Thời gian:{' '}
                  {alt.aggregateTransitHours !== null
                    ? `${alt.aggregateTransitHours} giờ`
                    : 'Chưa có'}
                </div>
                <div>
                  Rủi ro lỡ tàu:{' '}
                  {alt.aggregateMissRisk !== null
                    ? alt.aggregateMissRisk
                    : 'Chưa có'}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
