import type { ServerCapabilities } from '../api/capabilities'
import type { DataMode } from '../services/dataService'

export type CapabilitiesState =
  | { kind: 'loading' }
  | { kind: 'ready'; capabilities: ServerCapabilities }
  | { kind: 'error' }

export type CatalogWriteAccess = {
  canWrite: boolean
  /** Vietnamese explanation shown next to disabled write actions. */
  reason: string | null
}

export const READ_ONLY_REASON =
  'Máy chủ đang ở chế độ chỉ đọc: chưa có xác thực người dùng nên thêm, sửa, xóa và nhập dữ liệu bị khóa.'

/**
 * Mock mode writes only to the in-browser simulation store. Backend mode
 * writes only when the server explicitly reports catalogWrites=true; loading
 * and errors fail closed.
 */
export function resolveCatalogWriteAccess(
  dataMode: DataMode,
  capabilities: CapabilitiesState,
): CatalogWriteAccess {
  if (dataMode === 'mock') return { canWrite: true, reason: null }
  if (capabilities.kind === 'loading')
    return { canWrite: false, reason: 'Đang kiểm tra quyền ghi của máy chủ…' }
  if (capabilities.kind === 'error')
    return {
      canWrite: false,
      reason:
        'Không xác định được quyền ghi của máy chủ, nên thao tác ghi tạm khóa để bảo vệ dữ liệu.',
    }
  return capabilities.capabilities.catalogWrites
    ? { canWrite: true, reason: null }
    : { canWrite: false, reason: READ_ONLY_REASON }
}
