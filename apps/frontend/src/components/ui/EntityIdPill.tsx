import { useState } from 'react'
import { formatShortEntityId } from '../../utils/formatters'

type EntityIdPillProps = {
  id: string
  label?: string
  showFull?: boolean
}

export function EntityIdPill({ id, label, showFull = false }: EntityIdPillProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return
    void navigator.clipboard.writeText(id).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    })
  }

  return (
    <span className="entity-id-pill" title={id}>
      {label && <span className="entity-id-pill__label">{label}</span>}
      <code className="entity-id-pill__code">{showFull ? id : formatShortEntityId(id)}</code>
      <button
        type="button"
        className="entity-id-pill__copy"
        onClick={handleCopy}
        title={`Sao chép ${id}`}
        aria-label={`Sao chép mã ${id}`}
      >
        {copied ? 'Đã chép' : 'Chép'}
      </button>
    </span>
  )
}
