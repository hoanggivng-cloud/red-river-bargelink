import type { EirReviewSnapshot } from '../types/eir'
import {
  apiGet,
  apiPost,
  apiPostFormData,
  buildQueryString,
  getApiBaseUrl,
} from './client'
import type { DataLabel } from '../types/catalog'
import type {
  EirAuditItem,
  EirDocumentItem,
  EirExtractedFields,
  EirExtractResponse,
  EirRecord,
  EirRecordStatus,
  EirValidateResponse,
  LiveOcrFixtureKey,
} from '../types/eir'

export interface BackendDemoEirDocument {
  id: string
  shipmentId: string | null
  originalFilename: string | null
  mimeType: string
  fileSizeBytes: string
  sha256: string
  status: EirRecordStatus
  dataLabel: DataLabel
  uploadedAt: string
  confirmedAt: string | null
  confirmedFields: {
    schema?: string
    pages?: Array<{
      pageNumber: number
      fields: EirExtractedFields
      eventTimeConfirmed: boolean
    }>
  } | null
}

export interface BackendDemoEirDetail {
  document: BackendDemoEirDocument
  attempts: Array<{
    attemptNumber: number
    ocrResult: EirExtractResponse
  }>
  snapshot: {
    latestAttemptNumber: number
    reviewRevision: number
    snapshotHash: string
    contentSha256?: string
  } | null
  hasPreview?: boolean
  audit: EirAuditItem[]
}

export interface LiveTravelTimesResult {
  request: {
    records: Array<{
      record_id: string
      status: EirRecordStatus
      container_number: string
      issuer_code: string
      transaction_type: string
      event_time_utc: string
      vehicle_mode: string
      data_status: string
      season?: string | null
    }>
    rules?: {
      min_hours?: number
      max_hours?: number
      min_samples?: number
    }
  }
  response: {
    contract_version: string
    counts: {
      received: number
      confirmed: number
      not_confirmed: number
      paired: number
      excluded: number
    }
    pairs: Array<{
      container_number: string
      origin_record_id: string
      dest_record_id: string
      origin_node: string
      dest_node: string
      mode: string
      depart_utc: string
      arrive_utc: string
      travel_hours: number
      season: string | null
      data_status: string
    }>
    excluded: Array<{
      record_id: string
      reason: string
    }>
    summary: Array<{
      origin_node: string
      dest_node: string
      mode: string
      season: string | null
      data_status: string
      n: number
      insufficient_data: boolean
      min_hours: number | null
      mode_hours: number | null
      max_hours: number | null
      median_hours: number | null
      p95_hours: number | null
      histogram: number[] | null
      histogram_edges: number[] | null
    }>
  }
  skippedIncompleteCount: number
}

function normalizeMimeType(
  mimeType: string,
): 'application/pdf' | 'image/jpeg' | 'image/png' | null {
  if (
    mimeType === 'application/pdf' ||
    mimeType === 'image/jpeg' ||
    mimeType === 'image/png'
  ) {
    return mimeType
  }
  return null
}

export function mapBackendDemoDetailToDocumentItem(
  detail: BackendDemoEirDetail,
): EirDocumentItem {
  const latestAttempt = detail.attempts.at(-1)
  const rawOcr = latestAttempt?.ocrResult
  const docStatus = detail.document.status
  const confirmedPages = new Map(
    (detail.document.confirmedFields?.pages ?? []).map((p) => [
      p.pageNumber,
      p.fields,
    ]),
  )
  const latestRejection = [...detail.audit]
    .reverse()
    .find((event) => event.eventType === 'rejected')

  const records: EirRecord[] = (rawOcr?.records ?? []).map((rec) => {
    const confirmedFields = confirmedPages.get(rec.page)
    if (docStatus === 'confirmed' && confirmedFields) {
      return {
        ...rec,
        status: 'confirmed',
        extracted_fields: confirmedFields,
        validation_errors: [],
        review_required: false,
        review_reasons: [],
        needs_review_fields: [],
        can_confirm: true,
      }
    }
    if (docStatus === 'rejected') {
      return {
        ...rec,
        status: 'rejected',
      }
    }
    return {
      ...rec,
      status: docStatus,
    }
  })

  const firstContainer = records[0]?.extracted_fields.container_number
  const titleParts = [
    detail.document.originalFilename ?? 'Chứng từ EIR',
    firstContainer ? `(${firstContainer})` : null,
  ].filter(Boolean)

  return {
    id: detail.document.id,
    title: titleParts.join(' '),
    sourceFixtureRef: `live-ocr:${rawOcr?.engine.name ?? 'ocr'} (${detail.document.sha256.slice(0, 12)}…)`,
    previewUrl: detail.hasPreview
      ? `${getApiBaseUrl()}/eirs/local-demo/documents/${encodeURIComponent(detail.document.id)}/file`
      : null,
    previewMimeType: normalizeMimeType(detail.document.mimeType),
    originalFilename: detail.document.originalFilename,
    dataLabel: detail.document.dataLabel,
    shipmentId: detail.document.shipmentId,
    rejectionReason: latestRejection?.reason ?? null,
    uploadedAt: detail.document.uploadedAt,
    confirmedAt: detail.document.confirmedAt,
    audit: detail.audit,
    reviewSnapshot: detail.snapshot ? {
      sourceAttemptNumber: detail.snapshot.latestAttemptNumber,
      expectedRevision: detail.snapshot.reviewRevision,
      expectedSnapshotHash: detail.snapshot.snapshotHash,
    } : null,
    extract: rawOcr
      ? { ...rawOcr, records }
      : {
          contract_version: '0.3-proposed',
          file_id: detail.document.id,
          content_sha256: detail.document.sha256,
          source_kind: 'pdf_text',
          page_count: 1,
          engine: { name: 'unknown', version: '0' },
          timings_ms: {},
          synthetic_marker_detected: detail.document.dataLabel === 'synthetic',
          records: [],
        },
  }
}

