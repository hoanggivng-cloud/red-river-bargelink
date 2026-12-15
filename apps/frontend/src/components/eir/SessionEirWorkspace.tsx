import { useEffect, useRef, useState } from 'react'
import { useAuthSession } from '../../context/useAuthSession'
import { sessionEirAccess } from '../../context/eirSessionAccess'
import { useDataMode } from '../../context/useDataMode'
import { formatApiError } from '../../api/client'
import {
  confirmSessionEir,
  listSessionEirs,
  rejectSessionEir,
  uploadSessionEir,
  validateSessionEir,
  type SessionEirDetail,
} from '../../api/eirSession'
import type { EirExtractedFields } from '../../types/eir'
import { SectionCard } from '../ui/SectionCard'
import { EirAuditTimeline } from './EirAuditTimeline'
import { AlertCircleIcon, CheckCircleIcon } from '../icons/AppIcons'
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
    [notice, setNotice] = useState(''),
    [reload, setReload] = useState(0)
  const epoch = useRef(0)
  const detail = documents.find((d) => d.document.id === selected)
  const canReview =
    hasReview &&
    detail?.reviewEligibility?.canReview === true &&
    detail.document.status === 'pending'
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
  ) {
    if (busy) return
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
      setNotice(message)
    } catch (e) {
      if (epoch.current === version) {
        setError(formatApiError(e).message)
        setValidated(false)
      }
    } finally {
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
  return (
    <div className="page-stack session-eir" data-testid="session-eir-workspace">
      <SectionCard title="EIR PostgreSQL · Phiên xác thực · synthetic">
        <div className="session-eir__body">
          <p className="field-hint">
            Luồng kiểm thử riêng: tài khoản tải lên và reviewer tách quyền.
            OCR/validator phải xử lý thành công; đăng nhập không xác minh dữ liệu
            hay phê duyệt vận hành. JSON local-demo vẫn tách biệt, chưa xác minh.
          </p>
          {!canRead && (
            <p className="form-note" role="status">
              Cần phiên Backend có quyền đọc EIR. Luồng này không dùng danh tính
              Demo hoặc dev-token.
            </p>
          )}
          {error && (
            <div
              className="feedback-banner feedback-banner--error"
              role="alert"
            >
              <span className="feedback-banner__icon" aria-hidden="true">
                <AlertCircleIcon size={18} />
              </span>
              <p className="feedback-banner__text">
                {error} Hãy tải lại hồ sơ khi có xung đột; hệ thống không tự gửi
                lại quyết định.
              </p>
            </div>
          )}
          {notice && (
            <div
              className="feedback-banner feedback-banner--success"
              role="status"
            >
              <span className="feedback-banner__icon" aria-hidden="true">
                <CheckCircleIcon size={18} />
              </span>
              <p className="feedback-banner__text">{notice}</p>
            </div>
          )}
          <div className="session-eir__upload">
            <label className="form-field">
              <span>Chọn chứng từ synthetic PDF/JPEG/PNG</span>
              <input
                aria-label="Tệp EIR xác thực"
                className="field-input session-eir__file"
                type="file"
                accept="application/pdf,image/jpeg,image/png"
                disabled={!canUpload || busy}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null)
                  setNotice('')
                }}
              />
            </label>
            <button
              type="button"
              className="btn btn--primary"
              disabled={!canUpload || !file || busy}
              onClick={() => {
                if (canUpload && file)
                  void execute(
                    () => uploadSessionEir(file),
                    'Đã lưu hồ sơ pending và uploader từ session PostgreSQL.',
                  )
              }}
            >
              Tải lên EIR xác thực
            </button>
          </div>
          {!canUpload && (
            <p className="field-hint">
              Chỉ OCR_UPLOADER có quyền tải lên; EIR_REVIEWER có quyền review
              riêng.
            </p>
          )}
        </div>
      </SectionCard>
      <SectionCard title="Hồ sơ chờ review và nhật ký">
        <div className="session-eir__body">
          <p className="field-hint">
            Bản gốc không được lưu để tải lại trong luồng kiểm thử này. Hãy đối
            chiếu chứng từ gốc riêng; các trường bên dưới là snapshot OCR của
            đúng SHA-256 đã lưu.
          </p>
          <div className="session-eir__toolbar">
            <label className="form-field">
              <span>Hồ sơ PostgreSQL</span>
              <select
                aria-label="Hồ sơ EIR xác thực"
                className="field-select"
                value={selected}
                disabled={busy || !canRead}
                onChange={(e) =>
                  choose(documents.find((d) => d.document.id === e.target.value))
                }
              >
                <option value="">Chọn hồ sơ</option>
                {documents.map((d) => (
                  <option key={d.document.id} value={d.document.id}>
                    {d.document.originalFilename} · {d.document.status}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!canRead || busy || loading}
              onClick={() => {
                setError('')
                setLoading(true)
                setReload((n) => n + 1)
              }}
            >
              Tải lại hồ sơ EIR
            </button>
          </div>
          {canRead && loading && (
            <p className="field-hint" role="status">
              Đang tải hồ sơ PostgreSQL…
            </p>
          )}
          {!loading && canRead && !documents.length && (
            <p className="form-note">
              Chưa có hồ sơ từ uploader xác thực. Hồ sơ JSON hoặc legacy không
              được đưa vào luồng này.
            </p>
          )}
          {detail && (
            <>
              <dl className="session-eir__meta">
                <div>
                  <dt>Mã hồ sơ</dt>
                  <dd>
                    <code>{detail.document.id}</code>
                  </dd>
                </div>
                <div>
                  <dt>Trạng thái</dt>
                  <dd>
                    <strong>{detail.document.status}</strong>
                  </dd>
                </div>
                <div>
                  <dt>Nguồn</dt>
                  <dd>{detail.document.dataLabel}</dd>
                </div>
                <div>
                  <dt>Tải lên</dt>
                  <dd>{formatDateTimeVn(detail.document.uploadedAt)} (UTC+7)</dd>
                </div>
              </dl>
              {!canReview && (
                <p className="form-note" role="status">
                  {detail.reviewEligibility.reason ??
                    'Phiên hiện tại không có quyền review.'}
                </p>
              )}
              {draft.map((page) => (
                <fieldset
                  key={page.pageNumber}
                  className="session-eir__page"
                  disabled={!canReview || busy}
                >
                  <legend>Trang {page.pageNumber}</legend>
                  <div className="session-eir__fields">
                    {Object.entries(page.editedFields).map(([key, value]) => (
                      <label className="form-field" key={key}>
                        <span>{labels[key] ?? key}</span>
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
                    ))}
                  </div>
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
                      Đã kiểm tra thời điểm trên phiếu trang {page.pageNumber}
                    </span>
                  </label>
                </fieldset>
              ))}
              <div className="action-row session-eir__actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={!canReview || busy || !draft.length}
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
                  disabled={
                    !canReview ||
                    busy ||
                    !validated ||
                    !draft.every((p) => p.eventTimeConfirmed)
                  }
                  onClick={() => {
                    if (
                      canReview &&
                      validated &&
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
              </div>
              <div className="session-eir__reject">
                <label className="form-field">
                  <span>Lý do từ chối</span>
                  <input
                    aria-label="Lý do từ chối EIR xác thực"
                    className="field-input"
                    value={reason}
                    maxLength={500}
                    disabled={!canReview || busy}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={!canReview || busy || !reason.trim()}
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
              <div className="session-eir__audit">
                <EirAuditTimeline events={detail.audit} />
              </div>
            </>
          )}
        </div>
      </SectionCard>
    </div>
  )
}
