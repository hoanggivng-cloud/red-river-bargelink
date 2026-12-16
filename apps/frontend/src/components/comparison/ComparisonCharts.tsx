import { useId, useRef, useState } from 'react'
import type {
  F7ComparisonBundle,
  F7ModalSplitDenominator,
} from '../../types/comparison'
import { formatVndString } from '../../utils/formatters'
import {
  formatCo2eDifference,
  formatCo2eKg,
  formatCo2eTonnesFromKg,
  formatCostDifference,
  formatSharePercent,
  getModalSplitSlice,
  parseDecimalMetric,
} from '../../utils/comparisonHelpers'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { formatCompactNumber } from '../../utils/numberFormat'
import { Neon3DComparisonChart } from './Neon3DComparisonChart'
import type { ComparisonBarDatum } from './neon3dTheme'

type ComparisonChartsProps = {
  bundle: F7ComparisonBundle
  showModalSplit?: boolean
}

type BarDatum = ComparisonBarDatum

const DENOMINATOR_OPTIONS: ReadonlyArray<{
  key: F7ModalSplitDenominator
  label: string
}> = [
  { key: 'teu', label: 'Theo TEU' },
  { key: 'shipments', label: 'Theo số lô' },
  { key: 'containers', label: 'Theo số container' },
]

function barGradientStops(color: string): { from: string; to: string } {
  return { from: 'color-mix(in srgb, ' + color + ' 58%, white)', to: color }
}

