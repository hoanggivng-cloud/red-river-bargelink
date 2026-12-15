import { lazy, Suspense, useCallback, useId, useRef, useState, useSyncExternalStore } from 'react'
import { formatCompactNumber } from '../../utils/numberFormat'
import { StateNotice } from '../ui/StateNotice'
import { getNeonPillarTheme, type ComparisonBarDatum } from './neon3dTheme'

const LazyNeon3DCanvas = lazy(() =>
  import('./Neon3DCanvas').then(({ Neon3DCanvas }) => ({ default: Neon3DCanvas })),
)

const emptySubscribe = () => () => {}

type Neon3DComparisonChartProps = {
  title: string
  subtitle: string
  unitLabel: string
  items: ComparisonBarDatum[]
  commentary?: string | null
  compact?: boolean
  emptyDescription?: string
}

function formatTooltipMetric(item: ComparisonBarDatum, unitLabel: string): string {
  if (
    item.alt.availability !== 'available' ||
    item.numericValue === null ||
    item.displayValue === 'Không khả thi' ||
    item.displayValue === 'Chưa có dữ liệu'
  ) {
    return item.displayValue
  }
  const normalizedUnit = unitLabel.replace(/\s+/g, '').toLowerCase()
  const normalizedVal = item.displayValue.replace(/\s+/g, '').toLowerCase()
  if (normalizedUnit && normalizedVal.endsWith(normalizedUnit)) {
    return item.displayValue
  }
  return unitLabel ? `${item.displayValue} ${unitLabel}` : item.displayValue
}

