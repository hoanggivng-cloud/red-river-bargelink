import { apiGet, apiPost, apiPostFormData } from './client'
import type { BackendDemoEirDetail } from './eir'
import type { EirExtractedFields } from '../types/eir'
export type SessionEirDetail = BackendDemoEirDetail & {
  reviewEligibility: { canReview: boolean; reason: string | null }
}
const base = '/eirs/session/documents'
export const listSessionEirs = (signal?: AbortSignal) =>
  apiGet<{ data: SessionEirDetail[] }>(base, signal)
export async function uploadSessionEir(file: File) {
  const form = new FormData()
  form.append('file', file, file.name)
  form.append('dataLabel', 'synthetic')
  return apiPostFormData<SessionEirDetail>(base, form)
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
