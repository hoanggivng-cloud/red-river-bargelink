import { SessionEirWorkspace } from './SessionEirWorkspace'
import { useAuthSession } from '../../context/useAuthSession'
import { resolveBusinessAccess } from '../../context/businessAccess'
import { canUseEirLocalDemo } from '../../utils/eirLocalDemoAccess'
import { EirAuditTimeline } from './EirAuditTimeline'
import { useEffect, useRef, useState } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import {
  runLiveOcrOnFixture,
  uploadLiveEirDocument,
} from '../../api/eir'
import { useDataMode } from '../../context/useDataMode'
import { MOCK_EIR_SCENARIOS } from '../../data/mockEirFixtures'
import { DATA_LABEL_META, type DataLabel } from '../../types/catalog'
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
  type LiveOcrFixtureKey,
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
import { formatPercentVi } from '../../utils/numberFormat'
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
  node_id: 'Điểm nút suy diễn (node_id)',
  event_time_utc: 'Thời điểm thực tế',
  event_time_raw: 'Chuỗi thời gian gốc trên phiếu',
  vehicle_mode: 'Phương thức vận chuyển',
}

const LIVE_OCR_FIXTURES: ReadonlyArray<{
  key: LiveOcrFixtureKey
  label: string
  description: string
}> = [
  {
    key: 'valid_port_image',
    label: 'Ảnh chụp phiếu EIR JPEG (PaddleOCR ONNX · port_image_jpg.jpg)',
    description:
      'Chạy PaddleOCR thật trên ảnh chụp JPEG tại PORT001 (VGDU9939844 · 22G1 · GATE_IN).',
  },
  {
    key: 'icd_scan_pdf',
    label: 'PDF scan phiếu EIR (PaddleOCR ONNX · icd_scan_pdf.pdf)',
    description:
      'Chạy PaddleOCR thật trên file PDF scan không có lớp chữ (VTSU5373794 · ICD001).',
  },
  {
    key: 'valid_icd_barge',
    label: 'PDF điện tử ICD xuất sà lan (pdfplumber · icd_valid_barge.pdf)',
    description:
      'Trích xuất nhanh PDF có lớp chữ tại ICD001 (IBDU1756438 · 20GP · GATE_OUT · barge).',
  },
  {
    key: 'valid_port_truck',
    label: 'PDF điện tử Cảng hạ bãi xe tải (pdfplumber · port_valid_truck.pdf)',
    description:
      'Trích xuất nhanh PDF có lớp chữ tại PORT001 (FHEU9066641 · 22G1 · GATE_IN · truck).',
  },
  {
    key: 'bad_check_digit',
    label: 'Phiếu sai check digit ISO 6346 (icd_bad_check_digit.pdf)',
    description:
      'Kiểm thử luồng chặn xác nhận khi container sai chữ số kiểm tra (MNCU7521524) và sửa tay.',
  },
  {
    key: 'missing_time',
    label: 'Phiếu thiếu ngày giờ sự kiện (icd_missing_time.pdf)',
    description:
      'Kiểm thử luồng chặn MISSING_FIELD khi chứng từ thiếu ngày giờ và bổ sung thủ công.',
  },
]

