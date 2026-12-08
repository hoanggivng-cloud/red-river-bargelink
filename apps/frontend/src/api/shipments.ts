import {
  ApiClientError,
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPostFormData,
  buildQueryString,
  type PaginatedResponse,
} from './client'
import type {
  CreateShipmentInput,
  ExcelImportSuccessResponse,
  ListShipmentsQuery,
  ShipmentRecord,
  UpdateShipmentInput,
} from '../types/shipments'

export function listShipments(
  query: ListShipmentsQuery,
  signal?: AbortSignal,
): Promise<PaginatedResponse<ShipmentRecord>> {
  const qs = buildQueryString(query)
  return apiGet<PaginatedResponse<ShipmentRecord>>(`/shipments${qs}`, signal)
}

export function getShipment(
  id: string,
  signal?: AbortSignal,
): Promise<ShipmentRecord> {
  return apiGet<ShipmentRecord>(`/shipments/${id}`, signal)
}

export function createShipment(
  input: CreateShipmentInput,
  signal?: AbortSignal,
): Promise<ShipmentRecord> {
  return apiPost<ShipmentRecord, CreateShipmentInput>(
    '/shipments',
    input,
    signal,
  )
}

export function updateShipment(
  id: string,
  input: UpdateShipmentInput,
  signal?: AbortSignal,
): Promise<ShipmentRecord> {
  return apiPatch<ShipmentRecord, UpdateShipmentInput>(
    `/shipments/${id}`,
    input,
    signal,
  )
}

export function deleteShipment(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  return apiDelete(`/shipments/${id}`, signal)
}

export async function importExcelWorkbook(
  file: File,
  dryRun: boolean,
  signal?: AbortSignal,
): Promise<ExcelImportSuccessResponse> {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('dryRun', dryRun ? 'true' : 'false')
  const result = await apiPostFormData<ExcelImportSuccessResponse>(
    '/imports/excel',
    formData,
    signal,
  )
  const counts = result?.rowCounts
  const rowCounts = [counts?.Locations, counts?.Routes, counts?.Tariffs, counts?.Shipments]
  if (
    result?.dryRun !== dryRun ||
    result.status !== (dryRun ? 'validated' : 'imported') ||
    !Array.isArray(result.errors) ||
    result.errors.length !== 0 ||
    !rowCounts.every((count) => typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) ||
    rowCounts.reduce<number>((sum, count) => sum + (count ?? 0), 0) !== result.totalRows
  ) {
    throw new ApiClientError({
      kind: 'response',
      message: dryRun
        ? 'Backend chưa xác nhận kết quả kiểm tra workbook.'
        : 'Backend chưa xác nhận kết quả nhập. Hãy kiểm tra các bản ghi trước khi thử lại.',
      payload: result,
    })
  }
  return result
}
