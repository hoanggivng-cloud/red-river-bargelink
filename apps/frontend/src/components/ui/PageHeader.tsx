import type { ReactNode } from 'react'
import { StatusBadge, type BadgeTone } from './StatusBadge'

type PageHeaderProps = {
  featureCode: string
  title: string
  subtitle: string
  stageLabel?: string
  stageTone?: BadgeTone
  actions?: ReactNode
}

export function PageHeader({
  featureCode,
  title,
  subtitle,
  stageLabel,
  stageTone = 'info',
  actions,
}: PageHeaderProps) {
  return (
    <div className="page-header">
      <div className="page-header__main">
        <div className="page-header__tags">
          <span className="feature-tag">{featureCode}</span>
          {stageLabel && <StatusBadge tone={stageTone}>{stageLabel}</StatusBadge>}
        </div>
        <h1 className="page-header__title">{title}</h1>
        <p className="page-header__subtitle">{subtitle}</p>
      </div>
      {actions && <div className="page-header__actions">{actions}</div>}
    </div>
  )
}
