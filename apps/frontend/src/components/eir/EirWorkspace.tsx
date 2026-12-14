import { useEffect, useRef, useState } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import { MOCK_EIR_SCENARIOS } from '../../data/mockEirFixtures'
import { DATA_LABEL_META } from '../../types/catalog'
import {
  EIR_SOURCE_KIND_LABELS,
  EIR_STATUS_LABELS,
  EIR_TRANSACTION_LABELS,
  EIR_TRANSACTION_TYPES,
  EIR_VEHICLE_MODE_LABELS,
  EIR_VEHICLE_MODES,
  type EirDocumentItem,
  type EirExtractedFields,
  type EirRecord,
  type MockEirScenarioKey,
} from '../../types/eir'
import type { ShipmentRecord } from '../../types/shipments'
import { validateClientEirUpload } from '../../utils/eirValidation'
import {
  datetimeLocalVnToIso,
  formatDateTimeVn,
  formatShortEntityId,
  isoToDatetimeLocalVn,
} from '../../utils/formatters'
import {
  AlertCircleIcon,
  CheckCircleIcon,
  InfoIcon,
  RefreshIcon,
  ScanIcon,
} from '../icons/AppIcons'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge, type BadgeTone } from '../ui/StatusBadge'
import { formatPercentVi } from '../../utils/numberFormat'
import { resolveEirBrowserUpload } from '../../utils/eirUploadAvailability'

const RECORD_STATUS_TONE: Record<EirRecord['status'], BadgeTone> = {
  pending: 'warning',
  confirmed: 'success',
  rejected: 'danger',
}

const FIELD_LABELS: Record<string, string> = {
  container_number: 'Số container (ISO 6346)',
  size_type_code: 'Mã kích cỡ / loại',
  teu: 'Quy đổi TEU',
  issuer_code: 'Đơn vị phát hành',
  transaction_type: 'Loại giao dịch',
  event_time_utc: 'Thời điểm thực tế',
  event_time_raw: 'Chuỗi thời gian gốc trên phiếu',
  vehicle_mode: 'Phương thức vận chuyển',
}

type LocalUploadState = {
  filename: string
  sizeBytes: number
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
  kindLabel: string
  previewUrl: string
}

function toStrictUtcSeconds(localValue: string): string | null {
  const iso = datetimeLocalVnToIso(localValue)
  if (!iso) return null
  return iso.replace(/\.\d{3}Z$/, 'Z')
}

function formatConfidence(score: number | undefined): string {
  if (score === undefined || !Number.isFinite(score)) return 'không có'
  return formatPercentVi(Math.max(0, Math.min(1, score)) * 100, 0)
}

