import { useDataMode } from '../../context/useDataMode'
import { canUseEirLocalDemo } from '../../utils/eirLocalDemoAccess'
import { EirAuditTimeline } from './EirAuditTimeline'
import type { EirAuditItem } from '../../types/eir'
import { useCallback, useEffect, useState } from 'react'
import { apiGet, ApiClientError } from '../../api/client'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { formatDateTimeVn } from '../../utils/formatters'
import { EIR_STATUS_LABELS, EIR_TRANSACTION_LABELS, EIR_VEHICLE_MODE_LABELS } from '../../types/eir'
import { getHashQueryParam } from '../../config/navigation'

type EirSummary = {
  id: string
  originalFilename: string | null
  mimeType: string
  status: string
  dataLabel: 'synthetic' | 'estimated' | 'real'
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
  audit: EirAuditItem[]
}

/** OCR review reason codes (services/ocr validation.py) in business Vietnamese. */
const REVIEW_REASON_LABELS: Record<string, string> = {
  NOT_IN_PLAN: 'Số container không có trong kế hoạch',
  PLAN_UNAVAILABLE: 'Chưa có danh sách container kế hoạch để đối chiếu',
  SECOND_PASS_READ: 'Đọc được ở lượt OCR thứ hai, cần soát lại',
  MULTIPLE_CONTAINER_NUMBERS: 'Phiếu có nhiều số container',
  EVENT_TIME_UNCONFIRMED: 'Thời điểm sự kiện chưa được xác nhận',
}

function formatError(error: unknown): string {
  if (error instanceof ApiClientError) return error.message
  return 'Không đọc được dữ liệu EIR từ máy chủ Backend.'
}

const OCR_FIELD_LABELS: Record<keyof OcrFields, string> = {
  container_number: 'Số container',
  size_type_code: 'Kích thước / loại container',
  teu: 'Sức chứa quy đổi',
  issuer_code: 'Mã đơn vị phát hành',
  transaction_type: 'Loại giao dịch',
  node_id: 'Mã địa điểm',
  event_time_utc: 'Thời điểm sự kiện (UTC)',
  event_time_raw: 'Thời gian trên chứng từ',
  vehicle_mode: 'Phương tiện',
}

function displayOcrValue(field: keyof OcrFields, value: string | number | null) {
  if (value === null) return 'Chưa trích xuất'
  if (field === 'transaction_type' && value in EIR_TRANSACTION_LABELS) {
    return EIR_TRANSACTION_LABELS[value as keyof typeof EIR_TRANSACTION_LABELS].split(' — ')[1]
  }
  if (field === 'vehicle_mode' && value in EIR_VEHICLE_MODE_LABELS) {
    return EIR_VEHICLE_MODE_LABELS[value as keyof typeof EIR_VEHICLE_MODE_LABELS].split(' (')[0]
  }
  return String(value)
}

function displayEirStatus(status: string) {
  return status in EIR_STATUS_LABELS
    ? EIR_STATUS_LABELS[status as keyof typeof EIR_STATUS_LABELS].split(' (')[1]?.replace(')', '') ?? status
    : status
}


const DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/** #/eir?tab=live&document=<uuid> opens one saved record (e.g. just uploaded by an operator). */
function readRequestedDocumentId(): string | null {
  if (typeof window === 'undefined') return null
  const id = getHashQueryParam(window.location.hash, 'document')
  return id && DOCUMENT_ID_PATTERN.test(id) ? id.toLowerCase() : null
}

function writeSelectedDocumentId(id: string) {
  if (typeof window === 'undefined' || !window.location.hash.startsWith('#/eir')) return
  const params = new URLSearchParams({ tab: 'live', document: id })
  window.history.replaceState(window.history.state, '', `#/eir?${params.toString()}`)
}

