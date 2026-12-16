import type { ReactNode } from 'react'

type SectionCardProps = {
  title: string
  description?: string
  headerRight?: ReactNode
  children: ReactNode
  className?: string
}

export function SectionCard({
  title,
  description,
  headerRight,
  children,
  className,
}: SectionCardProps) {
  return (
    <section className={className ? `card ${className}` : 'card'}>
      <header className="card__header">
        <div>
          <h2 className="card__title">{title}</h2>
          {description && <p className="card__description">{description}</p>}
        </div>
        {headerRight && <div className="card__right">{headerRight}</div>}
      </header>
      <div className="card__body">{children}</div>
    </section>
  )
}
