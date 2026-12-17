import { useEffect, useRef, useState } from 'react'
import { useAuthSession } from '../../context/useAuthSession'
import { sessionEirAccess } from '../../context/eirSessionAccess'
import { useDataMode } from '../../context/useDataMode'
import { formatApiError } from '../../api/client'
import {
  confirmSessionEir,
  listSessionEirs,
  newIdempotencyKey,
  rejectSessionEir,
  uploadSessionEir,
  validateSessionEir,
  type SessionEirDetail,
  type SessionEirDuplicate,
} from '../../api/eirSession'
import { ApiClientError } from '../../api/client'
import { SessionEirOriginalPreview } from './SessionEirOriginalPreview'
import {
  EIR_SOURCE_KIND_LABELS,
  EIR_STATUS_LABELS,
  type EirExtractedFields,
} from '../../types/eir'
import { DATA_LABEL_META } from '../../types/catalog'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { EirAuditTimeline } from './EirAuditTimeline'
import { EIR_RECORD_STATUS_TONE, formatEirConfidence } from './eirPresentation'
import {
  AlertCircleIcon,
  CheckCircleIcon,
  InfoIcon,
  RefreshIcon,
  ScanIcon,
} from '../icons/AppIcons'
import './sessionEirWorkspace.css'
import {
  formatDateTimeVn,
  isoToDatetimeLocalVn,
  datetimeLocalVnToIso,
} from '../../utils/formatters'