type LocalUploadState = {
  file: File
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

function buildPageDrafts(
  doc: EirDocumentItem,
): Record<number, EirExtractedFields> {
  const map: Record<number, EirExtractedFields> = {}
  for (const rec of doc.extract.records) {
    map[rec.page] = structuredClone(rec.extracted_fields)
  }
  return map
}

export function EirWorkspace() {
  const { dataMode, capabilities } = useDataMode()
  if(dataMode === 'api' && capabilities?.kind === 'ready' && capabilities.capabilities.eirSessionWorkflow === true) return <SessionEirWorkspace />
  return <LegacyEirWorkspace />
}

function LegacyEirWorkspace() {
  const { dataService, dataMode, mockSimulation, capabilities } = useDataMode()

  const auth = useAuthSession()
  const canReadWorkspace = dataMode === 'mock' || canUseEirLocalDemo(capabilities)
  const access = resolveBusinessAccess('eirUpload', dataMode, capabilities, auth)
  const canMutate = access.canWrite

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
  const [selectedLiveFixture, setSelectedLiveFixture] =
    useState<LiveOcrFixtureKey>('valid_port_image')
  const [uploadDataLabel] =
    useState<DataLabel>('synthetic')

  const [draftByPage, setDraftByPage] = useState<
    Record<number, EirExtractedFields>
  >({})
  const [eventTimeConfirmedByPage, setEventTimeConfirmedByPage] = useState<
    Record<number, boolean>
  >({})
  const [multiContainerResolvedByPage, setMultiContainerResolvedByPage] =
    useState<Record<number, boolean>>({})
  const [draftShipmentId, setDraftShipmentId] = useState<string>('')
  const [rejectionReason, setRejectionReason] = useState('')
  const [needsRevalidation, setNeedsRevalidation] = useState(false)

  const [localUpload, setLocalUpload] = useState<LocalUploadState | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [docZoom, setDocZoom] = useState(1)
  const [docRotation, setDocRotation] = useState<0 | 90 | 180 | 270>(0)
  const [docPan, setDocPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null)
  const [activeFieldKey, setActiveFieldKey] = useState<keyof EirExtractedFields | null>(null)
  const [submittingAction, setSubmittingAction] = useState<
    'fixture' | 'upload' | 'validate' | 'confirm' | 'reject' | null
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
  const loadingList = canReadWorkspace && loadedKey !== depsKey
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

  const initDocSelectionState = (doc: EirDocumentItem, page = 1) => {
    const rec =
      doc.extract.records.find((r) => r.page === page) ?? doc.extract.records[0]
    setSelectedDocId(doc.id)
    setSelectedPage(rec?.page ?? 1)
    setDraftByPage(buildPageDrafts(doc))
    const timeConf: Record<number, boolean> = {}
    const multiConf: Record<number, boolean> = {}
    for (const r of doc.extract.records) {
      timeConf[r.page] =
        dataMode === 'mock' ||
        r.status === 'confirmed' ||
        !(r.review_reasons ?? []).includes('EVENT_TIME_UNCONFIRMED')
      multiConf[r.page] = r.status === 'confirmed'
    }
    setEventTimeConfirmedByPage(timeConf)
    setMultiContainerResolvedByPage(multiConf)
    setDraftShipmentId(doc.shipmentId ?? '')
    setRejectionReason(doc.rejectionReason ?? '')
    setNeedsRevalidation(false)
  }

  useEffect(() => {
    const controller = new AbortController()
    if (!canReadWorkspace) return () => controller.abort()
    const shipmentsPromise = dataService
      .listShipments({ page: 1, limit: 100 }, controller.signal)
      .then((res) => res.data)
      .catch(() => [] as ShipmentRecord[])

    Promise.all([
      dataService.listEirDocuments(controller.signal),
      shipmentsPromise,
    ])
      .then(([docs, shpData]) => {
        if (controller.signal.aborted) return
        setDocuments(docs)
        setShipments(shpData)
        setLoadError(null)
        setLoadedKey(depsKey)
        if (docs.length > 0) {
          initDocSelectionState(docs[0], docs[0].extract.records[0]?.page ?? 1)
        } else {
          setSelectedDocId('')
          setDraftByPage({})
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataMode, dataService, depsKey, canReadWorkspace])

  const activeDoc = documents.find((d) => d.id === selectedDocId) ?? null
  const reviewAccess = resolveBusinessAccess('eirReview', dataMode, capabilities, auth)
  const canReview = reviewAccess.canWrite && (dataMode === 'mock' || Boolean(activeDoc?.reviewSnapshot))
  const activeRecord =
    activeDoc?.extract.records.find((r) => r.page === selectedPage) ??
    activeDoc?.extract.records[0] ??
    null
  const activePageNum = activeRecord?.page ?? 1
  const draftFields = activeRecord
    ? (draftByPage[activePageNum] ?? activeRecord.extracted_fields)
    : null
  const eventTimeConfirmed = eventTimeConfirmedByPage[activePageNum] ?? false
  const multiContainerResolved =
    multiContainerResolvedByPage[activePageNum] ?? false

  const resetDocViewport = () => {
    setDocZoom(1)
    setDocRotation(0)
    setDocPan({ x: 0, y: 0 })
  }

  const selectDocument = (doc: EirDocumentItem, page = 1) => {
    uploadSelection.current += 1
    setLocalUpload(null)
    setUploadError(null)
    setActionError(null)
    setActionNotice(null)
    resetDocViewport()
    if (doc.id !== selectedDocId) {
      initDocSelectionState(doc, page)
    } else {
      const rec =
        doc.extract.records.find((r) => r.page === page) ??
        doc.extract.records[0]
      setSelectedPage(rec?.page ?? 1)
    }
  }

  const updateDraftField = <K extends keyof EirExtractedFields>(
    key: K,
    value: EirExtractedFields[K],
  ) => {
    if (!activeRecord) return
    setDraftByPage((prev) => {
      const base = prev[activePageNum] ?? activeRecord.extracted_fields
      return {
        ...prev,
        [activePageNum]: { ...base, [key]: value },
      }
    })
    setNeedsRevalidation(true)
    setActionError(null)
    setActionNotice(null)
  }

  const handleLocalFileChange = async (file: File | null) => {
    if (!file) return
    const selection = ++uploadSelection.current
    resetDocViewport()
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
      file,
      filename: file.name,
      sizeBytes: file.size,
      mimeType: check.detectedMimeType,
      kindLabel: check.kindLabel,
      previewUrl,
    })
  }

  const upsertDocument = (doc: EirDocumentItem) => {
    setDocuments((prev) => {
      const idx = prev.findIndex((item) => item.id === doc.id)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = doc
        return copy
      }
      return [doc, ...prev]
    })
  }

  const handleLoadMockScenario = async (scenario = selectedScenario) => {
    if (!canMutate || submittingAction) return
    setSubmittingAction('fixture')
    setActionError(null)
    setActionNotice(null)
    setUploadError(null)
    try {
      const doc = await dataService.loadEirFixtureScenario(scenario)
      upsertDocument(doc)
      initDocSelectionState(doc, doc.extract.records[0]?.page ?? 1)
      setLocalUpload(null)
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

  const handleRunLiveFixtureOcr = async () => {
    if (!canMutate || submittingAction) return
    setSubmittingAction('fixture')
    setActionError(null)
    setActionNotice(null)
    setUploadError(null)
    try {
      const doc = await runLiveOcrOnFixture(selectedLiveFixture, 'synthetic')
      upsertDocument(doc)
      initDocSelectionState(doc, doc.extract.records[0]?.page ?? 1)
      setLocalUpload(null)
      const totalMs = doc.extract.timings_ms?.total_ms ?? doc.extract.timings_ms?.total
      setActionNotice({
        tone: 'info',
        text: `Đã chạy OCR thật (${doc.extract.engine.name} ${doc.extract.engine.version}${totalMs ? ` · ${Math.round(totalMs)} ms` : ''}). Vui lòng kiểm tra các trường, tích xác nhận thời điểm sự kiện và bấm Kiểm tra lại trước khi Xác nhận.`,
      })
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setActionError({ title: formatted.title, message: formatted.message })
    } finally {
      setSubmittingAction(null)
    }
  }

  const handleLiveOcrUpload = async () => {
    if (!canMutate || submittingAction) return
    if (!localUpload) {
      setUploadError('Vui lòng chọn một tệp PDF, JPEG hoặc PNG hợp lệ trước.')
      return
    }
    setSubmittingAction('upload')
    setActionError(null)
    setActionNotice(null)
    try {
      const created = await uploadLiveEirDocument(localUpload.file, {
        dataLabel: uploadDataLabel,
        shipmentId: draftShipmentId || null,
      })
      upsertDocument(created)
      initDocSelectionState(created, created.extract.records[0]?.page ?? 1)
      setLocalUpload(null)
      const totalMs =
        created.extract.timings_ms?.total_ms ?? created.extract.timings_ms?.total
      setActionNotice({
        tone: 'info',
        text: `Trích xuất OCR hoàn tất (${created.extract.engine.name}${totalMs ? ` · ${Math.round(totalMs)} ms` : ''}) cho tệp "${created.originalFilename}". Hãy rà soát trường trích xuất, tích xác nhận giờ sự kiện và bấm Kiểm tra lại (/v1/validate).`,
      })
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setActionError({ title: formatted.title, message: formatted.message })
    } finally {
      setSubmittingAction(null)
    }
  }

  const handleRevalidate = async () => {
    if (!canReview || submittingAction || !activeDoc || !activeRecord || !draftFields) return
    setSubmittingAction('validate')
    setActionError(null)
    setActionNotice(null)
    try {
      const res = (await dataService.validateEirRecord(
        activeDoc.id,
        activeRecord.page,
        draftFields,
        undefined,
        { eventTimeConfirmed },
      )) as Awaited<ReturnType<typeof dataService.validateEirRecord>> & {
        candidateFields?: EirExtractedFields
      }
      const nextFields = res.candidateFields
        ? structuredClone(res.candidateFields)
        : structuredClone(draftFields)
      setDraftByPage((prev) => ({
        ...prev,
        [activeRecord.page]: nextFields,
      }))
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
                      extracted_fields: nextFields,
                      validation_errors: res.validation_errors,
                      suggestions: res.suggestions,
                      review_required: res.review_required ?? false,
                      review_reasons: res.review_reasons ?? [],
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
          ? 'Đã kiểm tra lại qua /v1/validate: hợp lệ (can_confirm = true). Bạn có thể bấm Xác nhận phiếu!'
          : `Đã kiểm tra lại qua /v1/validate: chưa đủ điều kiện xác nhận (can_confirm = false${(res.review_reasons ?? []).includes('EVENT_TIME_UNCONFIRMED') ? ' — cần tích ô xác nhận thời điểm sự kiện' : ''}).`,
      })
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setActionError({ title: formatted.title, message: formatted.message })
    } finally {
      setSubmittingAction(null)
    }
  }

  const handleDecision = async (decision: 'confirmed' | 'rejected') => {
    if (!canReview || submittingAction || !activeDoc || !activeRecord || !draftFields) return
    setSubmittingAction(decision === 'confirmed' ? 'confirm' : 'reject')
    setActionError(null)
    setActionNotice(null)
    try {
      const allPages = activeDoc.extract.records.map((rec) => ({
        pageNumber: rec.page,
        editedFields: draftByPage[rec.page] ?? rec.extracted_fields,
        eventTimeConfirmed:
          eventTimeConfirmedByPage[rec.page] ?? eventTimeConfirmed,
        ...(multiContainerResolvedByPage[rec.page]
          ? { multiContainerResolved: true }
          : {}),
      }))
      const updated = await dataService.decideEirRecord(
        activeDoc.id,
        activeRecord.page,
        decision,
        {
          reviewSnapshot: activeDoc.reviewSnapshot,
          shipmentId: draftShipmentId || null,
          reason:
            decision === 'rejected'
              ? rejectionReason.trim() ||
                'Người điều phối từ chối phiếu EIR khi đối soát.'
              : null,
          editedFields: draftFields,
          allPages,
          eventTimeConfirmed,
          multiContainerResolved,
        },
      )
      setDocuments((prev) =>
        prev.map((doc) => (doc.id === updated.id ? updated : doc)),
      )
      setDraftByPage(buildPageDrafts(updated))
      setRejectionReason(updated.rejectionReason ?? rejectionReason)
      setActionNotice({
        tone: decision === 'confirmed' ? 'success' : 'warning',
        text:
          decision === 'confirmed'
            ? dataMode === 'api'
              ? 'Đã lưu quyết định EIR synthetic trong kho demo cô lập; người thao tác chưa xác minh.'
              : 'Đã xác nhận bản ghi EIR mô phỏng.'
            : dataMode === 'api'
              ? 'Đã từ chối hồ sơ EIR và ghi nhật ký audit.'
              : 'Đã đánh dấu từ chối bản ghi EIR mô phỏng.',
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
  const reviewReasons = activeRecord?.review_reasons ?? []
  const hasMultiContainerReason = reviewReasons.includes(
    'MULTIPLE_CONTAINER_NUMBERS',
  )
  const hasEventTimeValue = Boolean(
    draftFields?.event_time_utc || draftFields?.event_time_raw,
  )

  const allPagesConfirmable =
    activeDoc?.extract.records.every(
      (rec) =>
        rec.can_confirm &&
        rec.validation_errors.every((err) => !err.blocking),
    ) ?? false

  const canClickConfirm =
    canReview && Boolean(activeRecord) &&
    activeRecord?.status === 'pending' &&
    !needsRevalidation &&
    allPagesConfirmable &&
    blockingErrors.length === 0 &&
    (dataMode === 'mock' || !hasEventTimeValue || eventTimeConfirmed) &&
    (!hasMultiContainerReason || multiContainerResolved) &&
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

  const isScanningOcr = dataMode === 'api' && (submittingAction === 'fixture' || submittingAction === 'upload')

  const getFieldHealth = (
    field: keyof EirExtractedFields,
  ): { tone: 'valid' | 'review' | 'error' | 'empty'; label: string } => {
    if (!activeRecord || !draftFields) return { tone: 'empty', label: 'Chưa nhận dạng' }
    if (blockingErrors.some((e) => e.field === field)) {
      return { tone: 'error', label: 'Lỗi cần sửa' }
    }
    const rawVal = draftFields[field]
    const conf = activeRecord.confidence_by_field[field]
    if (
      activeRecord.needs_review_fields.includes(field) ||
      warningItems.some((w) => w.field === field) ||
      (conf !== undefined && conf < 0.85)
    ) {
      return { tone: 'review', label: 'Cần kiểm tra' }
    }
    if (rawVal === null || rawVal === undefined || rawVal === '') {
      return { tone: 'empty', label: 'Chưa nhận dạng' }
    }
    return { tone: 'valid', label: 'Hợp lệ' }
  }

  const fieldCardClass = (field: keyof EirExtractedFields) => {
    const health = getFieldHealth(field)
    const isFocused = activeFieldKey === field
    const isDimmed = activeFieldKey !== null && activeFieldKey !== field
    return [
      'form-field',
      'eir-field-card',
      `eir-field-card--${health.tone}`,
      isFocused ? 'eir-field-card--focused' : '',
      isDimmed ? 'eir-field-card--dimmed' : '',
    ]
      .filter(Boolean)
      .join(' ')
  }

  const activeFieldInspect = activeFieldKey && activeRecord && draftFields
    ? {
        key: activeFieldKey,
        label: FIELD_LABELS[activeFieldKey] ?? activeFieldKey,
        value: draftFields[activeFieldKey] === null || draftFields[activeFieldKey] === undefined || draftFields[activeFieldKey] === ''
          ? 'Chưa nhận dạng'
          : String(draftFields[activeFieldKey]),
        confidence: activeRecord.confidence_by_field[activeFieldKey],
        health: getFieldHealth(activeFieldKey),
      }
    : null

  return (
    <div className="page-stack eir-workspace">
      <div className="f4-contract-notice" role="note">
        <InfoIcon size={18} />
        <div>
          {dataMode === 'api' ? (
            <>
              <strong>OCR demo cô lập (F3 → F10), dữ liệu synthetic:</strong> Tải ảnh JPEG/PNG hoặc
              PDF chứng từ EIR lên để NestJS gọi Python OCR (
              <code>POST /v1/extract</code>) → kiểm tra &amp; chỉnh sửa trường
              trích xuất → tích xác nhận giờ sự kiện và bấm{' '}
              <strong>Kiểm tra lại</strong> (<code>POST /v1/validate</code>) →{' '}
              <strong>Xác nhận phiếu</strong> để chuyển sang tab{' '}
              <a href="#/eir?tab=statistics">Thống kê thời gian (F10)</a>.
            </>
          ) : (
            <>
              <strong>Chế độ mô phỏng (Mock):</strong> Dùng các mẫu synthetic của
              TV3 để kiểm thử quy tắc ISO 6346, gợi ý ký tự dễ nhầm và quy trình
              xác nhận thủ công.
            </>
          )}
        </div>
      </div>

      {!canMutate && <p role="status">{access.reason} Chưa được phép tải lên hoặc review EIR; hồ sơ nghiên cứu vẫn đọc ở tab Hồ sơ đã lưu.</p>}
      <fieldset className="page-stack" aria-label="Thao tác EIR demo" disabled={!canMutate} style={{minWidth:0, border:0, padding:0, margin:0}}>
      <SectionCard
        title="1. Tiếp nhận chứng từ EIR &amp; chạy OCR"
        description="Hỗ trợ PDF, JPEG, PNG tối đa 10 MB (PDF ≤ 10 trang, ảnh ≤ 25 MP), kiểm tra định dạng bằng magic bytes."
        headerRight={
          dataMode === 'mock' ? (
            <StatusBadge tone="warning" dot>
              Dữ liệu mô phỏng · synthetic
            </StatusBadge>
          ) : (
            <StatusBadge tone="info" dot>
              {canMutate ? 'Demo được bật · engine xác nhận khi trích xuất' : 'Demo chưa được phép'}
            </StatusBadge>
          )
        }
      >
        <div className="eir-intake-grid">
          <div className="eir-upload-panel">
            <label
              className={`eir-dropzone${isDraggingFile ? ' eir-dropzone--dragging' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                if (!isDraggingFile) setIsDraggingFile(true)
              }}
              onDragLeave={() => setIsDraggingFile(false)}
              onDrop={(e) => {
                e.preventDefault()
                setIsDraggingFile(false)
                if (submittingAction !== null) return
                const file = e.dataTransfer.files?.[0] ?? null
                void handleLocalFileChange(file)
              }}
            >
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
                Kéo thả hoặc chọn ảnh / PDF phiếu EIR (JPEG, PNG, PDF)
              </span>
              <span className="dropzone-skeleton__desc">
                {dataMode === 'api'
                  ? 'Kiểm tra magic bytes tại trình duyệt, sau đó bấm "Tải lên & Chạy OCR thật" để trích xuất.'
                  : 'Kiểm tra dung lượng ≤ 10 MB, ảnh ≤ 25 MP và magic bytes ngay tại trình duyệt.'}
              </span>
            </label>

            {dataMode === 'api' && <p>Nhãn dữ liệu: synthetic · chỉ dùng trong môi trường demo cô lập.</p>}

            {uploadError && (
              <div className="form-error-banner" role="alert">
                <AlertCircleIcon size={16} />
                <span>{uploadError}</span>
              </div>
            )}

            {localUpload && (
              <div className="eir-local-file-box">
                <div>
                  <strong>Tệp đã chọn sẵn sàng xử lý:</strong>{' '}
                  <span>{localUpload.filename}</span>
                  <div className="cell-secondary">
                    {localUpload.kindLabel} ·{' '}
                    {(localUpload.sizeBytes / 1024).toFixed(1)} KB
                  </div>
                </div>
                <div className="eir-local-file-box__actions">
                  {dataMode === 'api' && (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={submittingAction !== null}
                      onClick={() => void handleLiveOcrUpload()}
                    >
                      {submittingAction === 'upload'
                        ? 'Đang chạy OCR…'
                        : 'Tải lên & Chạy OCR thật'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={submittingAction !== null}
                    onClick={() => setLocalUpload(null)}
                  >
                    Hủy chọn tệp
                  </button>
                </div>
              </div>
            )}

            {localUpload && dataMode === 'mock' && (
              <div className="f4-stale-banner" role="note">
                <InfoIcon size={16} />
                <span>
                  Chế độ Mock không gọi Python OCR. Hãy chuyển sang chế độ{' '}
                  <strong>Live API</strong> để chạy PaddleOCR/pdfplumber thật trên
                  tệp vừa chọn, hoặc dùng mẫu synthetic bên phải.
                </span>
              </div>
            )}
          </div>

          <div className="eir-fixture-panel">
            {dataMode === 'mock' ? (
              <label className="form-field">
                <span>Nạp kịch bản từ fixture / ví dụ của TV3</span>
                <div className="eir-scenario-row">
                  <select
                    className="field-select"
                    value={selectedScenario}
                    disabled={submittingAction !== null}
                    onChange={(e) =>
                      setSelectedScenario(e.target.value as MockEirScenarioKey)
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
                    MOCK_EIR_SCENARIOS.find((sc) => sc.key === selectedScenario)
                      ?.description
                  }
                </span>
              </label>
            ) : (
              <label className="form-field">
                <span>
                  Hoặc thử nhanh OCR thật trên ảnh chụp / PDF scan mẫu có sẵn
                </span>
                <div className="eir-scenario-row">
                  <select
                    className="field-select"
                    value={selectedLiveFixture}
                    disabled={submittingAction !== null}
                    onChange={(e) =>
                      setSelectedLiveFixture(
                        e.target.value as LiveOcrFixtureKey,
                      )
                    }
                  >
                    {LIVE_OCR_FIXTURES.map((fx) => (
                      <option key={fx.key} value={fx.key}>
                        {fx.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    disabled={submittingAction !== null}
                    onClick={() => void handleRunLiveFixtureOcr()}
                  >
                    {submittingAction === 'fixture'
                      ? 'Đang chạy OCR…'
                      : 'Chạy OCR mẫu'}
                  </button>
                </div>
                <span className="field-hint">
                  {
                    LIVE_OCR_FIXTURES.find(
                      (fx) => fx.key === selectedLiveFixture,
                    )?.description
                  }
                </span>
              </label>
            )}

            <div className="eir-queue-bar">
              <div className="eir-queue-bar__head">
                <strong>
                  Danh sách phiếu EIR ({documents.length})
                </strong>
                <span>
                  Chờ duyệt: {pendingCount} · Đã xác nhận: {confirmedCount} · Từ
                  chối: {rejectedCount}
                </span>
              </div>
              {loadingList ? (
                <StateNotice
                  kind="loading"
                  title="Đang tải danh sách phiếu EIR…"
                  description={
                    dataMode === 'api'
                      ? 'Đang đồng bộ danh sách hồ sơ từ NestJS Backend.'
                      : 'Đang tải các hồ sơ mô phỏng trong phiên này.'
                  }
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
                  title="Chưa có phiếu EIR nào"
                  description={
                    dataMode === 'api'
                      ? 'Chọn một ảnh JPEG/PNG hoặc PDF ở khung bên trái rồi bấm "Tải lên & Chạy OCR thật", hoặc bấm "Chạy OCR mẫu" ở trên.'
                      : 'Chọn một kịch bản fixture TV3 phía trên và bấm Nạp kịch bản.'
                  }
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
          </div>
        </div>
      </SectionCard>

      {actionError && (
        <StateNotice
          kind="error"
          title={actionError.title}
          description={actionError.message}
        />
      )}

      <div className="eir-demo-grid">
        <SectionCard
          title="2. Xem trước chứng từ gốc"
          description="Hiển thị song song bên trái để đối chiếu trực quan số container, giờ sự kiện và loại giao dịch."
          headerRight={
            localUpload ? (
              <StatusBadge tone="info">Chờ gửi OCR</StatusBadge>
            ) : activeDoc ? (
              <StatusBadge tone={DATA_LABEL_META[activeDoc.dataLabel].tone}>
                {activeDoc.dataLabel}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Chưa chọn</StatusBadge>
            )
          }
        >
          {(localUpload || activeDoc?.previewUrl) && (
            <div className="eir-doc-toolbar" role="toolbar" aria-label="Điều khiển xem chứng từ">
              <div className="eir-doc-toolbar__group">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={docZoom <= 0.75}
                  onClick={() => setDocZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
                >
                  Thu nhỏ
                </button>
                <span className="eir-doc-zoom-pill">{Math.round(docZoom * 100)}%</span>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  disabled={docZoom >= 2.5}
                  onClick={() => setDocZoom((z) => Math.min(2.5, Number((z + 0.25).toFixed(2))))}
                >
                  Phóng to
                </button>
              </div>
              <div className="eir-doc-toolbar__group">
                {(localUpload?.mimeType !== 'application/pdf' && activeDoc?.previewMimeType !== 'application/pdf') && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => setDocRotation((r) => ((r + 90) % 360) as 0 | 90 | 180 | 270)}
                  >
                    Xoay 90°
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  disabled={docZoom === 1 && docRotation === 0 && docPan.x === 0 && docPan.y === 0}
                  onClick={resetDocViewport}
                >
                  Đặt lại
                </button>
              </div>
            </div>
          )}

          {activeFieldInspect && !isScanningOcr && (
            <div className={`eir-inspect-banner eir-inspect-banner--${activeFieldInspect.health.tone}`} role="status">
              <span className="eir-inspect-banner__dot" aria-hidden="true" />
              <div className="eir-inspect-banner__body">
                <strong>Đang đối chiếu: {activeFieldInspect.label}</strong>
                <span>
                  Giá trị: <code>{activeFieldInspect.value}</code>
                  {activeFieldInspect.confidence !== undefined
                    ? ` · Độ tin cậy OCR: ${formatConfidence(activeFieldInspect.confidence)}`
                    : ''}
                  {' · '}Trạng thái: {activeFieldInspect.health.label}
                </span>
              </div>
            </div>
          )}

          {localUpload ? (
            <div className="eir-preview-stack">
              <div
                className={`eir-preview-frame${docZoom > 1 ? ' eir-preview-frame--pannable' : ''}`}
                onPointerDown={(e) => {
                  if (localUpload.mimeType === 'application/pdf' || docZoom <= 1) return
                  panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: docPan.x, origY: docPan.y }
                }}
                onPointerMove={(e) => {
                  if (!panDragRef.current) return
                  setDocPan({
                    x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
                    y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY),
                  })
                }}
                onPointerUp={() => { panDragRef.current = null }}
                onPointerLeave={() => { panDragRef.current = null }}
              >
                <div className="eir-paper-sheet">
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
                      draggable={false}
                      style={{ transform: `translate(${docPan.x}px, ${docPan.y}px) scale(${docZoom}) rotate(${docRotation}deg)` }}
                    />
                  )}
                </div>
                {isScanningOcr && (
                  <div className="eir-ocr-scanner" role="status" aria-live="polite">
                    <div className="eir-ocr-scanner__beam" />
                    <div className="eir-ocr-scanner__pill">Đang nhận dạng chứng từ bằng OCR…</div>
                  </div>
                )}
              </div>
              <p className="field-hint">
                Bản xem trước cục bộ. Bấm{' '}
                <strong>Tải lên &amp; Chạy OCR thật</strong> ở khung trên để bắt
                đầu trích xuất dữ liệu.
              </p>
            </div>
          ) : activeDoc ? (
            <div className="eir-preview-stack">
              {activeDoc.previewUrl ? (
                <div
                  className={`eir-preview-frame${docZoom > 1 ? ' eir-preview-frame--pannable' : ''}`}
                  onPointerDown={(e) => {
                    if (activeDoc.previewMimeType === 'application/pdf' || docZoom <= 1) return
                    panDragRef.current = { startX: e.clientX, startY: e.clientY, origX: docPan.x, origY: docPan.y }
                  }}
                  onPointerMove={(e) => {
                    if (!panDragRef.current) return
                    setDocPan({
                      x: panDragRef.current.origX + (e.clientX - panDragRef.current.startX),
                      y: panDragRef.current.origY + (e.clientY - panDragRef.current.startY),
                    })
                  }}
                  onPointerUp={() => { panDragRef.current = null }}
                  onPointerLeave={() => { panDragRef.current = null }}
                >
                  <div className="eir-paper-sheet">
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
                        draggable={false}
                        style={{ transform: `translate(${docPan.x}px, ${docPan.y}px) scale(${docZoom}) rotate(${docRotation}deg)` }}
                      />
                    )}
                  </div>
                  {isScanningOcr && (
                    <div className="eir-ocr-scanner" role="status" aria-live="polite">
                      <div className="eir-ocr-scanner__beam" />
                      <div className="eir-ocr-scanner__pill">Đang nhận dạng chứng từ bằng OCR…</div>
                    </div>
                  )}
                </div>
              ) : (
                <StateNotice
                  kind="empty"
                  title="Hồ sơ không lưu kèm ảnh gốc"
                  description="Các trường trích xuất bên phải được lưu từ kết quả OCR."
                />
              )}

              <details className="eir-diagnostics" open={dataMode === 'api'}>
                <summary>Chi tiết engine &amp; thời gian xử lý OCR</summary>
                <dl className="detail-list">
                  <div className="detail-row">
                    <dt>Nguồn chứng từ</dt>
                    <dd className="cell-mono">{activeDoc.sourceFixtureRef}</dd>
                  </div>
                  <div className="detail-row">
                    <dt>Loại đầu vào (source_kind)</dt>
                    <dd>
                      {EIR_SOURCE_KIND_LABELS[activeDoc.extract.source_kind] ??
                        activeDoc.extract.source_kind}
                    </dd>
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
                    <dt>Contract &amp; thời gian OCR</dt>
                    <dd className="cell-mono">
                      {activeDoc.extract.contract_version} ·{' '}
                      {Object.entries(activeDoc.extract.timings_ms)
                        .map(([k, v]) => `${k}: ${Math.round(v)} ms`)
                        .join(', ') || '—'}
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
              description="Tải một ảnh JPEG/PNG hoặc PDF ở khung trên, hoặc chọn một phiếu trong danh sách."
            />
          )}
        </SectionCard>

        <SectionCard
          title="3. Kết quả đọc OCR, đối soát &amp; xác nhận (F3)"
          description="Kiểm tra trường trích xuất, sửa nếu cần, bấm Kiểm tra lại (/v1/validate) trước khi Xác nhận hoặc Từ chối."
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
                submittingAction === 'upload'
                  ? 'Đang chạy nhận dạng OCR trên máy chủ Python…'
                  : 'Tệp hợp lệ — sẵn sàng gửi chạy OCR'
              }
              description={
                submittingAction === 'upload'
                  ? 'PaddleOCR / pdfplumber đang trích xuất số container, ngày giờ, cảng/ICD và kiểm tra ISO 6346.'
                  : 'Bấm nút "Tải lên & Chạy OCR thật" ở khung tiếp nhận phía trên để nhận kết quả trích xuất.'
              }
            />
          ) : !activeDoc || !activeRecord || !draftFields ? (
            <StateNotice
              kind="empty"
              title="Chưa chọn bản ghi EIR"
              description="Tải ảnh/PDF lên để trích xuất mới hoặc chọn một phiếu trong danh sách phía trên."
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
                  tone={activeRecord.can_confirm ? 'success' : 'warning'}
                >
                  {activeRecord.can_confirm
                    ? 'Sẵn sàng xác nhận'
                    : 'Cần rà soát và kiểm tra lại'}
                </StatusBadge>
                {draftFields.node_id && (
                  <StatusBadge tone="info">
                    Node: {draftFields.node_id}
                  </StatusBadge>
                )}
                {activeDoc.extract.synthetic_marker_detected && (
                  <StatusBadge tone="warning" dot>
                    SYNTHETIC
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

              {reviewReasons.length > 0 && activeRecord.status === 'pending' && (
                <div className="f4-stale-banner" role="status">
                  <InfoIcon size={16} />
                  <div>
                    <strong>
                      Cờ yêu cầu người đối soát (review_reasons):
                    </strong>{' '}
                    {reviewReasons.map((r) => (
                      <code key={r} className="code-pill">
                        {r}
                      </code>
                    ))}
                  </div>
                </div>
              )}

              {needsRevalidation && activeRecord.status === 'pending' && (
                <div className="f4-warning-box" role="status">
                  <AlertCircleIcon size={18} />
                  <div>
                    <p className="f4-warning-box__title">
                      Dữ liệu hoặc cờ đối soát đã thay đổi — cần kiểm tra lại
                    </p>
                    <p className="f4-warning-box__desc">
                      Hãy bấm <strong>Kiểm tra lại (/v1/validate)</strong> bên
                      dưới để Python OCR xác thực lại ISO 6346 và mở khóa nút{' '}
                      <strong>Xác nhận phiếu</strong>.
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
                          !canReview || activeRecord.status !== 'pending' ||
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
                <label
                  className={fieldCardClass('container_number')}
                  onMouseEnter={() => setActiveFieldKey('container_number')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('container_number')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('container_number').tone}`} aria-hidden="true" />
                      Số container (ISO 6346)
                    </span>
                    <span className="eir-conf-pill" title={`Trạng thái: ${getFieldHealth('container_number').label}`}>
                      conf:{' '}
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
                      !canReview || activeRecord.status !== 'pending' ||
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

                <label
                  className={fieldCardClass('size_type_code')}
                  onMouseEnter={() => setActiveFieldKey('size_type_code')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('size_type_code')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('size_type_code').tone}`} aria-hidden="true" />
                      Mã kích cỡ / loại (size_type_code)
                    </span>
                    <span className="eir-conf-pill" title={`Trạng thái: ${getFieldHealth('size_type_code').label}`}>
                      conf:{' '}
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
                      !canReview || activeRecord.status !== 'pending' ||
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

                <label
                  className={fieldCardClass('teu')}
                  onMouseEnter={() => setActiveFieldKey('teu')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('teu')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('teu').tone}`} aria-hidden="true" />
                      TEU (1 hoặc 2)
                    </span>
                    <span className={`eir-health-pill eir-health-pill--${getFieldHealth('teu').tone}`}>
                      {getFieldHealth('teu').label}
                    </span>
                  </span>
                  <select
                    className="field-select"
                    value={
                      draftFields.teu === null ? '' : String(draftFields.teu)
                    }
                    disabled={
                      !canReview || activeRecord.status !== 'pending' ||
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
                    <option value="">null (Chưa xác định)</option>
                    <option value="1">1 TEU (20 ft)</option>
                    <option value="2">2 TEU (40 ft)</option>
                  </select>
                </label>

                <label
                  className={fieldCardClass('issuer_code')}
                  onMouseEnter={() => setActiveFieldKey('issuer_code')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('issuer_code')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('issuer_code').tone}`} aria-hidden="true" />
                      Đơn vị phát hành (issuer_code)
                    </span>
                    <span className="eir-conf-pill" title={`Trạng thái: ${getFieldHealth('issuer_code').label}`}>
                      conf:{' '}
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
                      !canReview || activeRecord.status !== 'pending' ||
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

                <label
                  className={fieldCardClass('transaction_type')}
                  onMouseEnter={() => setActiveFieldKey('transaction_type')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('transaction_type')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('transaction_type').tone}`} aria-hidden="true" />
                      Loại giao dịch (transaction_type)
                    </span>
                    <span className="eir-conf-pill" title={`Trạng thái: ${getFieldHealth('transaction_type').label}`}>
                      conf:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.transaction_type,
                      )}
                    </span>
                  </span>
                  <select
                    className="field-select"
                    value={draftFields.transaction_type ?? ''}
                    disabled={
                      !canReview || activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'transaction_type',
                        (e.target.value ||
                          null) as EirExtractedFields['transaction_type'],
                      )
                    }
                  >
                    <option value="">null (Chưa xác định)</option>
                    {EIR_TRANSACTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {EIR_TRANSACTION_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </label>

                <label
                  className={fieldCardClass('vehicle_mode')}
                  onMouseEnter={() => setActiveFieldKey('vehicle_mode')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('vehicle_mode')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('vehicle_mode').tone}`} aria-hidden="true" />
                      Phương thức (vehicle_mode)
                    </span>
                    <span className="eir-conf-pill" title={`Trạng thái: ${getFieldHealth('vehicle_mode').label}`}>
                      conf:{' '}
                      {formatConfidence(
                        activeRecord.confidence_by_field.vehicle_mode,
                      )}
                    </span>
                  </span>
                  <select
                    className="field-select"
                    value={draftFields.vehicle_mode ?? ''}
                    disabled={
                      !canReview || activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) =>
                      updateDraftField(
                        'vehicle_mode',
                        (e.target.value ||
                          null) as EirExtractedFields['vehicle_mode'],
                      )
                    }
                  >
                    <option value="">null (Chưa có dữ liệu)</option>
                    {EIR_VEHICLE_MODES.map((m) => (
                      <option key={m} value={m}>
                        {EIR_VEHICLE_MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </label>

                <label
                  className={fieldCardClass('event_time_utc')}
                  onMouseEnter={() => setActiveFieldKey('event_time_utc')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('event_time_utc')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('event_time_utc').tone}`} aria-hidden="true" />
                      Thời điểm thực tế (UTC+7 · Asia/Ho_Chi_Minh)
                    </span>
                    <span className="eir-conf-pill" title={`Trạng thái: ${getFieldHealth('event_time_utc').label}`}>
                      conf:{' '}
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
                      !canReview || activeRecord.status !== 'pending' ||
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

                <label
                  className={fieldCardClass('event_time_raw')}
                  onMouseEnter={() => setActiveFieldKey('event_time_raw')}
                  onMouseLeave={() => setActiveFieldKey(null)}
                  onFocus={() => setActiveFieldKey('event_time_raw')}
                  onBlur={() => setActiveFieldKey(null)}
                >
                  <span className="eir-field-label">
                    <span className="eir-field-title">
                      <i className={`eir-status-dot eir-status-dot--${getFieldHealth('event_time_raw').tone}`} aria-hidden="true" />
                      Chuỗi ngày giờ gốc (event_time_raw)
                    </span>
                    <span className={`eir-health-pill eir-health-pill--${getFieldHealth('event_time_raw').tone}`}>
                      {getFieldHealth('event_time_raw').label}
                    </span>
                  </span>
                  <input
                    type="text"
                    className="field-input cell-mono"
                    value={draftFields.event_time_raw ?? ''}
                    disabled={
                      !canReview || activeRecord.status !== 'pending' ||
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

              {dataMode === 'api' && activeRecord.status === 'pending' && (
                <div className="f4-stale-banner" role="group" aria-label="Xác nhận thủ công bắt buộc">
                  <div className="page-stack">
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={eventTimeConfirmed}
                        disabled={submittingAction !== null}
                        onChange={(e) => {
                          const checked = e.target.checked
                          setEventTimeConfirmedByPage((prev) => ({
                            ...prev,
                            [activePageNum]: checked,
                          }))
                          setNeedsRevalidation(true)
                          setActionNotice(null)
                        }}
                      />
                      <span>
                        <strong>
                          Tôi đã đối chiếu thời điểm sự kiện trên chứng từ gốc
                        </strong>{' '}
                        (<code>event_time_confirmed = true</code> · bắt buộc
                        theo contract 0.3 trước khi xác nhận)
                      </span>
                    </label>

                    {hasMultiContainerReason && (
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={multiContainerResolved}
                          disabled={submittingAction !== null}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setMultiContainerResolvedByPage((prev) => ({
                              ...prev,
                              [activePageNum]: checked,
                            }))
                          }}
                        />
                        <span>
                          <strong>
                            Phiếu có nhiều mã container — tôi xác nhận chỉ chốt
                            duy nhất mã container đang nhập ở trên
                          </strong>
                        </span>
                      </label>
                    )}
                  </div>
                </div>
              )}

              <p className="field-hint">
                Lưu ý về confidence: đây là điểm thấp nhất của các box OCR trong
                dòng (hoặc 1.00 với PDF có lớp chữ), không phải độ chính xác đã
                hiệu chỉnh.
              </p>

              <div className="form-grid-2">
                <label className="form-field">
                  <span>Gắn với lô hàng F2 (tùy chọn)</span>
                  <select
                    className="field-select"
                    value={draftShipmentId}
                    disabled={
                      !canReview || activeRecord.status !== 'pending' ||
                      submittingAction !== null
                    }
                    onChange={(e) => setDraftShipmentId(e.target.value)}
                  >
                    <option value="">Chưa gắn lô hàng (nullable)</option>
                    {shipments.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.referenceCode ?? formatShortEntityId(s.id)} ·{' '}
                        {s.originNode.code} → {s.destinationNode.code}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-field">
                  <span>Lý do nếu từ chối (tùy chọn, tối đa 500 ký tự)</span>
                  <input
                    type="text"
                    maxLength={500}
                    className="field-input"
                    value={rejectionReason}
                    disabled={
                      !canReview || activeRecord.status !== 'pending' ||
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
                    !canReview || activeRecord.status !== 'pending' ||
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
                    <span>Kiểm tra lại (/v1/validate)</span>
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
                    : 'Xác nhận phiếu (Confirm)'}
                </button>

                <button
                  type="button"
                  className="btn btn--danger"
                  disabled={
                    !canReview || activeRecord.status !== 'pending' ||
                    submittingAction !== null
                  }
                  onClick={() => void handleDecision('rejected')}
                >
                  {submittingAction === 'reject'
                    ? 'Đang từ chối…'
                    : 'Từ chối (Reject)'}
                </button>
              </div>

              {activeDoc.confirmedAt && activeRecord.status === 'confirmed' && (
                <p className="field-hint">
                  Đã xác nhận lúc (UTC+7):{' '}
                  {formatDateTimeVn(activeDoc.confirmedAt)}
                </p>
              )}
              {activeDoc.rejectionReason &&
                activeRecord.status === 'rejected' && (
                  <p className="field-hint">
                    Lý do từ chối: {activeDoc.rejectionReason}
                  </p>
                )}
              {activeDoc.audit && <EirAuditTimeline events={activeDoc.audit} />}
            </div>
          )}
        </SectionCard>
      </div>
      </fieldset>
    </div>
  )
}
