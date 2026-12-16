import type { ReactNode } from 'react'

export type KpiAccent =
  | 'blue'
  | 'teal'
  | 'navy'
  | 'cyan'
  | 'amber'
  | 'green'
  | 'road'
  | 'barge'

type KpiCardProps = {
  label: string
  value: string | number
  unit?: string
  hint?: ReactNode
  hintTitle?: string
  accent?: KpiAccent
  className?: string
}

export function KpiCard({
  label,
  value,
  unit,
  hint,
  hintTitle,
  accent = 'teal',
  className,
}: KpiCardProps) {
  const classes = ['kpi-card', `kpi-card--${accent}`, className]
    .filter(Boolean)
    .join(' ')

  return (
    <article className={classes}>
      <span className="kpi-card__label">{label}</span>
      <div className="kpi-card__metric">
        <strong className="kpi-card__value">{value}</strong>
        {unit && <span className="kpi-card__unit">{unit}</span>}
      </div>
      {hint && (
        <div className="kpi-card__hint" title={hintTitle}>
          {hint}
        </div>
      )}
    </article>
  )
}