export function Neon3DComparisonChart({
  title,
  subtitle,
  unitLabel,
  items,
  commentary,
  compact = false,
  emptyDescription = 'Không vẽ cột cho các phương án vô nghiệm hoặc thiếu dữ liệu đối chứng.',
}: Neon3DComparisonChartProps) {
  const uid = useId().replace(/:/g, '')
  const stageRef = useRef<HTMLDivElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement | null>(null)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [lastTooltipKey, setLastTooltipKey] = useState<string | null>(null)
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false)
  const [webglReady, setWebglReady] = useState(false)

  const validValues = items
    .map((item) => item.numericValue)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v >= 0)
  const maxVal = validValues.length > 0 ? Math.max(...validValues) : 0

  const displayKey = activeKey ?? lastTooltipKey
  const renderedTooltipItem = items.find((i) => i.alt.key === displayKey) ?? null
  const isTooltipVisible = activeKey !== null && renderedTooltipItem !== null

  const positionTooltipAtClient = useCallback((clientX: number, clientY: number) => {
    const stage = stageRef.current
    const tt = tooltipRef.current
    if (!stage || !tt) return

    const stageRect = stage.getBoundingClientRect()
    const ttW = tt.offsetWidth || 220
    const ttH = tt.offsetHeight || 76
    const gap = 14
    const margin = 8

    const relX = clientX - stageRect.left
    const relY = clientY - stageRect.top

    // Flip horizontally if near right edge
    let left = relX + gap
    if (left + ttW > stageRect.width - margin) {
      left = relX - gap - ttW
    }
    left = Math.max(margin, Math.min(stageRect.width - ttW - margin, left))

    // Place slightly below cursor by default to keep floating pillar numbers unobstructed; flip above near bottom edge
    let top = relY + gap
    if (top + ttH > stageRect.height - margin) {
      top = relY - gap - ttH
    }
    top = Math.max(margin, Math.min(stageRect.height - ttH - margin, top))

    tt.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`
  }, [])

  const activateHover = useCallback(
    (key: string | null) => {
      setActiveKey(key)
      if (key !== null) {
        setLastTooltipKey(key)
      }
    },
    [],
  )

  const handleTouchSelect = useCallback(
    (key: string | null, clientX: number, clientY: number) => {
      if (!key) {
        setActiveKey(null)
        return
      }
      if (activeKey === key) {
        setActiveKey(null)
      } else {
        setActiveKey(key)
        setLastTooltipKey(key)
        positionTooltipAtClient(clientX, clientY)
      }
    },
    [activeKey, positionTooltipAtClient],
  )

  const positionTooltipForLegend = useCallback(
    (el: HTMLElement, key: string) => {
      const rect = el.getBoundingClientRect()
      activateHover(key)
      positionTooltipAtClient(rect.left + rect.width / 2, rect.top - 32)
    },
    [activateHover, positionTooltipAtClient],
  )

  // Fallback & SSR 3D Isometric Neon Glass SVG geometry (preserves exact <rect> bar semantics)
  const svgWidth = Math.max(compact ? 380 : 460, 88 + items.length * 116)
  const svgHeight = 256
  const padLeft = 62
  const padRight = 24
  const padTop = 36
  const padBottom = 50
  const plotWidth = svgWidth - padLeft - padRight
  const plotHeight = svgHeight - padTop - padBottom
  const slotWidth = plotWidth / Math.max(1, items.length)
  const barWidth = Math.min(42, slotWidth * 0.36)
  const depthDx = 12
  const depthDy = 9

  const hideFallbackSvg = mounted && webglReady

  return (
    <div className="f7-chart-card f7-neon-card">
      <div className="f7-chart-card__head">
        <div>
          <h3 className="f7-chart-card__title">{title}</h3>
          <p className="f7-chart-card__sub">{subtitle}</p>
        </div>
        <span className="f7-chart-unit-pill">{unitLabel}</span>
      </div>

      {validValues.length === 0 ? (
        <div className="f7-neon-empty">
          <StateNotice
            kind="empty"
            title={`Chưa có số liệu ${unitLabel} hợp lệ`}
            description={emptyDescription}
          />
        </div>
      ) : (
        <div ref={stageRef} className="f7-neon-stage">
          {hideFallbackSvg && (
            <div className="f7-neon-y-ticks" aria-hidden="true">
              {(maxVal > 0 ? [1, 0.75, 0.5, 0.25, 0] : [0]).map((ratio) => (
                <span key={ratio}>{formatCompactNumber(maxVal * ratio)}</span>
              ))}
            </div>
          )}

          {mounted && (
            <Suspense fallback={null}>
              <LazyNeon3DCanvas
                items={items}
                maxVal={maxVal}
                activeKey={activeKey}
                onHoverChange={activateHover}
                onPointerMoveClient={positionTooltipAtClient}
                onTouchSelect={handleTouchSelect}
                onReady={setWebglReady}
              />
            </Suspense>
          )}

          {!hideFallbackSvg && (
            <div className="f7-svg-wrap f7-neon-svg-fallback">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="f7-chart-svg"
                style={items.length > 4 ? { minWidth: svgWidth } : undefined}
                role="img"
                aria-label={`${title} (${unitLabel})`}
              >
                <defs>
                  {items.map((item) => {
                    const theme = getNeonPillarTheme(item.alt.key)
                    return (
                      <linearGradient
                        key={item.alt.key}
                        id={`neon-glass-${uid}-${item.alt.key}`}
                        x1="0%"
                        y1="0%"
                        x2="0%"
                        y2="100%"
                      >
                        <stop offset="0%" stopColor={theme.accentColor} stopOpacity="0.72" />
                        <stop offset="45%" stopColor={theme.accentColor} stopOpacity="0.88" />
                        <stop offset="100%" stopColor={theme.sideColor} stopOpacity="0.95" />
                      </linearGradient>
                    )
                  })}
                  <linearGradient id={`neon-floor-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="var(--chart-floor)" stopOpacity="0.92" />
                    <stop offset="100%" stopColor="var(--chart-stage)" stopOpacity="0.05" />
                  </linearGradient>
                </defs>

                {(maxVal > 0 ? [0, 0.25, 0.5, 0.75, 1] : [0]).map((ratio) => {
                  const y = padTop + plotHeight * (1 - ratio)
                  const tickVal = maxVal > 0 ? maxVal * ratio : 0
                  return (
                    <g key={ratio}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={svgWidth - padRight}
                        y2={y}
                        stroke={ratio === 0 ? 'var(--chart-grid)' : 'var(--border-subtle)'}
                        strokeDasharray={ratio === 0 ? undefined : '3 5'}
                        strokeWidth="1"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3}
                        textAnchor="end"
                        fontSize="11"
                        fill="var(--text-secondary)"
                      >
                        {formatCompactNumber(tickVal)}
                      </text>
                    </g>
                  )
                })}

                <polygon
                  points={`${padLeft - 6},${padTop + plotHeight} ${svgWidth - padRight + 4},${padTop + plotHeight} ${svgWidth - padRight + 16},${padTop + plotHeight - 12} ${padLeft + 8},${padTop + plotHeight - 12}`}
                  fill={`url(#neon-floor-${uid})`}
                />

                {items.map((item, idx) => {
                  const theme = getNeonPillarTheme(item.alt.key)
                  const centerX = padLeft + slotWidth * idx + slotWidth / 2
                  const x = centerX - barWidth / 2
                  const value = item.alt.availability === 'available' ? item.numericValue : null
                  const isAvail = value !== null
                  const barH = value !== null && maxVal > 0 ? (value / maxVal) * plotHeight : 0
                  const y = padTop + plotHeight - barH
                  const isHovered = activeKey === item.alt.key
                  const baseOpacity = item.referenceInvalid ? 0.35 : 1

                  return (
                    <g
                      key={item.alt.key}
                      className="f7-bar-group"
                      tabIndex={0}
                      onPointerMove={(e) => {
                        if (e.pointerType === 'touch') return
                        if (activeKey !== item.alt.key) activateHover(item.alt.key)
                        positionTooltipAtClient(e.clientX, e.clientY)
                      }}
                      onPointerLeave={(e) => {
                        if (e.pointerType === 'touch') return
                        activateHover(null)
                      }}
                      onPointerDown={(e) => {
                        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
                        handleTouchSelect(item.alt.key, e.clientX, e.clientY)
                      }}
                      onFocus={(e) => positionTooltipForLegend(e.currentTarget as unknown as HTMLElement, item.alt.key)}
                      onBlur={() => activateHover(null)}
                    >
                      <title>
                        {`${item.alt.label}: ${formatTooltipMetric(item, unitLabel)}${item.subValue ? ` (${item.subValue})` : ''}`}
                      </title>
                      {isAvail ? (
                        <>
                          {barH > 0 && (
                            <>
                              <polygon
                                points={`${x},${y} ${x + depthDx},${y - depthDy} ${x + barWidth + depthDx},${y - depthDy} ${x + barWidth},${y}`}
                                fill={theme.topColor}
                                stroke={theme.accentColor}
                                strokeWidth={isHovered ? '2' : '1.2'}
                                opacity={item.referenceInvalid ? 0.35 : isHovered ? 1 : 0.9}
                              />
                              <polygon
                                points={`${x + barWidth},${y} ${x + barWidth + depthDx},${y - depthDy} ${x + barWidth + depthDx},${y + barH - depthDy} ${x + barWidth},${y + barH}`}
                                fill={theme.sideColor}
                                stroke={theme.accentColor}
                                strokeWidth={isHovered ? '1.8' : '1'}
                                opacity={item.referenceInvalid ? 0.35 : isHovered ? 0.96 : 0.88}
                              />
                              <rect
                                x={x}
                                y={y}
                                width={barWidth}
                                height={barH}
                                fill={`url(#neon-glass-${uid}-${item.alt.key})`}
                                stroke={theme.accentColor}
                                strokeWidth={isHovered ? '2.2' : '1.4'}
                                opacity={baseOpacity}
                              />
                            </>
                          )}
                          <text
                            x={centerX + depthDx * 0.35}
                            y={Math.max(16, y - depthDy - 8)}
                            textAnchor="middle"
                            fontSize="11.5"
                            fontWeight="600"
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
                        y={padTop + plotHeight + 20}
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
                          y={padTop + plotHeight + 35}
                          textAnchor="middle"
                          fontSize="10.5"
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
          )}

          <div
            ref={tooltipRef}
            className={`f7-neon-tooltip${isTooltipVisible ? ' f7-neon-tooltip--visible' : ''}`}
            role="status"
            aria-live="polite"
            aria-hidden={!isTooltipVisible}
          >
            {renderedTooltipItem && (
              <>
                <div className="f7-neon-tooltip__head">
                  <span
                    className="f7-neon-tooltip__dot"
                    style={{
                      backgroundColor: getNeonPillarTheme(renderedTooltipItem.alt.key).accentColor,
                      boxShadow: `0 0 8px ${getNeonPillarTheme(renderedTooltipItem.alt.key).accentColor}`,
                    }}
                  />
                  <strong>{renderedTooltipItem.alt.label}</strong>
                </div>
                <div className="f7-neon-tooltip__value">
                  {formatTooltipMetric(renderedTooltipItem, unitLabel)}
                </div>
                {(renderedTooltipItem.subValue || renderedTooltipItem.alt.availabilityReason) && (
                  <div className="f7-neon-tooltip__note">
                    {renderedTooltipItem.subValue || renderedTooltipItem.alt.availabilityReason}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="f7-neon-legend" role="group" aria-label={`Tương tác phương án ${title}`}>
            {items.map((item) => {
              const theme = getNeonPillarTheme(item.alt.key)
              const isSelected = activeKey === item.alt.key
              return (
                <button
                  key={item.alt.key}
                  type="button"
                  className={`f7-neon-legend-btn${isSelected ? ' f7-neon-legend-btn--active' : ''}`}
                  onPointerMove={(e) => {
                    if (e.pointerType === 'touch') return
                    if (activeKey !== item.alt.key) activateHover(item.alt.key)
                    positionTooltipAtClient(e.clientX, e.clientY)
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'touch') return
                    activateHover(null)
                  }}
                  onFocus={(e) => positionTooltipForLegend(e.currentTarget, item.alt.key)}
                  onBlur={() => activateHover(null)}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect()
                    handleTouchSelect(
                      item.alt.key,
                      e.clientX || rect.left + rect.width / 2,
                      e.clientY || rect.top - 32,
                    )
                  }}
                >
                  <span
                    className="f7-neon-axis-dot"
                    style={{ backgroundColor: theme.accentColor, boxShadow: `0 0 8px ${theme.accentColor}` }}
                  />
                  <span>{item.alt.shortLabel}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {commentary && <p className="analytics-commentary f7-neon-commentary">{commentary}</p>}
    </div>
  )
}
