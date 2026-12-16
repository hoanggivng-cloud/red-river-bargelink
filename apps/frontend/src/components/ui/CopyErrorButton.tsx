import { useState } from 'react'

// Keeps raw error details out of the page: they go to the clipboard for support.
export function CopyErrorButton({ details }: { details: string[] }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="btn btn--secondary btn--sm"
      onClick={() => {
        void navigator.clipboard
          .writeText(details.join('\n'))
          .then(() => setCopied(true))
      }}
    >
      {copied ? 'Đã sao chép' : 'Sao chép chi tiết lỗi'}
    </button>
  )
}
