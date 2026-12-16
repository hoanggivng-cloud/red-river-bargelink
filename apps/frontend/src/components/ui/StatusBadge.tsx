import type { ReactNode } from 'react'

export type BadgeTone =
  | 'success'
  | 'danger'
  | 'warning'
  | 'info'
  | 'navy'
  | 'neutral'

type StatusBadgeProps = {
  tone?: BadgeTone
  children: ReactNode
  dot?: boolean
}

export function StatusBadge({
  tone = 'neutral',
  children,
  dot = false,
}: StatusBadgeProps) {
  return (
    <span className={`badge badge--${tone}`}>
      {dot && <span className="badge-dot" aria-hidden="true" />}
      {children}
    </span>
  )
}
