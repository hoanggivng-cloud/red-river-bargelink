import { useEffect, useState } from 'react'
import { formatApiError } from '../../api/client'
import {
  fetchSessionEirOriginal,
  sha256Hex,
  type SessionEirDetail,
} from '../../api/eirSession'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { formatDateTimeVn } from '../../utils/formatters'

type Loaded = { url: string; mimeType: string; sha256: string }

/**
 * Authenticated view of the stored synthetic original. Bytes are fetched with
 * the session cookie (no public URL), hashed in the browser and compared with
 * the document SHA-256 before they are shown.
 */
export function SessionEirOriginalPreview({
  detail,
  onInspected,
}: {
  detail: SessionEirDetail
  onInspected: (documentId: string) => void
}) {
  const original = detail.original
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const documentId = detail.document.id

  useEffect(
    () => () => {
      if (loaded) URL.revokeObjectURL(loaded.url)
    },
    [loaded],
  )

  if (!original) {
    return (
      <StateNotice
        kind="empty"
        title="Backend chưa cung cấp bản gốc"
        description="Backend hiện tại không trả thông tin bản gốc cho hồ sơ này. Hãy đối chiếu chứng từ gốc riêng."
      />
    )
  }
  if (original.reason === 'NOT_STORED') {
    return (
      <StateNotice
        kind="empty"
        title="Hồ sơ này không có bản gốc lưu trữ"
        description="Hồ sơ tạo trước khi có lưu trữ bản gốc không được bổ sung ngược. Các trường ở thẻ 3 là snapshot OCR của đúng SHA-256 đã lưu."
      />
    )
  }
  if (!original.available) {
    return (
      <StateNotice
        kind="empty"
        title="Bản gốc đã hết hạn lưu trữ"
        description={`Bản gốc synthetic chỉ giữ 7 ngày (hết hạn ${formatDateTimeVn(original.retainUntil)} UTC+7). Metadata và audit vẫn được giữ.`}
      />
    )
  }

  async function open() {
    setLoading(true)
    setError('')
    try {
      const { blob } = await fetchSessionEirOriginal(documentId)
      const digest = await sha256Hex(blob)
      if (
        digest !== detail.document.sha256 ||
        (original && 'sha256' in original && digest !== original.sha256)
      )
        throw new Error(
          'SHA-256 của bản gốc nhận được không khớp hồ sơ; không hiển thị.',
        )
      setLoaded({
        url: URL.createObjectURL(
          new Blob([blob], { type: detail.document.mimeType }),
        ),
        mimeType: detail.document.mimeType,
        sha256: digest,
      })
      onInspected(documentId)
    } catch (e) {
      setError(
        e instanceof Error && !('kind' in e)
          ? e.message
          : formatApiError(e).message,
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="session-eir__original" data-testid="session-eir-original">
      <div className="session-eir__original-head">
        <div>
          <strong>Bản gốc synthetic đã lưu</strong>
          <div className="cell-secondary">
            {original.mimeType} · {(original.sizeBytes / 1024).toFixed(1)} KB ·
            giữ đến {formatDateTimeVn(original.retainUntil)} (UTC+7)
          </div>
        </div>
        {loaded ? (
          <StatusBadge tone="success" dot>
            Đã kiểm SHA-256
          </StatusBadge>
        ) : (
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={() => void open()}
          >
            {loading ? 'Đang tải bản gốc…' : 'Xem bản gốc'}
          </button>
        )}
      </div>
      {error && (
        <p className="form-note session-eir__original-error" role="alert">
          {error}
        </p>
      )}
      {loaded &&
        (loaded.mimeType === 'application/pdf' ? (
          <iframe
            className="session-eir__original-frame"
            title={`Bản gốc EIR ${documentId}`}
            src={loaded.url}
          />
        ) : (
          <img
            className="session-eir__original-image"
            alt={`Bản gốc EIR ${documentId}`}
            src={loaded.url}
          />
        ))}
      {loaded && (
        <a
          className="btn btn--secondary btn--sm"
          href={loaded.url}
          download={`eir-${documentId}.${loaded.mimeType === 'application/pdf' ? 'pdf' : loaded.mimeType === 'image/png' ? 'png' : 'jpg'}`}
        >
          Tải bản gốc
        </a>
      )}
    </div>
  )
}
