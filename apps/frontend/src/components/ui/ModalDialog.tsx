import { useEffect, useRef, type ReactNode } from 'react'
import { CloseIcon } from '../icons/AppIcons'

type ModalDialogProps = {
  open: boolean
  title: string
  subtitle?: string
  variant?: 'modal' | 'drawer'
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

export function ModalDialog({
  open,
  title,
  subtitle,
  variant = 'modal',
  onClose,
  children,
  footer,
}: ModalDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  // Move focus into the dialog when it opens and give it back when it closes.
  useEffect(() => {
    if (!open) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panelRef.current?.focus()
    return () => previous?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="dialog-layer">
      <button
        type="button"
        className="dialog-backdrop"
        aria-label="Đóng hộp thoại"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        className={
          variant === 'drawer'
            ? 'dialog-panel dialog-panel--drawer'
            : 'dialog-panel'
        }
      >
        <header className="dialog-panel__header">
          <div>
            <h2 id="dialog-title" className="dialog-panel__title">
              {title}
            </h2>
            {subtitle && (
              <p className="dialog-panel__subtitle">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Đóng"
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </header>

        <div className="dialog-panel__body">{children}</div>

        {footer && <footer className="dialog-panel__footer">{footer}</footer>}
      </div>
    </div>
  )
}