export async function listLiveEirDocuments(
  signal?: AbortSignal,
): Promise<EirDocumentItem[]> {
  const res = await apiGet<{ data: BackendDemoEirDetail[] }>(
    '/eirs/local-demo/documents',
    signal,
  )
  return res.data.map(mapBackendDemoDetailToDocumentItem)
}

export async function uploadLiveEirDocument(
  file: File,
  options: { dataLabel: DataLabel; shipmentId?: string | null },
  signal?: AbortSignal,
): Promise<EirDocumentItem> {
  const form = new FormData()
  form.append('file', file, file.name)
  form.append('dataLabel', options.dataLabel)
  if (options.shipmentId) {
    form.append('shipmentId', options.shipmentId)
  }
  const detail = await apiPostFormData<BackendDemoEirDetail>(
    '/eirs/local-demo/documents',
    form,
    signal,
  )
  return mapBackendDemoDetailToDocumentItem(detail)
}

export async function runLiveOcrOnFixture(
  scenario: LiveOcrFixtureKey,
  dataLabel: DataLabel = 'synthetic',
  signal?: AbortSignal,
): Promise<EirDocumentItem> {
  const detail = await apiPost<BackendDemoEirDetail>(
    '/eirs/local-demo/fixtures',
    { scenario, dataLabel },
    signal,
    45000,
  )
  return mapBackendDemoDetailToDocumentItem(detail)
}

export async function validateLiveEirRecord(
  eirId: string,
  pageNumber: number,
  editedFields: EirExtractedFields,
  options?: { eventTimeConfirmed?: boolean },
  signal?: AbortSignal,
): Promise<EirValidateResponse & { candidateFields?: EirExtractedFields }> {
  const res = await apiPost<{
    candidateFields: EirExtractedFields
    validation: EirValidateResponse
  }>(
    `/eirs/local-demo/documents/${encodeURIComponent(eirId)}/validate`,
    {
      pageNumber,
      editedFields,
      eventTimeConfirmed: options?.eventTimeConfirmed ?? true,
    },
    signal,
    15000,
  )
  return {
    ...res.validation,
    candidateFields: res.candidateFields,
  }
}

export async function confirmLiveEirDocument(
  eirId: string,
  snapshot: EirReviewSnapshot,
  pages: Array<{
    pageNumber: number
    editedFields: EirExtractedFields
    eventTimeConfirmed: boolean
    multiContainerResolved?: boolean
  }>,
  signal?: AbortSignal,
): Promise<EirDocumentItem> {
  const detail = await apiPost<BackendDemoEirDetail>(
    `/eirs/local-demo/documents/${encodeURIComponent(eirId)}/confirm`,
    { pages, ...snapshot },
    signal,
    20000,
  )
  return mapBackendDemoDetailToDocumentItem(detail)
}

export async function rejectLiveEirDocument(
  eirId: string,
  reason: string,
  snapshot: EirReviewSnapshot,
  signal?: AbortSignal,
): Promise<EirDocumentItem> {
  const detail = await apiPost<BackendDemoEirDetail>(
    `/eirs/local-demo/documents/${encodeURIComponent(eirId)}/reject`,
    { reason, ...snapshot },
    signal,
    15000,
  )
  return mapBackendDemoDetailToDocumentItem(detail)
}

export async function seedLiveTravelPair(signal?: AbortSignal): Promise<{
  origin: EirDocumentItem
  destination: EirDocumentItem
}> {
  const res = await apiPost<{
    origin: BackendDemoEirDetail
    destination: BackendDemoEirDetail
  }>('/eirs/local-demo/seed-travel-pair', {}, signal, 45000)
  return {
    origin: mapBackendDemoDetailToDocumentItem(res.origin),
    destination: mapBackendDemoDetailToDocumentItem(res.destination),
  }
}

export async function fetchLiveEirTravelTimes(
  params?: {
    minHours?: number
    maxHours?: number
    minSamples?: number
  },
  signal?: AbortSignal,
): Promise<LiveTravelTimesResult> {
  const query = buildQueryString({
    minHours: params?.minHours,
    maxHours: params?.maxHours,
    minSamples: params?.minSamples,
  })
  return apiGet<LiveTravelTimesResult>(
    `/eirs/local-demo/travel-times${query}`,
    signal,
  )
}
