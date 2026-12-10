import { useCallback, useEffect, useState } from 'react'
import { apiGet, ApiClientError } from '../../api/client'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'

type EirSummary = {
  id: string
  originalFilename: string | null
  mimeType: string
  status: string
  dataLabel: 'synthetic'
  uploadedAt: string
  sha256: string
}

type OcrFields = {
  container_number: string | null
  size_type_code: string | null
  teu: number | null
  issuer_code: string | null
  transaction_type: string | null
  node_id: string | null
  event_time_utc: string | null
  event_time_raw: string | null
  vehicle_mode: string | null
}

type EirDetail = {
  document: EirSummary & { confirmedAt: string | null }
  attempts: Array<{
    attemptNumber: number
    ocrResult: {
      contract_version: string
      engine: { name: string; version: string }
      source_kind: string
      records: Array<{
        page: number
        extracted_fields: OcrFields
        confidence_by_field: Record<string, number>
        validation_errors: Array<{ field: string; code: string; message: string }>
        review_required: boolean
        review_reasons: string[]
      }>
    }
  }>
  audit: Array<{ eventType: string; occurredAt: string; revision: number; resultingStatus: string; reason: string | null }>
}

function formatError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message
  return 'Không đọc được dữ liệu EIR từ NestJS.'
}

export function LiveEirHistory() {
  const [documents, setDocuments] = useState<EirSummary[]>([])
  const [selected, setSelected] = useState<EirDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadHistory = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await apiGet<{ data: EirSummary[] }>('/eirs/research-read/documents', signal)
      setDocuments(response.data)
      if (response.data.length) {
        const detail = await apiGet<EirDetail>(`/eirs/research-read/documents/${encodeURIComponent(response.data[0].id)}`, signal)
        setSelected(detail)
      } else {
        setSelected(null)
      }
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === 'AbortError') return
      setError(formatError(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void loadHistory(controller.signal)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [loadHistory])

  async function selectDocument(id: string) {
    setLoading(true)
    setError(null)
    try {
      setSelected(await apiGet<EirDetail>(`/eirs/research-read/documents/${encodeURIComponent(id)}`))
    } catch (loadError) {
      setError(formatError(loadError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-stack" data-testid="live-eir-history">
      <SectionCard title="EIR live · Hồ sơ nghiên cứu synthetic">
        <p role="note">Đang đọc hồ sơ đã lưu qua NestJS. Chỉ bản ghi synthetic được hiển thị; upload và xác nhận yêu cầu quyền vận hành chưa được cấp cho trình duyệt.</p>
        <fieldset disabled>
          <legend>Thao tác cần quyền người vận hành</legend>
          <label className="field"><span>Chọn chứng từ PDF/JPEG/PNG</span><input type="file" accept="application/pdf,image/jpeg,image/png" /></label>
          <button type="button">Tải lên và chạy OCR</button>{' '}
          <button type="button">Xác nhận</button>{' '}
          <button type="button">Từ chối</button>
          <p>Backend hiện chỉ có dev token local, không phải phiên đăng nhập. Không gửi token từ trình duyệt.</p>
        </fieldset>
        {loading && <StateNotice kind="loading" title="Đang tải hồ sơ EIR…" description="Đang lấy lịch sử và kết quả OCR từ API thật." />}
        {error && <StateNotice kind="error" title="Không tải được lịch sử EIR" description={error} actionLabel="Thử lại" onAction={() => { setLoading(true); setError(null); void loadHistory() }} />}
        {!loading && !error && documents.length === 0 && <StateNotice kind="empty" title="Chưa có hồ sơ synthetic" description="Bật Backend OCR local và nạp hồ sơ synthetic được phép để xem lịch sử thật." />}
        {documents.length > 0 && (
          <label className="field">
            <span>Hồ sơ đã lưu</span>
            <select aria-label="Hồ sơ EIR đã lưu" value={selected?.document.id ?? documents[0].id} onChange={(event) => void selectDocument(event.target.value)}>
              {documents.map((document) => <option key={document.id} value={document.id}>{document.originalFilename ?? document.id} · {document.status} · {new Date(document.uploadedAt).toLocaleString('vi-VN')}</option>)}
            </select>
          </label>
        )}
      </SectionCard>

      {selected && <LiveEirDocumentView detail={selected} />}
    </div>
  )
}

export function LiveEirDocumentView({ detail: selected }: { detail: EirDetail }) {
  return (
        <SectionCard title="Kết quả OCR đã lưu">
          <p><strong>Nhãn:</strong> synthetic · <strong>Trạng thái:</strong> {selected.document.status} · <strong>SHA-256:</strong> <code>{selected.document.sha256}</code></p>
          {selected.attempts.map((attempt) => (
            <section key={attempt.attemptNumber} aria-label={`Lần OCR ${attempt.attemptNumber}`}>
              <h3>Lần OCR {attempt.attemptNumber} · {attempt.ocrResult.engine.name} {attempt.ocrResult.engine.version}</h3>
              <p>Hợp đồng {attempt.ocrResult.contract_version} · {attempt.ocrResult.source_kind}</p>
              {attempt.ocrResult.records.map((record) => (
                <div key={record.page}>
                  <h4>Trang {record.page}{record.review_required ? ' · Cần rà soát' : ''}</h4>
                  <p>Validation: {record.validation_errors.length ? `${record.validation_errors.length} lỗi` : 'Không có lỗi được trả về'} · {record.review_required ? 'Cần người vận hành rà soát' : 'Chưa yêu cầu rà soát bổ sung'}</p>
                  <dl>
                    {Object.entries(record.extracted_fields).map(([field, value]) => <div key={field}><dt>{field}</dt><dd>{value ?? 'Chưa trích xuất'}</dd></div>)}
                  </dl>
                  {record.validation_errors.length > 0 && <ul>{record.validation_errors.map((item, index) => <li key={`${item.field}-${index}`}>{item.field}: {item.message}</li>)}</ul>}
                  {record.review_reasons.length > 0 && <p>Lý do cần rà soát: {record.review_reasons.join(', ')}</p>}
                </div>
              ))}
            </section>
          ))}
          <h3>Lịch sử kiểm tra</h3>
          {selected.audit.length ? <ul>{selected.audit.map((event, index) => <li key={`${event.revision}-${index}`}>{event.eventType} · {event.resultingStatus} · {new Date(event.occurredAt).toLocaleString('vi-VN')}{event.reason ? ` · ${event.reason}` : ''}</li>)}</ul> : <p>Chưa có sự kiện xác nhận/từ chối.</p>}
        </SectionCard>
  )
}