const labels: Record<string, string> = {
  container_number: 'Số container',
  size_type_code: 'Kích cỡ / loại',
  teu: 'TEU',
  issuer_code: 'Đơn vị phát hành',
  transaction_type: 'Loại giao dịch',
  node_id: 'Điểm nút',
  event_time_utc: 'Thời điểm sự kiện (UTC+7)',
  event_time_raw: 'Thời điểm trên phiếu',
  vehicle_mode: 'Phương thức vận tải',
}
type FieldHealth = 'valid' | 'review' | 'empty'
// Presentation only: the same field-card tones as the TV6 F3 workspace.
// Confirmation is still decided by the Backend validator, never by these tones.
const FIELD_CARD_CLASS: Record<FieldHealth, string> = {
  valid: 'form-field eir-field-card eir-field-card--valid',
  review: 'form-field eir-field-card eir-field-card--review',
  empty: 'form-field eir-field-card eir-field-card--empty',
}
const STATUS_DOT_CLASS: Record<FieldHealth, string> = {
  valid: 'eir-status-dot eir-status-dot--valid',
  review: 'eir-status-dot eir-status-dot--review',
  empty: 'eir-status-dot eir-status-dot--empty',
}
const FIELD_HEALTH_LABEL: Record<FieldHealth, string> = {
  valid: 'OCR không gắn cờ',
  review: 'Cần kiểm tra',
  empty: 'Chưa nhận dạng',
}
function fieldHealth(
  value: unknown,
  flagged: boolean,
  confidence: number | undefined,
): FieldHealth {
  if (value === null || value === undefined || value === '') return 'empty'
  if (flagged || (confidence !== undefined && confidence < 0.85))
    return 'review'
  return 'valid'
}
export function SessionEirWorkspace() {
  const auth = useAuthSession()
  return (
    <SessionEirWorkspaceContent
      key={
        auth.session?.kind === 'authenticated'
          ? auth.session.userId
          : 'anonymous'
      }
    />
  )
}
function SessionEirWorkspaceContent() {
  const auth = useAuthSession(),
    { capabilities } = useDataMode()
  const { canRead, canUpload, hasReview } = sessionEirAccess(capabilities, auth)
  const userId =
    auth.kind === 'authenticated' && auth.session?.kind === 'authenticated'
      ? auth.session.userId
      : ''
  const [documents, setDocuments] = useState<SessionEirDetail[]>([]),
    [selected, setSelected] = useState(''),
    [file, setFile] = useState<File | null>(null),
    [draft, setDraft] = useState<
      Array<{
        pageNumber: number
        editedFields: EirExtractedFields
        eventTimeConfirmed: boolean
      }>
    >([]),
    [validated, setValidated] = useState(false),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [errorIsConflict, setErrorIsConflict] = useState(false),
    [notice, setNotice] = useState(''),
    [reload, setReload] = useState(0),
    [inspected, setInspected] = useState<ReadonlySet<string>>(new Set()),
    [duplicateOf, setDuplicateOf] = useState<SessionEirDuplicate[] | null>(
      null,
    )
  // One Idempotency-Key per chosen file: a retry replays the stored document.
  const uploadKey = useRef('')
  const epoch = useRef(0)
  // Synchronous in-flight lock: two clicks in the same tick must not send two requests.
  const inFlight = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const detail = documents.find((d) => d.document.id === selected)
  const canReview =
    hasReview &&
    detail?.reviewEligibility?.canReview === true &&
    detail.document.status === 'pending'
  // When the Backend stores the original, the reviewer must open it first.
  const originalRequired = detail?.original?.available === true
  const originalInspected =
    !originalRequired || (detail ? inspected.has(detail.document.id) : false)
  function upload(acknowledged: boolean) {
    if (!canUpload || !file) return
    if (!uploadKey.current) uploadKey.current = newIdempotencyKey()
    const key = uploadKey.current
    setDuplicateOf(null)
    void execute(
      () =>
        uploadSessionEir(file, key, acknowledged)
          .then((saved) => {
            // A stored upload clears the picker, so a late second click cannot
            // send the same file again; the Backend also replays by key.
            setFile(null)
            if (fileInput.current) fileInput.current.value = ''
            uploadKey.current = ''
            return saved
          })
          .catch((e: unknown) => {
            if (
              e instanceof ApiClientError &&
              e.code === 'EIR_DUPLICATE_CONTENT'
            ) {
              const list = (
                e.payload as { duplicates?: SessionEirDuplicate[] } | null
              )?.duplicates
              setDuplicateOf(Array.isArray(list) ? list : [])
            }
            throw e
          }),
      acknowledged
        ? 'Đã lưu bản trùng có chủ đích; hồ sơ được liên kết với bản gốc trùng nội dung.'
        : 'Đã lưu hồ sơ pending và uploader từ session PostgreSQL.',
      (saved) =>
        saved?.uploadOutcome?.replayed
          ? 'Yêu cầu đã được xử lý trước đó; hiển thị đúng hồ sơ đã lưu, không tạo bản ghi mới.'
          : null,
    )
  }
  const selectedRef = useRef('')
  function choose(item: SessionEirDetail | undefined) {
    const id = item?.document.id ?? ''
    selectedRef.current = id
    setSelected(id)
    setDraft(
      (item?.attempts.at(-1)?.ocrResult.records ?? []).map((record) => ({
        pageNumber: record.page,
        editedFields: structuredClone(record.extracted_fields),
        eventTimeConfirmed: false,
      })),
    )
    setValidated(false)
    setReason('')
  }
  useEffect(() => {
    if (!canRead) return
    const abort = new AbortController()
    listSessionEirs(abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return
        setDocuments(result.data)
        choose(
          result.data.find((d) => d.document.id === selectedRef.current) ??
            result.data[0],
        )
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(formatApiError(e).message)
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false)
      })
    const lifecycle = epoch
    return () => {
      abort.abort()
      lifecycle.current++
    }
  }, [canRead, userId, reload])
  async function execute(
    action: () => Promise<SessionEirDetail | void>,
    message: string,
    override?: (result: SessionEirDetail | void) => string | null,
  ) {
    if (busy || inFlight.current) return
    inFlight.current = true
    const version = epoch.current
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await action()
      if (epoch.current !== version) return
      if (result) {
        setDocuments((ds) => [
          result,
          ...ds.filter((d) => d.document.id !== result.document.id),
        ])
        choose(result)
      }
      setNotice(override?.(result) ?? message)
    } catch (e) {
      if (epoch.current === version) {
        setError(formatApiError(e).message)
        setErrorIsConflict(e instanceof ApiClientError && e.statusCode === 409)
        setValidated(false)
      }
    } finally {
      inFlight.current = false
      if (epoch.current === version) setBusy(false)
    }
  }
  function edit(page: number, key: keyof EirExtractedFields, value: string) {
    setValidated(false)
    setDraft((ds) =>
      ds.map((p) =>
        p.pageNumber !== page
          ? p
          : {
              ...p,
              editedFields: {
                ...p.editedFields,
                [key]:
                  key === 'teu'
                    ? value === ''
                      ? null
                      : Number(value)
                    : key === 'event_time_utc'
                      ? value
                        ? datetimeLocalVnToIso(value)
                        : null
                      : value || null,
              },
            },
      ),
    )
  }
  const latestOcr = detail?.attempts.at(-1)?.ocrResult
  const statusCount = (status: string) =>
    documents.filter((d) => d.document.status === status).length
  return (
    <div
      className="page-stack eir-workspace session-eir"
      data-testid="session-eir-workspace"
    >
      <div className="f4-contract-notice" role="note">
        <InfoIcon size={18} />
        <div>
          <strong>EIR PostgreSQL · phiên xác thực (F14) · synthetic:</strong>{' '}
          Luồng kiểm thử riêng: tài khoản tải lên và reviewer tách quyền.
          OCR/validator phải xử lý thành công; đăng nhập không xác minh dữ liệu
          hay phê duyệt vận hành. JSON local-demo vẫn tách biệt, chưa xác minh.
        </div>
      </div>
      {!canRead && (
        <p className="form-note" role="status">
          Cần phiên Backend có quyền đọc EIR. Luồng này không dùng danh tính
          Demo hoặc dev-token.
        </p>
      )}

      <div hidden={!auth.session || auth.session.kind!=='authenticated' || !auth.session.permissions.includes('eir:upload')}><SectionCard
        title="1. Tiếp nhận chứng từ EIR &amp; chạy OCR"
        description="Chọn chứng từ synthetic PDF/JPEG/PNG. NestJS gọi OCR và chỉ lưu hồ sơ pending khi OCR/validator xử lý thành công."
        headerRight={
          <StatusBadge tone={canUpload ? 'info' : 'neutral'} dot>
            {canUpload
              ? 'Phiên xác thực · được tải lên'
              : 'Phiên xác thực · không có quyền tải lên'}
          </StatusBadge>
        }
      >
        <div className="eir-intake-grid">
          <div className="eir-upload-panel">
            <label className="eir-dropzone session-eir__dropzone">
              <input
                ref={fileInput}
                aria-label="Tệp EIR xác thực"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                className="eir-dropzone__input"
                disabled={!canUpload || busy}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                  uploadKey.current = ''
                  setDuplicateOf(null)
                  setNotice('')
                }}
              />
              <ScanIcon size={22} />
              <span className="dropzone-skeleton__title">
                Kéo thả hoặc chọn chứng từ synthetic PDF/JPEG/PNG
              </span>
              <span className="dropzone-skeleton__desc">
                Tệp được gửi qua NestJS cùng phiên đăng nhập; người tải lên
                không thể tự review hồ sơ của mình.
              </span>
            </label>
            <div className="eir-local-file-box">
              <div>
                {file ? (
                  <>
                    <strong>Tệp đã chọn:</strong> <span>{file.name}</span>
                    <div className="cell-secondary">
                      {file.type || 'Chưa rõ định dạng'} ·{' '}
                      {(file.size / 1024).toFixed(1)} KB
                    </div>
                  </>
                ) : (
                  <span className="cell-secondary">Chưa chọn tệp.</span>
                )}
              </div>
              <div className="eir-local-file-box__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={!canUpload || !file || busy}
                  onClick={() => upload(false)}
                >
                  Tải lên EIR xác thực
                </button>
              </div>
            </div>
            {duplicateOf && file && (
              <div
                className="f4-stale-banner session-eir__duplicate"
                role="alert"
              >
                <div>
                  <strong>Nội dung trùng với hồ sơ đang chờ/đã xác nhận.</strong>{' '}
                  Cùng SHA-256 với{' '}
                  {duplicateOf.length
                    ? duplicateOf
                        .map(
                          (d) =>
                            `${d.id.slice(0, 8)} (${EIR_STATUS_LABELS[d.status] ?? d.status})`,
                        )
                        .join(', ')
                    : 'một hồ sơ khác'}
                  . Chỉ một hồ sơ cùng nội dung được xác nhận và tính thống kê.
                </div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={busy}
                  onClick={() => upload(true)}
                >
                  Vẫn tải lên (bản trùng có chủ đích)
                </button>
              </div>
            )}
            <p className="field-hint">
              Nhãn dữ liệu: synthetic · chỉ dùng trong môi trường kiểm thử cô
              lập.
            </p>
            {!canUpload && (
              <p className="form-note">
                PLANNER cần quyền tải lên và Backend sẵn sàng. Người review
                phải là một tài khoản PLANNER khác người tải lên.
              </p>
            )}
          </div>

          <div className="eir-fixture-panel">
            <div className="eir-queue-bar">
              <div className="eir-queue-bar__head">
                <strong>Hồ sơ PostgreSQL ({documents.length})</strong>
                <span>
                  Chờ duyệt: {statusCount('pending')} · Đã xác nhận:{' '}
                  {statusCount('confirmed')} · Từ chối:{' '}
                  {statusCount('rejected')}
                </span>
              </div>
              <div className="action-row">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={!canRead || busy || loading}
                  onClick={() => {
                    setError('')
                    setLoading(true)
                    setReload((n) => n + 1)
                  }}
                >
                  <RefreshIcon size={14} />
                  <span>Tải lại hồ sơ EIR</span>
                </button>
              </div>
              {!canRead ? (
                <StateNotice
                  kind="empty"
                  title="Chưa có quyền đọc hồ sơ EIR"
                  description="Đăng nhập bằng tài khoản có quyền eir:read để xem danh sách hồ sơ PostgreSQL."
                />
              ) : loading ? (
                <StateNotice
                  kind="loading"
                  title="Đang tải hồ sơ PostgreSQL…"
                  description="Đang đồng bộ hồ sơ EIR của phiên xác thực từ NestJS Backend."
                />
              ) : !documents.length ? (
                <StateNotice
                  kind="empty"
                  title="Chưa có hồ sơ từ uploader xác thực"
                  description="Hồ sơ JSON hoặc legacy không được đưa vào luồng này."
                />
              ) : (
                <div
                  className="eir-queue-list"
                  role="group"
                  aria-label="Hồ sơ EIR xác thực"
                >
                  {documents.map((d) => (
                    <button
                      key={d.document.id}
                      type="button"
                      data-document-id={d.document.id}
                      aria-pressed={d.document.id === selected}
                      className={
                        d.document.id === selected
                          ? 'eir-queue-item eir-queue-item--active'
                          : 'eir-queue-item'
                      }
                      disabled={busy}
                      onClick={() => choose(d)}
                    >
                      <span className="session-eir__queue-text">
                        <span className="eir-queue-item__title">
                          {d.document.originalFilename ?? 'Không có tên tệp'}{d.reviewEligibility.isOwnUpload===true?' · EIR tôi đã tải lên':d.document.status==='pending'?' · Chờ duyệt':''}
                        </span>
                        <span className="cell-secondary">
                          {formatDateTimeVn(d.document.uploadedAt)} (UTC+7)
                        </span>
                      </span>
                      <StatusBadge
                        tone={EIR_RECORD_STATUS_TONE[d.document.status]}
                      >
                        {d.document.status}
                      </StatusBadge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </SectionCard></div>

      {error && (
        <div className="feedback-banner feedback-banner--error" role="alert">
          <AlertCircleIcon size={18} className="feedback-banner__icon" />
          <span className="feedback-banner__text">
            {error}
            {errorIsConflict &&
              ' Hãy tải lại hồ sơ để xem trạng thái mới nhất; hệ thống không tự gửi lại quyết định.'}
          </span>
        </div>
      )}
      {notice && (
        <div className="feedback-banner feedback-banner--success" role="status">
          <CheckCircleIcon size={18} className="feedback-banner__icon" />
          <span className="feedback-banner__text">{notice}</span>
        </div>
      )}

      <div className="eir-demo-grid">
        <SectionCard
          title="2. Xem trước chứng từ gốc"
          description="Đối chiếu số container, giờ sự kiện và loại giao dịch với chứng từ gốc trước khi review."
          headerRight={
            detail ? (
              <StatusBadge tone={DATA_LABEL_META[detail.document.dataLabel].tone}>
                {detail.document.dataLabel}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Chưa chọn</StatusBadge>
            )
          }
        >
          {!detail ? (
            <StateNotice
              kind="empty"
              title="Chưa chọn hồ sơ EIR"
              description="Chọn một hồ sơ trong danh sách Hồ sơ PostgreSQL ở thẻ 1."
            />
          ) : (
            <div className="eir-preview-stack">
              <SessionEirOriginalPreview
                key={detail.document.id}
                detail={detail}
                onInspected={(id) =>
                  setInspected((s) => new Set([...s, id]))
                }
              />
              {detail.duplicates?.duplicateOfId && (
                <p className="form-note" role="status">
                  Bản trùng có chủ đích của hồ sơ{' '}
                  <code>{detail.duplicates.duplicateOfId}</code>.
                </p>
              )}
              <details className="eir-diagnostics" open>
                <summary>Thông tin hồ sơ &amp; lần OCR đã lưu</summary>
                <dl className="detail-list">
                  <div className="detail-row">
                    <dt>Mã hồ sơ</dt>
                    <dd>
                      <code>{detail.document.id}</code>
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>Trạng thái</dt>
                    <dd>
                      <strong>{detail.document.status}</strong>
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>Tệp gốc</dt>
                    <dd>
                      {detail.document.originalFilename ?? 'Không có tên tệp'}
                    </dd>
                  </div>
                  <div className="detail-row">
                    <dt>Nguồn</dt>
                    <dd>{detail.document.dataLabel}</dd>
                  </div>
                  <div className="detail-row">
                    <dt>Tải lên (UTC+7)</dt>
                    <dd>{formatDateTimeVn(detail.document.uploadedAt)}</dd>
                  </div>
                  <div className="detail-row">
                    <dt>SHA-256</dt>
                    <dd className="cell-mono">{detail.document.sha256}</dd>
                  </div>
                  {latestOcr && (
                    <div className="detail-row">
                      <dt>Engine &amp; số trang</dt>
                      <dd>
                        {latestOcr.engine.name} {latestOcr.engine.version} ·{' '}
                        {latestOcr.page_count} trang ·{' '}
                        {EIR_SOURCE_KIND_LABELS[latestOcr.source_kind] ??
                          latestOcr.source_kind}
                      </dd>
                    </div>
                  )}
                </dl>
              </details>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="3. Kết quả đọc OCR, đối soát &amp; xác nhận (F3)"
          description="Sửa trường nếu cần, xác nhận thời điểm trên phiếu, bấm Kiểm tra trước khi Xác nhận hoặc Từ chối."
          headerRight={
            detail ? (
              <StatusBadge
                tone={EIR_RECORD_STATUS_TONE[detail.document.status]}
                dot
              >
                {EIR_STATUS_LABELS[detail.document.status]}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Chưa có hồ sơ</StatusBadge>
            )
          }
        >
          {!detail ? (
            <StateNotice
              kind="empty"
              title="Chưa chọn bản ghi EIR"
              description="Tải lên chứng từ mới hoặc chọn một hồ sơ trong danh sách ở thẻ 1."
            />
          ) : (
            <div className="eir-review-stack">
              <div className="f4-result-badges">
                <StatusBadge tone={canReview ? 'success' : 'neutral'}>
                  {canReview ? 'Phiên được phép review' : 'Chỉ xem'}
                </StatusBadge>
                {validated && (
                  <StatusBadge tone="success">
                    Validator cho phép xác nhận
                  </StatusBadge>
                )}
                {latestOcr?.synthetic_marker_detected && (
                  <StatusBadge tone="warning" dot>
                    SYNTHETIC
                  </StatusBadge>
                )}
              </div>
              {!canReview && (
                <p className="form-note" role="status">
                  {detail.reviewEligibility.reason ??
                    'Phiên hiện tại không có quyền review.'}
                </p>
              )}
              {canReview && !originalInspected && (
                <p className="form-note" role="status">
                  Mở “Xem bản gốc” ở thẻ 2 trước khi xác nhận.
                </p>
              )}
              {draft.map((page) => {
                const record = latestOcr?.records.find(
                  (r) => r.page === page.pageNumber,
                )
                return (
                  <fieldset
                    key={page.pageNumber}
                    className="session-eir__page"
                    hidden={!canReview} disabled={!canReview || busy}
                  >
                    <legend>Trang {page.pageNumber}</legend>
                    <div className="eir-form-grid">
                      {Object.entries(page.editedFields).map(([key, value]) => {
                        const health = fieldHealth(
                          value,
                          record?.needs_review_fields.includes(key) === true,
                          record?.confidence_by_field[key],
                        )
                        return (
                          <label className={FIELD_CARD_CLASS[health]} key={key}>
                            <span className="eir-field-label">
                              <span className="eir-field-title">
                                <i
                                  className={STATUS_DOT_CLASS[health]}
                                  aria-hidden="true"
                                />
                                {labels[key] ?? key}
                              </span>
                              <span
                                className="eir-conf-pill"
                                title={`Trạng thái: ${FIELD_HEALTH_LABEL[health]}`}
                              >
                                conf:{' '}
                                {formatEirConfidence(
                                  record?.confidence_by_field[key],
                                )}
                              </span>
                            </span>
                            <input
                              aria-label={`${labels[key] ?? key} trang ${page.pageNumber}`}
                              className="field-input"
                              type={
                                key === 'event_time_utc'
                                  ? 'datetime-local'
                                  : key === 'teu'
                                    ? 'number'
                                    : 'text'
                              }
                              value={
                                key === 'event_time_utc'
                                  ? value
                                    ? isoToDatetimeLocalVn(String(value))
                                    : ''
                                  : (value ?? '')
                              }
                              onChange={(e) =>
                                edit(
                                  page.pageNumber,
                                  key as keyof EirExtractedFields,
                                  e.target.value,
                                )
                              }
                            />
                          </label>
                        )
                      })}
                    </div>
                    <div className="f4-stale-banner session-eir__confirm">
                      <label className="checkbox-field">
                        <input
                          type="checkbox"
                          checked={page.eventTimeConfirmed}
                          onChange={(e) => {
                            setValidated(false)
                            setDraft((ds) =>
                              ds.map((p) =>
                                p.pageNumber === page.pageNumber
                                  ? { ...p, eventTimeConfirmed: e.target.checked }
                                  : p,
                              ),
                            )
                          }}
                        />
                        <span>
                          Đã kiểm tra thời điểm trên phiếu trang{' '}
                          {page.pageNumber}
                        </span>
                      </label>
                    </div>
                  </fieldset>
                )
              })}
              <p className="field-hint">
                Lưu ý về confidence: đây là điểm thấp nhất của các box OCR trong
                dòng (hoặc 1.00 với PDF có lớp chữ), không phải độ chính xác đã
                hiệu chỉnh.
              </p>
              <label className="form-field">
                <span>Lý do từ chối</span>
                <input
                  aria-label="Lý do từ chối EIR xác thực"
                  className="field-input"
                  value={reason}
                  maxLength={500}
                  hidden={!canReview} disabled={!canReview || busy}
                  placeholder="Ví dụ: ảnh mờ, phiếu sai lô…"
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <div className="eir-actions-bar">
                <button
                  type="button"
                  className="btn btn--secondary"
                  hidden={!canReview} disabled={!canReview || busy || !draft.length}
                  onClick={() => {
                    if (!canReview) return
                    void execute(async () => {
                      const results = await Promise.all(
                        draft.map((p) =>
                          validateSessionEir(
                            detail,
                            p.pageNumber,
                            p.editedFields,
                            p.eventTimeConfirmed,
                          ),
                        ),
                      )
                      if (results.some((r) => r.validation.can_confirm !== true))
                        throw new Error(
                          'Validator chưa cho phép xác nhận. Kiểm tra lại các trường.',
                        )
                      setValidated(true)
                    }, 'Validator đã kiểm tra các trang.')
                  }}
                >
                  Kiểm tra EIR xác thực
                </button>
                <button
                  type="button"
                  className="btn btn--primary"
                  hidden={!canReview}
                  disabled={
                    !canReview ||
                    busy ||
                    !validated ||
                    !originalInspected ||
                    !draft.every((p) => p.eventTimeConfirmed)
                  }
                  onClick={() => {
                    if (
                      canReview &&
                      validated &&
                      originalInspected &&
                      draft.every((p) => p.eventTimeConfirmed)
                    )
                      void execute(
                        () => confirmSessionEir(detail, draft),
                        'Đã xác nhận; status và audit verified đã lưu trong một transaction.',
                      )
                  }}
                >
                  Xác nhận EIR xác thực
                </button>
                <button
                  type="button"
                  className="btn btn--danger"
                  hidden={!canReview} disabled={!canReview || busy || !reason.trim()}
                  onClick={() => {
                    if (canReview && reason.trim())
                      void execute(
                        () => rejectSessionEir(detail, reason),
                        'Đã từ chối; audit verified được lưu cùng trạng thái.',
                      )
                  }}
                >
                  Từ chối EIR xác thực
                </button>
              </div>
              <EirAuditTimeline events={detail.audit} />
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
