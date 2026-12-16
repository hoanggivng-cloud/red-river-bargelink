import type { ReactNode } from 'react'
import { AlertCircleIcon, ClockIcon, InfoIcon, RefreshIcon } from '../icons/AppIcons'

type StateNoticeProps = {
  kind: 'loading' | 'error' | 'empty'
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  actionDisabled?: boolean
  meta?: ReactNode
}

export function StateNotice({
  kind,
  title,
  description,
  actionLabel,
  onAction,
  actionDisabled = false,
  meta,
}: StateNoticeProps) {
  const role = kind === 'error' ? 'alert' : 'status'

  return (
    <div className={`state-notice state-notice--${kind}`} role={role}>
      <div className="state-notice__icon" aria-hidden="true">
        {kind === 'loading' && <ClockIcon size={20} />}
        {kind === 'error' && <AlertCircleIcon size={20} />}
        {kind === 'empty' && <InfoIcon size={20} />}
      </div>
      <div className="state-notice__body">
        <p className="state-notice__title">{title}</p>
        <p className="state-notice__desc">{description}</p>
        {meta && <div className="state-notice__meta">{meta}</div>}
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={onAction}
          disabled={actionDisabled}
        >
          {kind === 'error' && <RefreshIcon size={14} />}
          <span>{actionLabel}</span>
        </button>
      )}
    </div>
  )
}
