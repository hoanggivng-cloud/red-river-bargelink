import type { ReactNode } from 'react'
import { StatusBadge, type BadgeTone } from './StatusBadge'

type PageHeaderProps = {
  title: string
  subtitle: string
  stageLabel?: string
  stageTone?: BadgeTone
  actions?: ReactNode
}

export function PageHeader({
  title,
  subtitle,
  stageLabel,
  stageTone = 'info',
  actions,
}: PageHeaderProps) {
  return (
    <div className="page-header">
      <div className="page-header__main">
        {stageLabel && <div className="page-header__tags"><StatusBadge tone={stageTone}>{stageLabel}</StatusBadge></div>}
        <h1 className="page-header__title">{title}</h1>
        <p className="page-header__subtitle">{subtitle}</p>
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  )
}
