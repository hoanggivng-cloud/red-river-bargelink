import { resolveBusinessAccess } from './businessAccess'
import type { AuthState } from './authSession'
import type { ServerCapabilities } from '../api/capabilities'
import type { DataMode } from '../services/dataService'

export type CapabilitiesState =
  | { kind: 'loading' }
  | { kind: 'ready'; capabilities: ServerCapabilities }
  | { kind: 'error' }

export type CatalogWriteAccess = {
  blockedBy?: 'session' | 'role' | 'capability' | 'readiness'
  visible?: boolean
  canWrite: boolean
  /** Vietnamese explanation shown next to disabled write actions. */
  reason: string | null
}

export const READ_ONLY_REASON =
  'Máy chủ đang ở chế độ chỉ đọc: quyền ghi chưa được cấp nên thêm, sửa, xóa và nhập dữ liệu bị khóa.'

/**
 * Mock mode writes only to the in-browser simulation store. Backend mode
 * writes only when the server explicitly reports catalogWrites=true AND the
 * verified session carries the action's permission; loading and errors fail
 * closed.
 */
export type CatalogWriteAction = 'catalogWrite' | 'shipmentWrite' | 'shipmentImport'

export function resolveCatalogWriteAccess(
  dataMode: DataMode,
  capabilities: CapabilitiesState,
  action: CatalogWriteAction = 'catalogWrite',
  auth?: AuthState,
): CatalogWriteAccess {
  return resolveBusinessAccess(action, dataMode, capabilities, auth)
}