export function SingleMetricColumnChart({
  title,
  subtitle,
  unitLabel,
  items,
  commentary,
  compact = false,
  variant = 'standard',
  emptyDescription = 'Không vẽ cột cho các phương án vô nghiệm hoặc thiếu dữ liệu đối chứng.',
}: {
  title: string
  subtitle: string
  unitLabel: string
  items: BarDatum[]
  commentary?: string | null
  compact?: boolean
  variant?: 'standard' | 'neon3d'
  emptyDescription?: string
}) {
  const uid = useId().replace(/:/g, '')
  const [activeKey, setActiveKey] = useState<string | null>(null)

  if (variant === 'neon3d') {
    return (
      <Neon3DComparisonChart
        title={title}
        subtitle={subtitle}
        unitLabel={unitLabel}
        items={items}
        commentary={commentary}
        compact={compact}
        emptyDescription={emptyDescription}
      />
    )
  }
  const validValues = items
    .map((item) => item.numericValue)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0)
  const maxVal = validValues.length > 0 ? Math.max(...validValues) : 0

  const svgWidth = Math.max(compact ? 340 : 460, 74 + items.length * 105)
  const svgHeight = 228
  const padLeft = 56
  const padRight = 16
  const padTop = 32
  const padBottom = 46
  const plotWidth = svgWidth - padLeft - padRight
  const plotHeight = svgHeight - padTop - padBottom
  const slotWidth = plotWidth / Math.max(1, items.length)
  const barWidth = Math.min(38, slotWidth * 0.36)

  const activeHover = items.find((i) => i.alt.key === activeKey) ?? null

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
        <div className="f7-chart-canvas-wrap">
          <div className="f7-svg-wrap">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="f7-chart-svg"
              style={items.length > 4 ? { minWidth: svgWidth } : undefined}
              role="img"
              aria-label={`${title} (${unitLabel})`}
            >
              <defs>
                {items.map((item) => {
                  const stops = barGradientStops(item.alt.accentColor)
                  return (
                    <linearGradient
                      key={item.alt.key}
                      id={`vbar-${uid}-${item.alt.key}`}
                      x1="0%"
                      y1="0%"
                      x2="0%"
                      y2="100%"
                    >
                      <stop offset="0%" stopColor={stops.from} />
                      <stop offset="100%" stopColor={stops.to} />
                    </linearGradient>
                  )
                })}
              </defs>

              {(maxVal > 0 ? [0, 0.25, 0.5, 0.75, 1] : [0]).map((ratio) => {
                const y = padTop + plotHeight * (1 - ratio)
                const tickVal = maxVal > 0 ? maxVal * ratio : 0
                const tickText = formatCompactNumber(tickVal)
                return (
                  <g key={ratio}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="var(--border-subtle)"
                      strokeDasharray={ratio === 0 ? undefined : '3 4'}
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 8}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="11"
                      fill="var(--text-secondary)"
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
                const barH = value !== null && maxVal > 0 ? (value / maxVal) * plotHeight : 0
                const y = padTop + plotHeight - barH
                const isDimmed = activeKey !== null && activeKey !== item.alt.key

                return (
                  <g
                    key={item.alt.key}
                    className="f7-bar-group"
                    tabIndex={0}
                    style={{ opacity: isDimmed ? 0.45 : 1 }}
                    onMouseEnter={() => setActiveKey(item.alt.key)}
                    onMouseLeave={() => setActiveKey(null)}
                    onFocus={() => setActiveKey(item.alt.key)}
                    onBlur={() => setActiveKey(null)}
                    onClick={() =>
                      setActiveKey((prev) => (prev === item.alt.key ? null : item.alt.key))
                    }
                  >
                    <title>
                      {`${item.alt.label}: ${item.displayValue}${item.subValue ? ` (${item.subValue})` : ''}`}
                    </title>
                    {isAvail ? (
                      <>
                        {barH > 0 && (
                          <>
                            <rect
                              x={x}
                              y={y}
                              width={barWidth}
                              height={barH}
                              rx={7}
                              fill={item.referenceInvalid !== undefined ? item.alt.accentColor : `url(#vbar-${uid}-${item.alt.key})`}
                              opacity={item.referenceInvalid ? 0.35 : 1}
                            />
                            {barH >= 10 && (
                              <line
                                x1={x + 5}
                                y1={y + 2}
                                x2={x + barWidth - 5}
                                y2={y + 2}
                                stroke="#ffffff"
                                strokeWidth="1.4"
                                strokeLinecap="round"
                                opacity="0.65"
                              />
                            )}
                          </>
                        )}
                        <text
                          x={centerX}
                          y={Math.max(15, y - 8)}
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="500"
                          fill="var(--text-primary)"
                        >
                          {item.displayValue}
                        </text>
                      </>
                    ) : (
                      <text
                        x={centerX}
                        y={padTop + plotHeight - 14}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="400"
                        fill="var(--text-secondary)"
                      >
                        {item.displayValue}
                      </text>
                    )}
                    <text
                      x={centerX}
                      y={padTop + plotHeight + 19}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="500"
                      fill="var(--text-primary)"
                    >
                      {item.alt.shortLabel}
                    </text>
                    {item.subValue && isAvail && (
                      <text
                        x={centerX}
                        y={padTop + plotHeight + 34}
                        textAnchor="middle"
                        fontSize="11"
                        fill="var(--text-secondary)"
                      >
                        {item.subValue}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>
          {activeHover && (
            <div className="analytics-tooltip" role="status">
              <div className="analytics-tooltip__title">{activeHover.alt.label}</div>
              <div className="analytics-tooltip__value">
                {activeHover.displayValue}
                {activeHover.subValue ? ` · ${activeHover.subValue}` : ''}
              </div>
              {activeHover.alt.availabilityReason && (
                <div className="analytics-tooltip__note">{activeHover.alt.availabilityReason}</div>
              )}
            </div>
          )}
          {commentary && (
            <p className="analytics-commentary">{commentary}</p>
          )}
        </div>
      )}
    </div>
  )
}

type SplitTooltipItem = {
  key: 'barge' | 'road'
  label: string
  value: number | null
  pct: number
  dotColor: string
}

function formatSplitCount(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value)
}

export function ModalSplitTrack({
  roadPct,
  bargePct,
  roadValue,
  multimodalValue,
  unitLabel,
  variant = 'standard',
}: {
  roadPct: number
  bargePct: number
  roadValue: number | null
  multimodalValue: number | null
  unitLabel: string
  variant?: 'standard' | 'neon3d'
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const [hoveredKey, setHoveredKey] = useState<'barge' | 'road' | null>(null)
  const [lastTooltipKey, setLastTooltipKey] = useState<'barge' | 'road' | null>(null)

  const segments: SplitTooltipItem[] = [
    {
      key: 'barge',
      label: 'Đa phương thức (MULTIMODAL)',
      value: multimodalValue,
      pct: bargePct,
      dotColor: 'var(--barge-color)',
    },
    {
      key: 'road',
      label: 'Đường bộ trực tiếp (ROAD)',
      value: roadValue,
      pct: roadPct,
      dotColor: 'var(--road-color)',
    },
  ]

  const positionTooltipAtClient = (clientX: number, clientY: number) => {
    const wrap = wrapRef.current
    const tip = tooltipRef.current
    if (!wrap || !tip) return
    const rect = wrap.getBoundingClientRect()
    const tipWidth = tip.offsetWidth || 210
    const tipHeight = tip.offsetHeight || 68
    const offset = 14

    let x = clientX - rect.left + offset
    let y = clientY - rect.top - tipHeight - offset
    if (x + tipWidth > rect.width - 6) {
      x = clientX - rect.left - tipWidth - offset
    }
    if (y < -tipHeight - 10) {
      y = clientY - rect.top + offset
    }
    x = Math.max(4, Math.min(x, Math.max(4, rect.width - tipWidth - 4)))
    tip.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`
  }

  const handleSegmentEnter = (
    key: 'barge' | 'road',
    clientX: number,
    clientY: number,
  ) => {
    setHoveredKey(key)
    setLastTooltipKey(key)
    positionTooltipAtClient(clientX, clientY)
  }

  const activeItem =
    segments.find((s) => s.key === (hoveredKey ?? lastTooltipKey)) ?? null
  const isNeon = variant === 'neon3d'

  if (!isNeon) {
    return (
      <div className="f7-stacked-track">
        {bargePct > 0 && (
          <div
            className="f7-stacked-seg f7-stacked-seg--barge"
            style={{ width: `${bargePct}%` }}
            title={`Đa phương thức: ${multimodalValue} ${unitLabel} (${formatSharePercent(bargePct)})`}
          />
        )}
        {roadPct > 0 && (
          <div
            className="f7-stacked-seg f7-stacked-seg--road"
            style={{ width: `${roadPct}%` }}
            title={`Xe tải trực tiếp: ${roadValue} ${unitLabel} (${formatSharePercent(roadPct)})`}
          />
        )}
        {bargePct === 0 && roadPct === 0 && (
          <div className="f7-stacked-empty">Chưa có phân bổ</div>
        )}
      </div>
    )
  }

  return (
    <div
      ref={wrapRef}
      className="f7-stacked-track-wrap"
      onMouseLeave={() => setHoveredKey(null)}
    >
      <div className="f7-stacked-track f7-stacked-track--neon3d">
        {bargePct > 0 && (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Đa phương thức: ${formatSplitCount(multimodalValue)} ${unitLabel} (${formatSharePercent(bargePct)})`}
            className={`f7-stacked-seg f7-stacked-seg--barge f7-stacked-seg--neon3d${hoveredKey === 'barge' ? ' f7-stacked-seg--hovered' : ''}`}
            style={{ width: `${bargePct}%` }}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') {
                handleSegmentEnter('barge', e.clientX, e.clientY)
              }
            }}
            onPointerMove={(e) => {
              if (e.pointerType !== 'touch') {
                if (hoveredKey !== 'barge') setHoveredKey('barge')
                setLastTooltipKey('barge')
                positionTooltipAtClient(e.clientX, e.clientY)
              }
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                handleSegmentEnter('barge', e.clientX, e.clientY)
              }
            }}
            onFocus={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              handleSegmentEnter('barge', r.left + r.width / 2, r.top)
            }}
            onBlur={() => setHoveredKey(null)}
          />
        )}
        {roadPct > 0 && (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Đường bộ trực tiếp: ${formatSplitCount(roadValue)} ${unitLabel} (${formatSharePercent(roadPct)})`}
            className={`f7-stacked-seg f7-stacked-seg--road f7-stacked-seg--neon3d${hoveredKey === 'road' ? ' f7-stacked-seg--hovered' : ''}`}
            style={{ width: `${roadPct}%` }}
            onPointerEnter={(e) => {
              if (e.pointerType !== 'touch') {
                handleSegmentEnter('road', e.clientX, e.clientY)
              }
            }}
            onPointerMove={(e) => {
              if (e.pointerType !== 'touch') {
                if (hoveredKey !== 'road') setHoveredKey('road')
                setLastTooltipKey('road')
                positionTooltipAtClient(e.clientX, e.clientY)
              }
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'touch') {
                handleSegmentEnter('road', e.clientX, e.clientY)
              }
            }}
            onFocus={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              handleSegmentEnter('road', r.left + r.width / 2, r.top)
            }}
            onBlur={() => setHoveredKey(null)}
          />
        )}
        {bargePct === 0 && roadPct === 0 && (
          <div className="f7-stacked-empty">Chưa có phân bổ</div>
        )}
      </div>

      <div
        ref={tooltipRef}
        className={`f7-neon-tooltip f7-split-tooltip${hoveredKey !== null && activeItem ? ' f7-neon-tooltip--visible' : ''}`}
        role="status"
        aria-live="polite"
      >
        {activeItem && (
          <>
            <div className="f7-neon-tooltip__head">
              <span
                className="f7-neon-tooltip__dot"
                style={{ backgroundColor: activeItem.dotColor }}
              />
              <strong>{activeItem.label}</strong>
            </div>
            <div className="f7-neon-tooltip__value">
              {formatSplitCount(activeItem.value)} {unitLabel} ({formatSharePercent(activeItem.pct)})
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function ModalSplitContent({ bundle }: {
  bundle: F7ComparisonBundle
  denominator?: F7ModalSplitDenominator
}) {
  const [denominator, setDenominator] = useState<F7ModalSplitDenominator>('teu')
  const alternatives = [bundle.optimal, bundle.allTruck, bundle.heuristic]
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

  return (
    <div className="page-stack">
      <div className="f7-modal-split-bar">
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
          description="Cần ít nhất một phương án khả thi có đầy đủ dữ liệu phương thức và số lượng tương ứng."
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
                  <span className="cell-num f7-stacked-row__values">
                    {ready ? (
                      <>
                        <span className="f7-split-val--barge">
                          Đa phương thức: {slice.multimodalValue} {slice.unitLabel} ({formatSharePercent(slice.multimodalSharePercent)})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="f7-split-val--road">
                          Xe tải: {slice.roadValue} {slice.unitLabel} ({formatSharePercent(roadPct)})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-muted">
                          Tổng {slice.totalValue} {slice.unitLabel}
                        </span>
                      </>
                    ) : alt.availability === 'infeasible' ? (
                      <span className="text-muted">Không khả thi</span>
                    ) : (
                      <span className="text-muted">Chưa có dữ liệu theo {slice.unitLabel}</span>
                    )}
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
              <span className="f7-swatch f7-swatch--road" /> Xe tải trực tiếp
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

export function ModalSplitComparisonSection({ bundle }: { bundle: F7ComparisonBundle }) {
  const [denominator, setDenominator] = useState<F7ModalSplitDenominator>('teu')
  const alternatives = [bundle.optimal, bundle.allTruck, bundle.heuristic]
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

  return (
    <SectionCard
      title="Cơ cấu vận tải"
      description="Tỷ trọng đa phương thức và đường bộ tách riêng theo từng mẫu số."
      headerRight={(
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
      )}
    >
      {!hasAnyModalSplit ? (
        <StateNotice
          kind="empty"
          title={`Chưa có cơ cấu phân bổ theo ${DENOMINATOR_OPTIONS.find((d) => d.key === denominator)?.label.toLowerCase()}`}
          description="Cần ít nhất một phương án khả thi có đầy đủ dữ liệu phương thức và số lượng tương ứng."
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
                  <span className="cell-num f7-stacked-row__values">
                    {ready ? (
                      <>
                        <span className="f7-split-val--barge">
                          Đa phương thức: {slice.multimodalValue} {slice.unitLabel} ({formatSharePercent(slice.multimodalSharePercent)})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="f7-split-val--road">
                          Xe tải: {slice.roadValue} {slice.unitLabel} ({formatSharePercent(roadPct)})
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-muted">
                          Tổng {slice.totalValue} {slice.unitLabel}
                        </span>
                      </>
                    ) : alt.availability === 'infeasible' ? (
                      <span className="text-muted">Không khả thi</span>
                    ) : (
                      <span className="text-muted">Chưa có dữ liệu theo {slice.unitLabel}</span>
                    )}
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
              <span className="f7-swatch f7-swatch--road" /> Xe tải trực tiếp
            </span>
          </div>
        </div>
      )}
    </SectionCard>
  )
}

export function ComparisonCharts({ bundle, showModalSplit = true }: ComparisonChartsProps) {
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

  const costCommentParts: string[] = []
  if (bundle.costVsAllTruck.comparable) {
    costCommentParts.push(`So với All-Truck: ${formatCostDifference(bundle.costVsAllTruck)}`)
  }
  if (bundle.costVsHeuristic.comparable) {
    costCommentParts.push(`So với Heuristic: ${formatCostDifference(bundle.costVsHeuristic)}`)
  }
  const costCommentary = costCommentParts.length > 0 ? costCommentParts.join(' · ') : null

  const co2CommentParts: string[] = []
  if (bundle.co2eVsAllTruck.comparable) {
    co2CommentParts.push(`So với All-Truck: ${formatCo2eDifference(bundle.co2eVsAllTruck)}`)
  }
  if (bundle.co2eVsHeuristic.comparable) {
    co2CommentParts.push(`So với Heuristic: ${formatCo2eDifference(bundle.co2eVsHeuristic)}`)
  }
  const co2Commentary = co2CommentParts.length > 0 ? co2CommentParts.join(' · ') : null

  const hasContractTimeOrRisk = alternatives.some(
    (a) => a.aggregateTransitHours !== null || a.aggregateMissRisk !== null,
  )

  return (
    <div className="page-stack">
      <div className="f7-charts-two-col">
        <SingleMetricColumnChart
          variant="neon3d"
          title="Chi phí vận tải"
          subtitle="Đối chiếu chi phí kế hoạch trên cùng tập lô hàng."
          unitLabel="VND"
          items={costData}
          commentary={costCommentary}
        />

        <SingleMetricColumnChart
          variant="neon3d"
          title="Phát thải CO₂e"
          subtitle="Phát thải theo kết quả nguồn (kgCO₂e và tCO₂e)."
          unitLabel="kgCO₂e"
          items={co2Data}
          commentary={co2Commentary}
        />
      </div>

      {showModalSplit && (
        <div className="f7-chart-card">
          <div className="f7-chart-card__head">
            <div>
              <h3 className="f7-chart-card__title">Cơ cấu vận tải</h3>
              <p className="f7-chart-card__sub">
                Tỷ trọng đa phương thức và đường bộ tách riêng theo từng mẫu số.
              </p>
            </div>
          </div>
          <ModalSplitContent bundle={bundle} />
        </div>
      )}

      {hasContractTimeOrRisk && (
        <div className="f7-chart-card">
          <div className="f7-chart-card__head">
            <div>
              <h3 className="f7-chart-card__title">Thời gian &amp; Rủi ro lỡ tàu</h3>
              <p className="f7-chart-card__sub">
                Chỉ tiêu tổng hợp cấp kế hoạch theo contract TV1/TV5.
              </p>
            </div>
            <span className="f7-chart-unit-pill">Giờ / Xác suất</span>
          </div>
          <div className="three-col-grid">
            {alternatives.map((alt) => (
              <div key={alt.key} className="f7-mini-stat">
                <strong>{alt.shortLabel}</strong>
                <div className="cell-num">
                  Thời gian:{' '}
                  {alt.aggregateTransitHours !== null
                    ? `${alt.aggregateTransitHours} giờ`
                    : 'Chưa có'}
                </div>
                <div className="cell-num">
                  Rủi ro lỡ tàu:{' '}
                  {alt.aggregateMissRisk !== null
                    ? alt.aggregateMissRisk
                    : 'Chưa có'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
