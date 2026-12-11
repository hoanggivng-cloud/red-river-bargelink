import type { EirDocumentItem } from '../types/eir'
import type { PlanSummaryRecord } from '../types/planning'
import type { ShipmentRecord } from '../types/shipments'
import { ApiClientError, formatApiError } from '../api/client'

export type DashboardShipmentData = {
  records: ShipmentRecord[]
  total: number
  containers: number
  teu: number
  containers20ft: number
  containers40ft: number
  containsSynthetic: boolean
  refreshedAt: string
}

export type DashboardPlansData = {
  records: PlanSummaryRecord[]
  total: number
}

export type DashboardEirData = {
  records: Array<{ status: string; dataLabel?: string }>
  visibleCount: number
  pending: number
  confirmed: number
  rejected: number
}

export function describeEirReadError(error: unknown) {
  const formatted = formatApiError(error)
  if (error instanceof ApiClientError && error.statusCode === 404) {
    return {
      message: 'Danh sách EIR nghiên cứu hiện chưa khả dụng.',
      diagnostics: ['HTTP 404: Backend chưa cung cấp danh sách trong phiên hiện tại hoặc access gate đang chặn.'],
    }
  }
  return { message: formatted.message, diagnostics: formatted.details }
}

export async function loadAllPages<T>(
  fetchPage: (page: number, signal: AbortSignal) => Promise<{
    data: T[]
    meta: { total: number; totalPages: number }
  }>,
  signal: AbortSignal,
) {
  const first = await fetchPage(1, signal)
  const records = [...first.data]
  for (let page = 2; page <= first.meta.totalPages; page += 1) {
    const next = await fetchPage(page, signal)
    records.push(...next.data)
  }
  if (records.length !== first.meta.total) {
    throw new Error('Danh sách thay đổi trong lúc tải trang; chưa thể tổng hợp tổng số chính xác. Hãy thử tải lại.')
  }
  return { records, total: first.meta.total }
}

export function shipmentSummary(records: ShipmentRecord[], total: number): DashboardShipmentData {
  return {
    records,
    total,
    containers: records.reduce((sum, row) => sum + row.containerCount, 0),
    teu: records.reduce((sum, row) => sum + row.teuTotal, 0),
    containers20ft: records.reduce((sum, row) => sum + row.containers20ft, 0),
    containers40ft: records.reduce((sum, row) => sum + row.containers40ft, 0),
    containsSynthetic: records.some((row) => row.dataLabel === 'synthetic'),
    refreshedAt: new Date().toISOString(),
  }
}

export function summarizeEir(records: DashboardEirData['records'], visibleCount = records.length): DashboardEirData {
  return {
    records,
    visibleCount,
    pending: records.filter((record) => record.status === 'pending').length,
    confirmed: records.filter((record) => record.status === 'confirmed').length,
    rejected: records.filter((record) => record.status === 'rejected').length,
  }
}

export function summarizeMockEirDocuments(documents: EirDocumentItem[]): DashboardEirData {
  const records = documents.flatMap((document) => document.extract.records.map((record) => ({
    status: record.status,
    dataLabel: document.dataLabel,
  })))
  return summarizeEir(records, records.length)
}
