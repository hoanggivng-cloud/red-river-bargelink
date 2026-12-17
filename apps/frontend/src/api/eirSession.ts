import { apiGet, apiGetBlob, apiPost, apiPostFormData } from './client'
import type { BackendDemoEirDetail } from './eir'
import type { EirExtractedFields } from '../types/eir'
export type SessionEirOriginal =
  | {
      available: boolean
      sha256: string
      mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
      sizeBytes: number
      storedAt: string
      retainUntil: string
      reason?: undefined
    }
  | { available: false; reason: 'NOT_STORED' }
export type SessionEirDuplicate = {
  id: string
  status: 'pending' | 'confirmed' | 'rejected'
  uploadedAt: string
}
export type SessionEirDetail = BackendDemoEirDetail & {
  reviewEligibility: { isOwnUpload?: boolean; canReview: boolean; reason: string | null }
  /** Absent on responses from a Backend older than the F3 integrity contract. */
  original?: SessionEirOriginal
  duplicates?: {
    duplicateOfId: string | null
    activeSameContent: SessionEirDuplicate[]
  }
  uploadOutcome?: { replayed: boolean; duplicateOfId: string | null }
}
const base = '/eirs/session/documents'
export const listSessionEirs = (signal?: AbortSignal) =>
  apiGet<{ data: SessionEirDetail[] }>(base, signal)
/** One key per chosen file: a retry after a timeout replays instead of duplicating. */
export function newIdempotencyKey(): string {
  return `eir-${crypto.randomUUID()}`
}
export async function uploadSessionEir(
  file: File,
  idempotencyKey: string,
  duplicateAcknowledged = false,
) {
  const form = new FormData()
  form.append('file', file, file.name)
  form.append('dataLabel', 'synthetic')
  if (duplicateAcknowledged) form.append('duplicateAcknowledged', 'true')
  return apiPostFormData<SessionEirDetail>(base, form, undefined, {
    'Idempotency-Key': idempotencyKey,
  })
}
export async function fetchSessionEirOriginal(
  documentId: string,
  signal?: AbortSignal,
) {
  const { blob, headers } = await apiGetBlob(
    `${base}/${encodeURIComponent(documentId)}/original`,
    signal,
  )
  return { blob, serverSha256: headers.get('X-Eir-Original-Sha256') }
}
export async function sha256Hex(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
export function sessionSnapshot(detail: SessionEirDetail) {
  if (
    !detail.snapshot ||
    !Number.isSafeInteger(detail.snapshot.latestAttemptNumber) ||
    detail.snapshot.latestAttemptNumber < 1 ||
    !Number.isSafeInteger(detail.snapshot.reviewRevision) ||
    detail.snapshot.reviewRevision < 0 ||
    !/^[a-f0-9]{64}$/.test(detail.snapshot.snapshotHash)
  )
    throw new Error('Thiếu snapshot đã xem. Hãy tải lại hồ sơ.')
  return {
    expectedAttemptNumber: detail.snapshot.latestAttemptNumber,
    expectedSnapshotHash: detail.snapshot.snapshotHash,
    expectedRevision: detail.snapshot.reviewRevision,
  }
}
export const validateSessionEir = (
  detail: SessionEirDetail,
  pageNumber: number,
  editedFields: EirExtractedFields,
  eventTimeConfirmed: boolean,
) =>
  apiPost<{
    validation: { can_confirm: boolean }
    candidateFields: EirExtractedFields
  }>(
    `${base}/${encodeURIComponent(detail.document.id)}/validate`,
    {
      expectedAttemptNumber: sessionSnapshot(detail).expectedAttemptNumber,
      expectedContentSha256: detail.document.sha256,
      pageNumber,
      editedFields,
      eventTimeConfirmed,
    },
    undefined,
    15000,
  )
export const confirmSessionEir = (
  detail: SessionEirDetail,
  pages: Array<{
    pageNumber: number
    editedFields: EirExtractedFields
    eventTimeConfirmed: boolean
  }>,
) =>
  apiPost<SessionEirDetail>(
    `${base}/${encodeURIComponent(detail.document.id)}/confirm`,
    { ...sessionSnapshot(detail), pages },
    undefined,
    30000,
  )
export const rejectSessionEir = (detail: SessionEirDetail, reason: string) =>
  apiPost<SessionEirDetail>(
    `${base}/${encodeURIComponent(detail.document.id)}/reject`,
    { ...sessionSnapshot(detail), reason },
    undefined,
    15000,
  )

export type SessionTravelSummaryRow = {
  origin_node: string
  dest_node: string
  mode: string
  season: string | null
  data_status: string
  n: number
  insufficient_data: boolean
  median_hours: number | null
  p95_hours: number | null
  min_hours: number | null
  max_hours: number | null
}
export type SessionTravelStatistics = {
  provenance: { source: 'postgresql_session_workflow'; dataStatus: 'SYNTHETIC'; confirmedOnly: true; excluded: string[] }
  counts: { confirmedDocuments: number; distinctContent: number; duplicateContentExcluded: number; incompletePagesSkipped: number; recordsSent: number }
  exclusions: Array<{ documentId: string; reason: 'DUPLICATE_CONTENT'; keptDocumentId: string }>
  rules: { min_hours: number; max_hours: number; min_samples: number }
  response: null | {
    counts: { received: number; confirmed: number; not_confirmed: number; paired: number; excluded: number }
    excluded: Array<{ record_id: string; reason: string }>
    summary: SessionTravelSummaryRow[]
  }
}
/** F10 over confirmed PostgreSQL session documents (eir:read). */
export const fetchSessionTravelTimes = (minSamples: number, signal?: AbortSignal) =>
  apiGet<SessionTravelStatistics>(`/eirs/session/statistics/travel-times?minSamples=${encodeURIComponent(String(minSamples))}`, signal)