export function LiveEirHistory() {
  const { capabilities } = useDataMode()
  const localDemo = canUseEirLocalDemo(capabilities)
  const sessionWorkflow = capabilities.kind === 'ready' && capabilities.capabilities.eirSessionWorkflow === true
  const [documents, setDocuments] = useState<EirSummary[]>([])
  const [selected, setSelected] = useState<EirDetail | null>(null)
  const [demoActive, setDemoActive] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadHistory = useCallback(async (signal?: AbortSignal, preferredId?: string | null) => {
    try {
      const wanted = preferredId ?? readRequestedDocumentId()
      try {
        if (!localDemo && !sessionWorkflow) throw new Error('Local demo unavailable');
        const demoRes = await apiGet<{ data: EirDetail[] }>(sessionWorkflow ? '/eirs/session/documents' : '/eirs/local-demo/documents', signal)
        setDemoActive(!sessionWorkflow)
        const summaries: EirSummary[] = demoRes.data.map((item) => ({
          id: item.document.id,
          originalFilename: item.document.originalFilename,
          mimeType: item.document.mimeType,
          status: item.document.status,
          dataLabel: item.document.dataLabel,
          uploadedAt: item.document.uploadedAt,
          sha256: item.document.sha256,
        }))
        setDocuments(summaries)
        const match = wanted ? demoRes.data.find((item) => item.document.id.toLowerCase() === wanted) : undefined
        setNotice(
          wanted && !match
            ? `Không tìm thấy hồ sơ ${wanted}; đang hiển thị hồ sơ mới nhất.`
            : null,
        )
        setSelected(match ?? demoRes.data[0] ?? null)
        return
      } catch (demoErr) {
        if (sessionWorkflow) throw demoErr
        if (demoErr instanceof DOMException && demoErr.name === 'AbortError') return
        setDemoActive(false)
      }

      const response = await apiGet<{ data: EirSummary[] }>('/eirs/research-read/documents', signal)
      setDocuments(response.data)
      const match = wanted ? response.data.find((item) => item.id.toLowerCase() === wanted) : undefined
      setNotice(
        wanted && !match
          ? `Không có hồ sơ ${wanted} trong danh sách synthetic mà trình duyệt được đọc; đang hiển thị hồ sơ mới nhất.`
          : null,
      )
      const target = match ?? response.data[0]
      if (target) {
        const detail = await apiGet<EirDetail>(`/eirs/research-read/documents/${encodeURIComponent(target.id)}`, signal)
        setSelected(detail)
      } else {
        setSelected(null)
      }
    } catch (loadError) {
      if (loadError instanceof DOMException && loadError.name === 'AbortError') return
      setError(formatError(loadError))
    } finally {
      if (!signal?.aborted) setLoading(false)
    }
  }, [localDemo, sessionWorkflow])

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

  // A new ?document= link opened while this tab is already mounted must load that record too.
  useEffect(() => {
    let controller: AbortController | null = null
    const onHashChange = () => {
      if (!readRequestedDocumentId()) return
      controller?.abort()
      controller = new AbortController()
      setLoading(true)
      setError(null)
      void loadHistory(controller.signal)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      controller?.abort()
    }
  }, [loadHistory])

  async function selectDocument(id: string) {
    setLoading(true)
    setError(null)
    setNotice(null)
    try {
      const endpoint = sessionWorkflow ? `/eirs/session/documents/${encodeURIComponent(id)}` : demoActive
        ? `/eirs/local-demo/documents/${encodeURIComponent(id)}`
        : `/eirs/research-read/documents/${encodeURIComponent(id)}`
      setSelected(await apiGet<EirDetail>(endpoint))
      writeSelectedDocumentId(id)
    } catch (loadError) {
      setError(formatError(loadError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page-stack" data-testid="live-eir-history">
      <SectionCard title="Hồ sơ EIR đã lưu · dữ liệu nghiên cứu synthetic">
        {sessionWorkflow ? <p role="note">Hồ sơ PostgreSQL từ uploader xác thực, vẫn là synthetic. Mở <a href="#/eir?tab=digitize">Số hóa EIR</a> để review theo quyền phiên; hồ sơ JSON không thuộc luồng này.</p> : demoActive ? (
          <p role="note">
            Đang đọc toàn bộ hồ sơ OCR đã lưu qua máy chủ Backend local. Mở mục{' '}
            <a href="#/eir?tab=digitize"><strong>Số hóa EIR</strong></a> để tải ảnh/PDF mới, chỉnh sửa, kiểm tra lại và xác nhận/từ chối.
          </p>
        ) : (
          <p role="note">Hồ sơ đọc từ máy chủ Backend. Chỉ hiển thị bản ghi synthetic; tải lên và xác nhận cần quyền người vận hành, hiện chưa cấp cho trình duyệt.</p>
        )}
        <fieldset className="eir-readonly-controls" disabled>
          <legend>Thao tác cần quyền người vận hành</legend>
          <label className="field"><span>Chọn chứng từ PDF/JPEG/PNG</span><input type="file" accept="application/pdf,image/jpeg,image/png" /></label>
          <button type="button">Tải lên và chạy OCR</button>{' '}
          <button type="button">Xác nhận</button>{' '}
          <button type="button">Từ chối</button>
          <p>{sessionWorkflow ? 'Thao tác xác thực ở tab Số hóa EIR; vẫn cần permission, snapshot và gate riêng.' : 'Đăng nhập không tự mở quyền EIR: tải lên và xác nhận vẫn khóa đến M5 về danh tính audit và quyền trên hồ sơ. Chế độ mô phỏng không ghi Backend.'}</p>
        </fieldset>
        <div className="catalog-actions">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={() => { setLoading(true); setError(null); void loadHistory(undefined, selected?.document.id.toLowerCase() ?? null) }}
          >
            {loading ? 'Đang tải…' : 'Làm mới danh sách'}
          </button>
        </div>
        {notice && <p className="f5-status-box" role="status">{notice}</p>}
        {loading && <StateNotice kind="loading" title="Đang tải hồ sơ EIR…" description="Đang lấy lịch sử và kết quả OCR từ API thật." />}
        {error && <StateNotice kind="error" title="Không tải được lịch sử EIR" description={error} actionLabel="Thử lại" onAction={() => { setLoading(true); setError(null); void loadHistory() }} />}
        {!loading && !error && documents.length === 0 && (
          <StateNotice
            kind="empty"
            title="Chưa có hồ sơ synthetic"
            description={
              demoActive
                ? 'Mở tab Số hóa EIR để tải ảnh/PDF đầu tiên lên và chạy OCR thật.'
                : 'Hồ sơ xuất hiện ở đây sau khi người vận hành gửi một chứng từ synthetic qua công cụ tin cậy trên máy chủ và OCR đã chạy.'
            }
          />
        )}
        {documents.length > 0 && (
          <label className="field">
            <span>Hồ sơ đã lưu</span>
            <select className="field-select" aria-label="Hồ sơ EIR đã lưu" value={selected?.document.id ?? documents[0].id} onChange={(event) => void selectDocument(event.target.value)}>
              {documents.map((document) => <option key={document.id} value={document.id}>{document.originalFilename ?? 'Chứng từ EIR'} · {displayEirStatus(document.status)} · {formatDateTimeVn(document.uploadedAt)}</option>)}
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
          <p><strong>Nhãn dữ liệu:</strong> {selected.document.dataLabel} · <strong>Trạng thái:</strong> {displayEirStatus(selected.document.status)} · <strong>Tải lên:</strong> {formatDateTimeVn(selected.document.uploadedAt)}</p>
          {selected.attempts.map((attempt) => (
            <section key={attempt.attemptNumber} aria-label={`Lần OCR ${attempt.attemptNumber}`}>
              <h3>Lần xử lý OCR {attempt.attemptNumber}</h3>
              {attempt.ocrResult.records.map((record) => (
                <div key={record.page}>
                  <h4>Trang {record.page}{record.review_required ? ' · Cần rà soát' : ''}</h4>
                  <p>{record.validation_errors.length ? `${record.validation_errors.length} vấn đề cần kiểm tra` : 'Không có lỗi xác thực'} · {record.review_required ? 'Cần người vận hành rà soát' : 'Không yêu cầu rà soát bổ sung'}</p>
                  <dl className="detail-list eir-fields">
                    {(Object.entries(record.extracted_fields) as Array<[keyof OcrFields, OcrFields[keyof OcrFields]]>).map(([field, value]) => <div className="detail-row" key={field}><dt>{OCR_FIELD_LABELS[field]}</dt><dd>{displayOcrValue(field, value)}</dd></div>)}
                  </dl>
                  {record.validation_errors.length > 0 && <ul aria-label="Lỗi xác thực">{record.validation_errors.map((item, index) => <li key={`${item.field}-${index}`}>{OCR_FIELD_LABELS[item.field as keyof OcrFields] ?? item.field}: {item.message}</li>)}</ul>}
                  {record.review_reasons.length > 0 && (
                    <p>
                      Lý do cần rà soát:{' '}
                      {record.review_reasons.map((code, index) => (
                        <span key={code} title={code}>
                          {index > 0 ? ' · ' : ''}
                          {REVIEW_REASON_LABELS[code] ?? code}
                        </span>
                      ))}
                    </p>
                  )}
                  <details className="eir-diagnostics">
                    <summary>Chi tiết xử lý và nguồn</summary>
                    <dl className="detail-list">
                      <div className="detail-row"><dt>Engine OCR</dt><dd>{attempt.ocrResult.engine.name} {attempt.ocrResult.engine.version}</dd></div>
                      <div className="detail-row"><dt>Loại nguồn</dt><dd>{attempt.ocrResult.source_kind}</dd></div>
                      <div className="detail-row"><dt>Phiên bản contract</dt><dd>{attempt.ocrResult.contract_version}</dd></div>
                      <div className="detail-row"><dt>SHA-256 chứng từ</dt><dd className="cell-mono">{selected.document.sha256}</dd></div>
                    </dl>
                    <p>Độ tin cậy từng trường: {Object.entries(record.confidence_by_field).map(([field, confidence]) => `${OCR_FIELD_LABELS[field as keyof OcrFields] ?? field}: ${confidence}`).join(' · ') || 'Không có dữ liệu'}.</p>
                  </details>
                </div>
              ))}
            </section>
          ))}
          <EirAuditTimeline events={selected.audit} />
        </SectionCard>
  )
}
