import type { DataLabel } from './catalog'

/** Proposed OCR contract v0.2-proposed (docs/api/ocr-contract.md, pending TV5 approval). */
export const OCR_CONTRACT_VERSION = '0.2-proposed' as const

export const EIR_SOURCE_KINDS = ['pdf_text', 'pdf_scan', 'image'] as const
export type EirSourceKind = (typeof EIR_SOURCE_KINDS)[number]

export const EIR_RECORD_STATUSES = ['pending', 'confirmed', 'rejected'] as const
export type EirRecordStatus = (typeof EIR_RECORD_STATUSES)[number]

export const EIR_TRANSACTION_TYPES = [
  'GATE_OUT',
  'GATE_IN',
  'BARGE_LOAD',
  'BARGE_DISCHARGE',
] as const
export type EirTransactionType = (typeof EIR_TRANSACTION_TYPES)[number]

export const EIR_VEHICLE_MODES = ['truck', 'barge', 'unknown'] as const
export type EirVehicleMode = (typeof EIR_VEHICLE_MODES)[number]

/** Exact ExtractedFields from services/ocr/src/bargelink_ocr/schemas.py (all nullable). */
export type EirExtractedFields = {
  container_number: string | null
  size_type_code: string | null
  teu: 1 | 2 | null
  issuer_code: string | null
  transaction_type: EirTransactionType | null
  node_id?: string | null
  event_time_utc: string | null
  event_time_raw: string | null
  vehicle_mode: EirVehicleMode | null
}

export type EirFieldError = {
  field: string
  code: string
  message: string
  blocking: boolean
}

export type EirSuggestion = {
  field: string
  value: string
  reason: string
}

export type EirEngineInfo = {
  name: string
  version: string
}

export type EirRecord = {
  page: number
  status: EirRecordStatus
  extracted_fields: EirExtractedFields
  confidence_by_field: Record<string, number>
  validation_errors: EirFieldError[]
  suggestions: EirSuggestion[]
  needs_review_fields: string[]
  review_required?: boolean
  review_reasons?: string[]
  can_confirm: boolean
  masked_image?: string | null
}

export type EirExtractResponse = {
  contract_version: string
  file_id: string
  content_sha256: string
  source_kind: EirSourceKind
  page_count: number
  engine: EirEngineInfo
  timings_ms: Record<string, number>
  synthetic_marker_detected: boolean
  records: EirRecord[]
}

export type EirValidateResponse = {
  contract_version: string
  validation_errors: EirFieldError[]
  suggestions: EirSuggestion[]
  review_required?: boolean
  review_reasons?: string[]
  can_confirm: boolean
}

export type EirReviewSnapshot = {
  sourceAttemptNumber: number
  expectedRevision: number
  expectedSnapshotHash: string
}
export type EirAuditItem = {
  sourceAttemptNumber?: number
  actorVerification?: 'verified' | 'unverified'
  actorSource?: string
  eventType: string
  occurredAt: string
  revision: number
  resultingStatus: EirRecordStatus
  reason: string | null
}

/** UI workspace document item combining phieu_eir metadata + ExtractResponse records. */
export type EirDocumentItem = {
  id: string
  title: string
  sourceFixtureRef: string
  previewUrl: string | null
  previewMimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | null
  originalFilename: string | null
  dataLabel: DataLabel
  shipmentId: string | null
  rejectionReason: string | null
  uploadedAt: string
  confirmedAt: string | null
  extract: EirExtractResponse
  reviewSnapshot?: EirReviewSnapshot | null
  audit?: EirAuditItem[]
}

export type LiveOcrFixtureKey =
  | 'valid_icd_barge'
  | 'valid_port_truck'
  | 'valid_port_image'
  | 'icd_scan_pdf'
  | 'bad_check_digit'
  | 'missing_time'

export type MockEirScenarioKey =
  | 'valid_icd_barge'
  | 'valid_port_truck'
  | 'valid_port_image'
  | 'bad_check_digit'
  | 'suggestion_lookalike'
  | 'missing_time'
  | 'non_blocking_warning'
  | 'engine_unavailable'

export const EIR_MAX_FILE_BYTES = 10 * 1024 * 1024
export const EIR_MAX_PDF_PAGES = 10
export const EIR_MAX_IMAGE_PIXELS = 25_000_000

export const EIR_STATUS_LABELS: Record<EirRecordStatus, string> = {
  pending: 'pending (Chờ xác nhận)',
  confirmed: 'confirmed (Đã xác nhận)',
  rejected: 'rejected (Đã từ chối)',
}

export const EIR_SOURCE_KIND_LABELS: Record<EirSourceKind, string> = {
  pdf_text: 'PDF có lớp chữ (pdf_text)',
  pdf_scan: 'PDF scan (pdf_scan)',
  image: 'Ảnh chụp / scan (image)',
}

export const EIR_TRANSACTION_LABELS: Record<EirTransactionType, string> = {
  GATE_OUT: 'GATE_OUT — Xuất khỏi cổng ICD',
  GATE_IN: 'GATE_IN — Hạ bãi / Vào cổng cảng',
  BARGE_LOAD: 'BARGE_LOAD — Xếp lên sà lan tại bến',
  BARGE_DISCHARGE: 'BARGE_DISCHARGE — Dỡ khỏi sà lan tại bến',
}

export const EIR_VEHICLE_MODE_LABELS: Record<EirVehicleMode, string> = {
  truck: 'Xe tải / Đầu kéo (truck)',
  barge: 'Sà lan (barge)',
  unknown: 'Chưa xác định (unknown)',
}
