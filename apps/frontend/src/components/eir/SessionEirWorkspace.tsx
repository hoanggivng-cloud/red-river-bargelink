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
    <div className="page-stack" data-testid="session-eir-workspace">
      <SectionCard title="EIR PostgreSQL · Phiên xác thực · synthetic">
        <p>
          Luồng kiểm thử riêng: tài khoản tải lên và reviewer tách quyền.
          OCR/validator phải xử lý thành công; đăng nhập không xác minh dữ liệu
          hay phê duyệt vận hành. JSON local-demo vẫn tách biệt, chưa xác minh.
        </p>
        {!canRead && (
          <p role="status">
            Cần phiên Backend có quyền đọc EIR. Luồng này không dùng danh tính
            Demo hoặc dev-token.
          </p>
        )}
        {error && (
          <p role="alert">
            {error} Hãy tải lại hồ sơ khi có xung đột; hệ thống không tự gửi lại
            quyết định.
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        <label className="field">
          <span>Chọn chứng từ synthetic PDF/JPEG/PNG</span>
          <input
            aria-label="Tệp EIR xác thực"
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
        {!canUpload && (
          <p>
            Chỉ OCR_UPLOADER có quyền tải lên; EIR_REVIEWER có quyền review
            riêng.
          </p>
        )}
      </SectionCard>
      <SectionCard title="Hồ sơ chờ review và nhật ký">
        <p>Bản gốc không được lưu để tải lại trong luồng kiểm thử này. Hãy đối chiếu chứng từ gốc riêng; các trường bên dưới là snapshot OCR của đúng SHA-256 đã lưu.</p>
        <button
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
        {loading && <p role="status">Đang tải hồ sơ PostgreSQL…</p>}
        {!loading && canRead && !documents.length && (
          <p>
            Chưa có hồ sơ từ uploader xác thực. Hồ sơ JSON hoặc legacy không
            được đưa vào luồng này.
          </p>
        )}
        <label className="field">
          <span>Hồ sơ PostgreSQL</span>
          <select
            aria-label="Hồ sơ EIR xác thực"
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
        {detail && (
          <>
            <p>
              Mã hồ sơ: <code>{detail.document.id}</code> · Trạng thái:{' '}
              <strong>{detail.document.status}</strong> · Nguồn:{' '}
              {detail.document.dataLabel} · Tải lên:{' '}
              {formatDateTimeVn(detail.document.uploadedAt)} (UTC+7)
            </p>
            {!canReview && (
              <p role="status">
                {detail.reviewEligibility.reason ??
                  'Phiên hiện tại không có quyền review.'}
              </p>
            )}
            {draft.map((page) => (
              <fieldset
                key={page.pageNumber}
                disabled={!canReview || busy}
                style={{ minWidth: 0 }}
              >
                <legend>Trang {page.pageNumber}</legend>
                <div className="form-grid">
                  {Object.entries(page.editedFields).map(([key, value]) => (
                    <label className="field" key={key}>
                      <span>{labels[key] ?? key}</span>
                      <input
                        aria-label={`${labels[key] ?? key} trang ${page.pageNumber}`}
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
                <label>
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
                  />{' '}
                  Đã kiểm tra thời điểm trên phiếu trang {page.pageNumber}
                </label>
              </fieldset>
            ))}
            <button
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
            </button>{' '}
            <button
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
            <label className="field">
              <span>Lý do từ chối</span>
              <input
                aria-label="Lý do từ chối EIR xác thực"
                value={reason}
                maxLength={500}
                disabled={!canReview || busy}
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
            <button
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
            <EirAuditTimeline events={detail.audit} />
          </>
        )}
      </SectionCard>
    </div>
  )
}