export function EirWorkspace() {
  const { dataService, dataMode, mockSimulation, capabilities } = useDataMode()
  const browserUpload = resolveEirBrowserUpload(capabilities)

  const [documents, setDocuments] = useState<EirDocumentItem[]>([])
  const [shipments, setShipments] = useState<ShipmentRecord[]>([])
  const [loadError, setLoadError] = useState<{
    title: string
    message: string
  } | null>(null)
  const [loadedKey, setLoadedKey] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const [selectedDocId, setSelectedDocId] = useState('')
  const [selectedPage, setSelectedPage] = useState(1)
  const [selectedScenario, setSelectedScenario] =
    useState<MockEirScenarioKey>('valid_icd_barge')

  const [draftFields, setDraftFields] = useState<EirExtractedFields | null>(
    null,
  )
  const [draftShipmentId, setDraftShipmentId] = useState<string>('')
  const [rejectionReason, setRejectionReason] = useState('')
  const [needsRevalidation, setNeedsRevalidation] = useState(false)

  const [localUpload, setLocalUpload] = useState<LocalUploadState | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [submittingAction, setSubmittingAction] = useState<
    'fixture' | 'validate' | 'confirm' | 'reject' | null
  >(null)
  const [actionError, setActionError] = useState<{
    title: string
    message: string
  } | null>(null)
  const [actionNotice, setActionNotice] = useState<{
    tone: 'success' | 'info' | 'warning'
    text: string
  } | null>(null)

  const depsKey = `${dataMode}-${mockSimulation}-${reloadTick}`
  const loadingList = loadedKey !== depsKey
  const uploadSelection = useRef(0)

  useEffect(() => {
    return () => {
      uploadSelection.current += 1
    }
  }, [])

  // Ensure object URL created for local preview is always revoked on change or unmount.
  useEffect(() => {
    const url = localUpload?.previewUrl
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  }, [localUpload])

  useEffect(() => {
    const controller = new AbortController()
    if (dataMode === 'api') {
      dataService
        .listShipments({ page: 1, limit: 100 }, controller.signal)
        .then((shpRes) => {
          if (controller.signal.aborted) return
          setShipments(shpRes.data)
          setDocuments([])
          setLoadError(null)
          setLoadedKey(depsKey)
        })
        .catch((error: unknown) => {
          if (isAbortError(error) || controller.signal.aborted) return
          setShipments([])
          setDocuments([])
          setLoadError(null)
          setLoadedKey(depsKey)
        })
      return () => controller.abort()
    }

    Promise.all([
      dataService.listEirDocuments(controller.signal),
      dataService.listShipments({ page: 1, limit: 100 }, controller.signal),
    ])
      .then(([docs, shpRes]) => {
        if (controller.signal.aborted) return
        setDocuments(docs)
        setShipments(shpRes.data)
        setLoadError(null)
        setLoadedKey(depsKey)
        if (docs.length > 0) {
          const first = docs[0]
          setSelectedDocId(first.id)
          const firstRec = first.extract.records[0]
          setSelectedPage(firstRec?.page ?? 1)
          setDraftFields(
            firstRec ? structuredClone(firstRec.extracted_fields) : null,
          )
          setDraftShipmentId(first.shipmentId ?? '')
          setNeedsRevalidation(false)
        } else {
          setSelectedDocId('')
          setDraftFields(null)
          setDraftShipmentId('')
        }
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        const formatted = formatApiError(error)
        setDocuments([])
        setLoadError({ title: formatted.title, message: formatted.message })
        setLoadedKey(depsKey)
      })

    return () => controller.abort()
  }, [dataMode, dataService, depsKey])

  const activeDoc = documents.find((d) => d.id === selectedDocId) ?? null
  const activeRecord =
    activeDoc?.extract.records.find((r) => r.page === selectedPage) ??
    activeDoc?.extract.records[0] ??
    null

  const selectDocument = (doc: EirDocumentItem, page = 1) => {
    const rec =
      doc.extract.records.find((r) => r.page === page) ?? doc.extract.records[0]
    uploadSelection.current += 1
    setLocalUpload(null)
    setUploadError(null)
    setActionError(null)
    setActionNotice(null)
    setSelectedDocId(doc.id)
    setSelectedPage(rec?.page ?? 1)
    setDraftFields(rec ? structuredClone(rec.extracted_fields) : null)
    setDraftShipmentId(doc.shipmentId ?? '')
    setRejectionReason(doc.rejectionReason ?? '')
    setNeedsRevalidation(false)
  }

  const updateDraftField = <K extends keyof EirExtractedFields>(
    key: K,
    value: EirExtractedFields[K],
  ) => {
    setDraftFields((prev) => {
      if (!prev) return prev
      return { ...prev, [key]: value }
    })
    setNeedsRevalidation(true)
    setActionError(null)
    setActionNotice(null)
  }

  const handleLocalFileChange = async (file: File | null) => {
    if (!file) return
    const selection = ++uploadSelection.current
    setLocalUpload(null)
    setUploadError(null)
    setActionError(null)
    setActionNotice(null)

    const check = await validateClientEirUpload(file)
    if (selection !== uploadSelection.current) return
    if (!check.ok) {
      setUploadError(`[${check.code}] ${check.message}`)
      return
    }

    const previewUrl = URL.createObjectURL(file)
    setLocalUpload({
      filename: file.name,
      sizeBytes: file.size,
      mimeType: check.detectedMimeType,
      kindLabel: check.kindLabel,
      previewUrl,
    })
  }

  const handleLoadMockScenario = async (scenario = selectedScenario) => {
    if (submittingAction) return
    setSubmittingAction('fixture')
    setActionError(null)
    setActionNotice(null)
    setUploadError(null)
    try {
      const doc = await dataService.loadEirFixtureScenario(scenario)
      setDocuments((prev) => {
        const idx = prev.findIndex((item) => item.id === doc.id)
        if (idx >= 0) {
          const copy = [...prev]
          copy[idx] = doc
          return copy
        }
        return [doc, ...prev]
      })
      selectDocument(doc, doc.extract.records[0]?.page ?? 1)
      setActionNotice({
        tone: 'info',
        text: `Đã nạp mẫu synthetic TV3 (${doc.extract.file_id}) ở trạng thái pending.`,
      })
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setActionError({ title: formatted.title, message: formatted.message })
    } finally {
      setSubmittingAction(null)
    }
  }

  const handleRevalidate = async () => {
    if (submittingAction || !activeDoc || !activeRecord || !draftFields) return
    setSubmittingAction('validate')
    setActionError(null)
    setActionNotice(null)
    try {
      const res = await dataService.validateEirRecord(
        activeDoc.id,
        activeRecord.page,
        draftFields,
      )
      setDocuments((prev) =>
        prev.map((doc) => {
          if (doc.id !== activeDoc.id) return doc
          return {
            ...doc,
            extract: {
              ...doc.extract,
              records: doc.extract.records.map((rec) =>
                rec.page !== activeRecord.page
                  ? rec
                  : {
                      ...rec,
                      extracted_fields: structuredClone(draftFields),
                      validation_errors: res.validation_errors,
                      suggestions: res.suggestions,
                      can_confirm: res.can_confirm,
                      needs_review_fields: res.validation_errors.map(
                        (e) => e.field,
                      ),
                    },
              ),
            },
          }
        }),
      )
      setNeedsRevalidation(false)
      setActionNotice({
        tone: res.can_confirm ? 'success' : 'warning',
        text: res.can_confirm
          ? 'Đã kiểm tra lại: không còn lỗi chặn (can_confirm = true). Có thể xác nhận phiếu.'
          : 'Đã kiểm tra lại: vẫn còn lỗi chặn (can_confirm = false), chưa thể xác nhận.',
      })
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setActionError({ title: formatted.title, message: formatted.message })
    } finally {
      setSubmittingAction(null)
    }
  }

  const handleDecision = async (decision: 'confirmed' | 'rejected') => {
    if (submittingAction || !activeDoc || !activeRecord) return
    setSubmittingAction(decision === 'confirmed' ? 'confirm' : 'reject')
    setActionError(null)
    setActionNotice(null)
    try {
      const updated = await dataService.decideEirRecord(
        activeDoc.id,
        activeRecord.page,
        decision,
        {
          shipmentId: draftShipmentId || null,
          reason: decision === 'rejected' ? rejectionReason : null,
        },
      )
      setDocuments((prev) =>
        prev.map((doc) => (doc.id === updated.id ? updated : doc)),
      )
      setActionNotice({
        tone: decision === 'confirmed' ? 'success' : 'warning',
        text:
          decision === 'confirmed'
            ? 'Đã xác nhận phiếu mẫu trong trình duyệt (mô phỏng, không lưu lên máy chủ).'
            : 'Đã đánh dấu từ chối phiếu mẫu trong trình duyệt (mô phỏng, không lưu lên máy chủ).',
      })
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setActionError({ title: formatted.title, message: formatted.message })
    } finally {
      setSubmittingAction(null)
    }
  }

  const blockingErrors =
    activeRecord?.validation_errors.filter((e) => e.blocking) ?? []
  const warningItems =
    activeRecord?.validation_errors.filter((e) => !e.blocking) ?? []

  // Browser review decisions exist only as an in-browser simulation; Backend
  // EIR mutations are locked server-side (no operator authentication).
  const canDecideInBrowser = dataMode === 'mock'
  const canClickConfirm =
    canDecideInBrowser &&
    Boolean(activeRecord) &&
    activeRecord?.status === 'pending' &&
    !needsRevalidation &&
    Boolean(activeRecord?.can_confirm) &&
    blockingErrors.length === 0 &&
    submittingAction === null

  const pendingCount = documents.filter((d) =>
    d.extract.records.some((r) => r.status === 'pending'),
  ).length
  const confirmedCount = documents.filter((d) =>
    d.extract.records.some((r) => r.status === 'confirmed'),
  ).length
  const rejectedCount = documents.filter((d) =>
    d.extract.records.some((r) => r.status === 'rejected'),
  ).length

  return (
    <div className="page-stack">
      <div className="f4-contract-notice" role="note">
        <InfoIcon size={18} />
        <div>
          {dataMode === 'mock' ? (
            <>
              <strong>Chế độ mô phỏng:</strong> Bạn có thể tập dượt bước người duyệt trên các phiếu mẫu synthetic. Xác nhận hoặc từ chối chỉ thay đổi bản ghi mẫu trong trình duyệt, không gửi lên máy chủ và mất khi đặt lại dữ liệu.
            </>
          ) : (
            <>
              <strong>Chế độ Backend · chỉ đọc:</strong> Trang này chỉ kiểm tra tệp ngay trên trình duyệt, không tải lên. Kết quả OCR đã lưu nằm ở mục «Hồ sơ đã lưu». Tải lên, xác nhận và từ chối qua trình duyệt bị khóa vì chưa có xác thực người vận hành.
            </>
          )}
        </div>
      </div>

      <SectionCard
        title="Tiếp nhận chứng từ EIR &amp; chọn mẫu TV3"
        description="Hỗ trợ PDF, JPEG, PNG tối đa 10 MB (PDF ≤ 10 trang, ảnh ≤ 25 MP), xác định định dạng bằng magic bytes."
        headerRight={
          dataMode === 'mock' ? (
            <StatusBadge tone="warning" dot>
            Dữ liệu mô phỏng · synthetic
            </StatusBadge>
          ) : (
            <StatusBadge tone="warning">Chỉ xem trước · không gửi tệp</StatusBadge>
          )
        }
      >
        <div className="eir-intake-grid">
          <div className="eir-upload-panel">
            <label className="eir-dropzone">
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                className="eir-dropzone__input"
                disabled={submittingAction !== null}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  void handleLocalFileChange(file)
                  e.target.value = ''
                }}
              />
              <ScanIcon size={22} />
              <span className="dropzone-skeleton__title">
                Chọn chứng từ EIR cục bộ (PDF, JPEG, PNG)
              </span>
              <span className="dropzone-skeleton__desc">
                Kiểm tra dung lượng ≤ 10 MB, ảnh ≤ 25 MP và magic bytes ngay tại
                trình duyệt.
              </span>
            </label>

            {uploadError && (
              <div className="form-error-banner" role="alert">
                <AlertCircleIcon size={16} />
                <span>{uploadError}</span>
              </div>
            )}

            {localUpload && (
              <div className="eir-local-file-box">
                <div>
                  <strong>Tệp cục bộ đang xem trước:</strong>{' '}
                  <span>{localUpload.filename}</span>
                  <div className="cell-secondary">
                    {localUpload.kindLabel} ·{' '}
                    {(localUpload.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div className="eir-local-file-box__actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setLocalUpload(null)}
                  >
                    Đóng xem trước
                  </button>
                </div>
              </div>
            )}

            {dataMode === 'api' && (
              <EirUploadStages
                hasLocalFile={Boolean(localUpload)}
                uploadReason={browserUpload.reason}
              />
            )}

            {localUpload && dataMode === 'mock' && (
              <div className="f4-stale-banner" role="note">
                <InfoIcon size={16} />
                <span>
                  Tệp cục bộ đã qua kiểm tra định dạng/magic bytes ở trình
                  duyệt. Chế độ mô phỏng không chạy OCR nên{' '}
                  <strong>không giả vờ trích xuất nội dung tệp vừa tải lên</strong>
                  ; hãy dùng khu vực mẫu EIR synthetic của TV3 bên cạnh để kiểm
                  thử kết quả OCR.
                </span>
              </div>
            )}
          </div>

          <div className="eir-fixture-panel">
            {dataMode === 'mock' ? (
              <>
                <label className="form-field">
                  <span>Nạp kịch bản từ fixture / ví dụ của TV3</span>
                  <div className="eir-scenario-row">
                    <select
                      className="field-select"
                      value={selectedScenario}
                      disabled={submittingAction !== null}
                      onChange={(e) =>
                        setSelectedScenario(
                          e.target.value as MockEirScenarioKey,
                        )
                      }
                    >
                      {MOCK_EIR_SCENARIOS.map((sc) => (
                        <option key={sc.key} value={sc.key}>
                          {sc.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={submittingAction !== null}
                      onClick={() => void handleLoadMockScenario()}
                    >
                      {submittingAction === 'fixture'
                        ? 'Đang nạp…'
                        : 'Nạp kịch bản'}
                    </button>
                  </div>
                  <span className="field-hint">
                    {
                      MOCK_EIR_SCENARIOS.find(
                        (sc) => sc.key === selectedScenario,
                      )?.description
                    }
                  </span>
                </label>

                <div className="eir-queue-bar">
                  <div className="eir-queue-bar__head">
                    <strong>
                      Danh sách phiếu trong phiên Mock ({documents.length})
                    </strong>
                    <span>
                      Chờ xác nhận: {pendingCount} · Đã xác nhận:{' '}
                      {confirmedCount} · Từ chối: {rejectedCount}
                    </span>
                  </div>
                  {loadingList ? (
                    <StateNotice
                      kind="loading"
                      title="Đang tải danh sách phiếu EIR…"
                      description="Đang tải các hồ sơ mô phỏng trong phiên này."
                    />
                  ) : loadError ? (
                    <StateNotice
                      kind="error"
                      title={loadError.title}
                      description={loadError.message}
                      actionLabel="Thử lại"
                      onAction={() => setReloadTick((t) => t + 1)}
                    />
                  ) : documents.length === 0 ? (
                    <StateNotice
                      kind="empty"
                      title="Chưa có phiếu EIR nào trong danh sách"
                      description="Chọn một kịch bản fixture TV3 phía trên và bấm Nạp kịch bản."
                    />
                  ) : (
                    <div className="eir-queue-list">
                      {documents.map((doc) => {
                        const firstRec = doc.extract.records[0]
                        const recStatus = firstRec?.status ?? 'pending'
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            className={
                              doc.id === activeDoc?.id && !localUpload
                                ? 'eir-queue-item eir-queue-item--active'
                                : 'eir-queue-item'
                            }
                            onClick={() => selectDocument(doc)}
                          >
                            <span className="eir-queue-item__title">
                              {doc.title}
                            </span>
                            <StatusBadge tone={RECORD_STATUS_TONE[recStatus]}>
                              {recStatus}
                            </StatusBadge>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <StateNotice
                kind="empty"
                title="Chưa có bản ghi mô phỏng trong phiên này"
                description="Hồ sơ OCR đã lưu từ Backend được xem riêng trong mục «Hồ sơ đã lưu». Chế độ xem trước không gửi tài liệu lên máy chủ."
              />
            )}
          </div>
        </div>
      </SectionCard>

      {actionError && (
        <StateNotice
          kind="error"
          title={actionError.title}
          description={actionError.message}
          actionLabel={dataMode === 'mock' ? 'Thử lại' : undefined}
          onAction={
            dataMode === 'mock'
              ? () => {
                  void handleLoadMockScenario()
                }
              : undefined
          }
        />
      )}

      <div className="two-col-grid">
        <SectionCard
          title="Xem trước chứng từ gốc"
          description="Hiển thị song song bên trái để đối chiếu trực quan số container, giờ sự kiện và loại giao dịch."
          headerRight={
            localUpload ? (
              <StatusBadge tone="info">Tệp cục bộ</StatusBadge>
            ) : activeDoc ? (
              <StatusBadge tone={DATA_LABEL_META[activeDoc.dataLabel].tone}>
                {activeDoc.dataLabel}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Chưa chọn</StatusBadge>
            )
          }
        >
          {localUpload ? (
            <div className="eir-preview-stack">
              <div className="eir-preview-frame">
                {localUpload.mimeType === 'application/pdf' ? (
                  <iframe
                    src={localUpload.previewUrl}
                    title={`Xem trước PDF ${localUpload.filename}`}
                    className="eir-preview-frame__pdf"
                  />
                ) : (
                  <img
                    src={localUpload.previewUrl}
                    alt={`Xem trước ảnh ${localUpload.filename}`}
                    className="eir-preview-frame__img"
                  />
                )}
              </div>
              <p className="field-hint">
                Bản xem trước cục bộ qua Blob URL tạm (tự động giải phóng khi
                đổi file hoặc rời màn hình).
              </p>
            </div>
          ) : activeDoc ? (
            <div className="eir-preview-stack">
              {activeDoc.previewUrl ? (
                <div className="eir-preview-frame">
                  {activeDoc.previewMimeType === 'application/pdf' ? (
                    <iframe
                      src={activeDoc.previewUrl}
                      title={`Xem trước ${activeDoc.originalFilename ?? activeDoc.title}`}
                      className="eir-preview-frame__pdf"
                    />
                  ) : (
                    <img
                      src={activeDoc.previewUrl}
                      alt={`Xem trước ${activeDoc.originalFilename ?? activeDoc.title}`}
                      className="eir-preview-frame__img"
                    />
                  )}
                </div>
              ) : null}
              {activeDoc.previewUrl ? (
                <a
                  className="field-hint"
                  href={activeDoc.previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Mở tệp chứng từ mẫu trong tab mới (nếu khung xem trước không hiển thị)
                </a>
              ) : (
                <StateNotice
                  kind="empty"
                  title="Hồ sơ mẫu không có tệp chứng từ đính kèm"
                  description="Các trường trích xuất bên dưới là dữ liệu synthetic; không có bản PDF hoặc ảnh gốc để xem trước."
                />
              )}

              <details className="eir-diagnostics">
                <summary>Chi tiết nguồn và xử lý OCR</summary>
                <dl className="detail-list">
                <div className="detail-row">
                  <dt>Nguồn mẫu TV3</dt>
                  <dd className="cell-mono">{activeDoc.sourceFixtureRef}</dd>
                </div>
                <div className="detail-row">
                  <dt>Loại đầu vào (source_kind)</dt>
                  <dd>{EIR_SOURCE_KIND_LABELS[activeDoc.extract.source_kind]}</dd>
                </div>
                <div className="detail-row">
                  <dt>Engine &amp; số trang</dt>
                  <dd>
                    {activeDoc.extract.engine.name}{' '}
                    {activeDoc.extract.engine.version} ·{' '}
                    {activeDoc.extract.page_count} trang
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Dấu synthetic trên phiếu</dt>
                  <dd>
                    {activeDoc.extract.synthetic_marker_detected
                      ? 'Có (SYNTHETIC / MẪU MÔ PHỎNG)'
                      : 'Không phát hiện'}
                  </dd>
                </div>
                </dl>
              </details>
            </div>
          ) : (
            <StateNotice
              kind="empty"
              title="Chưa có phiếu EIR để xem trước"
              description={
                dataMode === 'api'
                  ? 'Bạn có thể chọn file PDF/JPEG/PNG ở khung phía trên để kiểm tra định dạng và xem trước cục bộ.'
                  : 'Chọn một phiếu từ danh sách hoặc nạp kịch bản mẫu TV3 ở khung trên.'
              }
            />
          )}
        </SectionCard>

        <SectionCard
          title="Dữ liệu trích xuất &amp; xác nhận (F3)"
          description={
            dataMode === 'mock'
              ? 'Sửa các trường OCR của phiếu mẫu, bấm kiểm tra lại trước khi xác nhận hoặc từ chối (chỉ trong trình duyệt).'
              : 'Ở chế độ Backend, trình duyệt không sửa hay xác nhận phiếu. Kết quả OCR thật của hồ sơ đã lưu nằm ở mục «Hồ sơ đã lưu».'
          }
          headerRight={
            activeRecord ? (
              <StatusBadge tone={RECORD_STATUS_TONE[activeRecord.status]} dot>
                {EIR_STATUS_LABELS[activeRecord.status]}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Chưa có bản ghi</StatusBadge>
            )
          }
        >
          {localUpload ? (
            <StateNotice
              kind="empty"
              title={
                dataMode === 'api'
                  ? 'Chưa có kết quả OCR cho tệp này'
                  : 'Tệp cục bộ chỉ xem trước tại trình duyệt'
              }
              description={
                dataMode === 'api'
                  ? 'Tệp chỉ được kiểm tra và xem trước trên trình duyệt, chưa được gửi lên máy chủ nên OCR chưa chạy và không có trường trích xuất. Hồ sơ đã được OCR nằm ở mục «Hồ sơ đã lưu».'
                  : 'Để xem và kiểm thử trường trích xuất OCR, hãy chọn một mẫu EIR synthetic trong danh sách phiên Mock phía trên.'
              }
            />
          ) : !activeDoc || !activeRecord || !draftFields ? (
            <StateNotice
              kind="empty"
              title={
                dataMode === 'api'
                  ? 'Chưa có bản ghi xem trước trong phiên này'
                  : 'Chưa chọn bản ghi EIR'
              }
              description={
                dataMode === 'api'
                  ? 'Hồ sơ EIR đã lưu và kết quả OCR thật hiển thị trong mục «Hồ sơ đã lưu».'
                  : 'Chọn một phiếu EIR trong hàng đợi phía trên để xem, chỉnh sửa và xác nhận.'
              }
            />
          ) : (
            <div className="eir-review-stack">
              {activeDoc.extract.records.length > 1 && (
                <div className="eir-pages-bar" role="tablist">
                  {activeDoc.extract.records.map((rec) => (
                    <button
                      key={rec.page}
                      type="button"
                      role="tab"
                      aria-selected={rec.page === activeRecord.page}
                      className={
                        rec.page === activeRecord.page
                          ? 'segmented__btn segmented__btn--active'
                          : 'segmented__btn'
                      }
                      onClick={() => selectDocument(activeDoc, rec.page)}
                    >
                      Trang {rec.page} ({rec.status})
                    </button>
                  ))}
                </div>
              )}

              <div className="f4-result-badges">
                <StatusBadge
                  tone={activeRecord.can_confirm ? 'success' : 'danger'}
                >
                  {activeRecord.can_confirm
                    ? 'Đã qua bước kiểm tra'
                    : 'Còn lỗi cần xử lý'}
                </StatusBadge>
                {activeDoc.extract.synthetic_marker_detected && (
                  <StatusBadge tone="warning" dot>
                    SYNTHETIC / MOCK
                  </StatusBadge>
                )}
              </div>

              {actionNotice && (
                <div
                  className={
                    actionNotice.tone === 'success'
                      ? 'feedback-banner feedback-banner--success'
                      : 'f4-stale-banner'
                  }
                  role="status"
                >
                  {actionNotice.tone === 'success' ? (
                    <CheckCircleIcon size={16} />
                  ) : (
                    <InfoIcon size={16} />
                  )}
                  <span>{actionNotice.text}</span>
                </div>
              )}

              {needsRevalidation && activeRecord.status === 'pending' && (
                <div className="f4-warning-box" role="status">
                  <AlertCircleIcon size={18} />
                  <div>
                    <p className="f4-warning-box__title">
                      Dữ liệu đã chỉnh sửa — bắt buộc kiểm tra lại
                    </p>
                    <p className="f4-warning-box__desc">
                      Sau khi sửa trường dữ liệu, hãy bấm{' '}
                      <strong>Kiểm tra lại</strong> để cập nhật các lỗi xác thực{' '}
                      trước khi xác nhận.
                    </p>
                  </div>
                </div>
              )}

              {blockingErrors.length > 0 && (
                <div className="eir-errors-box" role="alert">
                  <strong>
                    Lỗi chặn xác nhận ({blockingErrors.length} lỗi blocking):
                  </strong>
                  <ul>
                    {blockingErrors.map((err, idx) => (
                      <li key={`${err.field}-${err.code}-${idx}`}>
                        <code>{err.code}</code> ·{' '}
                        <strong>{FIELD_LABELS[err.field] ?? err.field}:</strong>{' '}
                        {err.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {warningItems.length > 0 && (
                <div className="f4-stale-banner" role="status">
                  <InfoIcon size={16} />
                  <div>
                    <strong>
                      Cảnh báo không chặn ({warningItems.length}, blocking =
                      false):
                    </strong>
                    <ul className="eir-inline-list">
                      {warningItems.map((warn, idx) => (
                        <li key={`${warn.field}-${warn.code}-${idx}`}>
                          <code>{warn.code}</code> ·{' '}
                          {FIELD_LABELS[warn.field] ?? warn.field}:{' '}
                          {warn.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {activeRecord.suggestions.length > 0 && (
                <div className="eir-suggestions-box">
                  <strong>
                    Gợi ý sửa ký tự dễ nhầm (không tự động áp dụng):
                  </strong>
                  {activeRecord.suggestions.map((sug, idx) => (
                    <div
                      key={`${sug.field}-${sug.value}-${idx}`}
                      className="eir-suggestion-row"
                    >
                      <div>
                        <span>
                          {FIELD_LABELS[sug.field] ?? sug.field} →{' '}
                          <code className="code-pill">{sug.value}</code>
                        </span>
                        <div className="cell-secondary">{sug.reason}</div>
                      </div>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        disabled={
                          activeRecord.status !== 'pending' ||
                          submittingAction !== null
                        }
                        onClick={() => {
                          if (sug.field === 'container_number') {
                            updateDraftField('container_number', sug.value)
                          } else if (sug.field === 'issuer_code') {
                            updateDraftField('issuer_code', sug.value)
                          }
                        }}
                      >
                        Áp dụng gợi ý
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="eir-form-grid">
                <label className="form-field">
                  <span className="eir-field-label">
                    <span>Số container (ISO 6346)</span>
                    <span className="eir-conf-pill">
                      Độ tin cậy OCR:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.container_number,
                      )}
                    </span>
                  </span>
                  <input
                    type="text"
                    maxLength={20}
                    className={
                      activeRecord.needs_review_fields.includes(
                        'container_number',
                      )
                        ? 'field-input cell-mono eir-input--review'
                        : 'field-input cell-mono'
                    }
                    value={draftFields.container_number ?? ''}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'container_number',
                        e.target.value.trim().toUpperCase() || null,
                      )
                    }
                    placeholder="null (chưa trích xuất được)"
                  />
                </label>

                <label className="form-field">
                  <span className="eir-field-label">
                    <span title="size_type_code">Mã kích cỡ / loại</span>
                    <span className="eir-conf-pill">
                      Độ tin cậy OCR:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.size_type_code,
                      )}
                    </span>
                  </span>
                  <input
                    type="text"
                    maxLength={10}
                    className="field-input cell-mono"
                    value={draftFields.size_type_code ?? ''}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'size_type_code',
                        e.target.value.trim().toUpperCase() || null,
                      )
                    }
                    placeholder="22G1, 20GP, 42G1, 40HC…"
                  />
                </label>

                <label className="form-field">
                  <span>TEU (1 hoặc 2)</span>
                  <select
                    className="field-select"
                    value={draftFields.teu === null ? '' : String(draftFields.teu)}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) => {
                      const val = e.target.value
                      updateDraftField(
                        'teu',
                        val === '1' ? 1 : val === '2' ? 2 : null,
                      )
                    }}
                  >
                    <option value="">— Chưa xác định —</option>
                    <option value="1">1 TEU (20 ft)</option>
                    <option value="2">2 TEU (40 ft)</option>
                  </select>
                </label>

                <label className="form-field">
                  <span className="eir-field-label">
                    <span title="issuer_code">Đơn vị phát hành</span>
                    <span className="eir-conf-pill">
                      Độ tin cậy OCR:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.issuer_code,
                      )}
                    </span>
                  </span>
                  <input
                    type="text"
                    maxLength={32}
                    className="field-input cell-mono"
                    value={draftFields.issuer_code ?? ''}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'issuer_code',
                        e.target.value.trim().toUpperCase() || null,
                      )
                    }
                    placeholder="ICD001 hoặc PORT001"
                  />
                </label>

                <label className="form-field">
                  <span className="eir-field-label">
                    <span title="transaction_type">Loại giao dịch</span>
                    <span className="eir-conf-pill">
                      Độ tin cậy OCR:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.transaction_type,
                      )}
                    </span>
                  </span>
                  <select
                    className="field-select"
                    value={draftFields.transaction_type ?? ''}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'transaction_type',
                        (e.target.value || null) as EirExtractedFields['transaction_type'],
                      )
                    }
                  >
                    <option value="">— Chưa xác định —</option>
                    {EIR_TRANSACTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {EIR_TRANSACTION_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span className="eir-field-label">
                    <span title="vehicle_mode">Phương thức</span>
                    <span className="eir-conf-pill">
                      Độ tin cậy OCR:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.vehicle_mode,
                      )}
                    </span>
                  </span>
                  <select
                    className="field-select"
                    value={draftFields.vehicle_mode ?? ''}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'vehicle_mode',
                        (e.target.value || null) as EirExtractedFields['vehicle_mode'],
                      )
                    }
                  >
                    <option value="">— Chưa có dữ liệu —</option>
                    {EIR_VEHICLE_MODES.map((m) => (
                      <option key={m} value={m}>
                        {EIR_VEHICLE_MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span className="eir-field-label">
                    <span>Thời điểm thực tế (UTC+7 · Asia/Ho_Chi_Minh)</span>
                    <span className="eir-conf-pill">
                      Độ tin cậy OCR:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.event_time_utc,
                      )}
                    </span>
                  </span>
                  <input
                    type="datetime-local"
                    className={
                      activeRecord.needs_review_fields.includes(
                        'event_time_utc',
                      )
                        ? 'field-input eir-input--review'
                        : 'field-input'
                    }
                    value={isoToDatetimeLocalVn(draftFields.event_time_utc)}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) => {
                      const nextUtc = e.target.value
                        ? toStrictUtcSeconds(e.target.value)
                        : null
                      updateDraftField('event_time_utc', nextUtc)
                    }}
                  />
                  <span className="field-hint">
                    Hiển thị VN:{' '}
                    {draftFields.event_time_utc
                      ? formatDateTimeVn(draftFields.event_time_utc)
                      : 'null (chưa có dữ liệu)'}{' '}
                    · Trao đổi API (UTC):{' '}
                    <code>{draftFields.event_time_utc ?? 'null'}</code>
                  </span>
                </label>

                <label className="form-field">
                  <span title="event_time_raw">Chuỗi ngày giờ gốc</span>
                  <input
                    type="text"
                    className="field-input cell-mono"
                    value={draftFields.event_time_raw ?? ''}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'event_time_raw',
                        e.target.value.trim() || null,
                      )
                    }
                    placeholder="null (chưa ghi nhận)"
                  />
                </label>
              </div>

              <p className="field-hint">
                Lưu ý về độ tin cậy OCR: đây là điểm thấp nhất của các vùng chữ
                trong dòng (hoặc 100% với PDF có lớp chữ), không phải độ chính xác
                đã hiệu chỉnh.
              </p>

              <div className="form-grid-2">
                <label className="form-field">
                  <span>Gắn với lô hàng F2 (tùy chọn)</span>
                  <select
                    className="field-select"
                    value={draftShipmentId}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) => setDraftShipmentId(e.target.value)}
                  >
                    <option value="">Chưa gắn lô hàng</option>
                    {shipments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.referenceCode ?? formatShortEntityId(s.id)} ·{' '}
                        {s.originNode.code} → {s.destinationNode.code}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Lý do nếu từ chối (tùy chọn)</span>
                  <input
                    type="text"
                    maxLength={200}
                    className="field-input"
                    value={rejectionReason}
                    disabled={
                      activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) => setRejectionReason(e.target.value)}
                    placeholder="Ví dụ: ảnh mờ, phiếu sai lô…"
                  />
                </label>
              </div>

              <div className="eir-actions-bar">
                <button
                  type="button"
                  className="btn btn--secondary"
                  disabled={
                    activeRecord.status !== 'pending' ||
                    submittingAction !== null
                  }
                  onClick={() => void handleRevalidate()}
                >
                  {submittingAction === 'validate' ? (
                    <>
                      <RefreshIcon size={15} className="spin" />
                      <span>Đang kiểm tra lại…</span>
                    </>
                  ) : (
                    <span>Kiểm tra lại</span>
                  )}
                </button>

                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={!canClickConfirm}
                  onClick={() => void handleDecision('confirmed')}
                >
                  {submittingAction === 'confirm'
                    ? 'Đang xác nhận…'
                    : 'Xác nhận phiếu'}
                </button>

                <button
                  type="button"
                  className="btn btn--danger"
                  disabled={
                    !canDecideInBrowser ||
                    activeRecord.status !== 'pending' ||
                    submittingAction !== null
                  }
                  onClick={() => void handleDecision('rejected')}
                >
                  {submittingAction === 'reject'
                    ? 'Đang từ chối…'
                    : 'Từ chối phiếu'}
                </button>
              </div>

              {activeDoc.confirmedAt && activeRecord.status === 'confirmed' && (
                <p className="field-hint">
                  Xác nhận lúc (UTC+7): {formatDateTimeVn(activeDoc.confirmedAt)}
                </p>
              )}
              {activeDoc.rejectionReason &&
                activeRecord.status === 'rejected' && (
                  <p className="field-hint">
                    Lý do từ chối: {activeDoc.rejectionReason}
                  </p>
                )}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  )
}

type UploadStage = {
  key: string
  label: string
  tone: BadgeTone
  status: string
  detail: string
}

/**
 * Backend mode: states each step from local preview to authorised review and
 * why it is or is not reachable from the browser. Nothing here sends the file.
 */
function EirUploadStages({
  hasLocalFile,
  uploadReason,
}: {
  hasLocalFile: boolean
  uploadReason: string
}) {
  const stages: UploadStage[] = [
    {
      key: 'preview',
      label: '1. Xem trước cục bộ',
      tone: hasLocalFile ? 'success' : 'neutral',
      status: hasLocalFile ? 'Đã kiểm tra' : 'Chưa chọn tệp',
      detail: hasLocalFile
        ? 'Định dạng, magic bytes và kích thước đã được kiểm tra ngay trên trình duyệt.'
        : 'Chọn một tệp PDF, JPEG hoặc PNG để kiểm tra và xem trước.',
    },
    {
      key: 'ocr',
      label: '2. Gửi tệp và chạy OCR',
      tone: 'warning',
      status: 'Bị khóa',
      detail: uploadReason,
    },
    {
      key: 'result',
      label: '3. Kết quả trích xuất',
      tone: 'neutral',
      status: 'Chưa có',
      detail:
        'Chỉ có khi OCR đã chạy trên máy chủ. Trình duyệt không tự đoán hay tạo trường trích xuất.',
    },
    {
      key: 'saved',
      label: '4. Hồ sơ EIR đã lưu',
      tone: 'info',
      status: 'Xem được',
      detail:
        'Hồ sơ synthetic do người vận hành gửi qua máy chủ được hiển thị ở mục «Hồ sơ đã lưu», kèm kết quả OCR thật.',
    },
    {
      key: 'review',
      label: '5. Duyệt có thẩm quyền',
      tone: 'warning',
      status: 'Bị khóa',
      detail:
        'Xác nhận hoặc từ chối cần danh tính người duyệt được phê duyệt; hiện chưa có.',
    },
  ]
  return (
    <section className="eir-upload-stages" aria-label="Các bước từ chứng từ đến hồ sơ EIR">
      <ol className="eir-upload-stages__list">
        {stages.map((stage) => (
          <li key={stage.key} className="eir-upload-stages__item">
            <div className="eir-upload-stages__head">
              <strong>{stage.label}</strong>
              <StatusBadge tone={stage.tone}>{stage.status}</StatusBadge>
            </div>
            <p className="cell-secondary">{stage.detail}</p>
          </li>
        ))}
      </ol>
      <a className="btn btn--secondary btn--sm" href="#/eir?tab=live">
        Mở «Hồ sơ đã lưu»
      </a>
    </section>
  )
}
