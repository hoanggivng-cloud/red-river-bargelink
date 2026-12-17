import type { CapabilitiesState } from './writeAccess'
import type { DataMode } from '../services/dataService'
import {
  hasSessionPermission,
  getAuthSnapshot,
  type AuthState,
} from './authSession'
export type BusinessAction =
  | 'catalogWrite'
  | 'shipmentWrite'
  | 'shipmentImport'
  | 'planCreate'
  | 'researchPlanCreate'
  | 'researchCalculate'
  | 'optimizerCalculate'
  | 'eirUpload'
  | 'eirValidate'
  | 'eirReview'
  | 'eirSeed'
const policies = {
  eirSeed: { permission: null, capability: 'eirLocalDemo', gate: false },
  catalogWrite: {
    permission: 'catalog:write',
    capability: 'catalogWrites',
    gate: true,
  },
  shipmentWrite: {
    permission: 'shipment:write',
    capability: 'catalogWrites',
    gate: true,
  },
  shipmentImport: {
    permission: 'shipment:import',
    capability: 'catalogWrites',
    gate: true,
  },
  planCreate: {
    permission: 'plan:create',
    capability: 'planCreate',
    gate: false,
  },
  researchPlanCreate: {
    permission: 'research:plan:create',
    capability: 'researchPlanningWrite',
    gate: true,
  },
  researchCalculate: {
    permission: 'research:calculate',
    capability: 'researchPlanningWrite',
    gate: true,
  },
  optimizerCalculate: {
    permission: 'research:calculate',
    capability: 'optimizerResearchDemo',
    gate: true,
  },
  eirUpload: {
    permission: 'eir:upload',
    capability: 'eirBrowserMutations',
    gate: false,
  },
  eirValidate: {
    permission: 'eir:validate',
    capability: 'eirBrowserMutations',
    gate: false,
  },
  eirReview: {
    permission: 'eir:review',
    capability: 'eirBrowserMutations',
    gate: false,
  },
} as const
export function resolveBusinessAccess(
  action: BusinessAction,
  mode: DataMode,
  capabilities: CapabilitiesState | undefined,
  auth: AuthState = getAuthSnapshot(),
) {
  if (mode === 'mock' && auth.kind !== 'authenticated') return { canWrite: true, reason: null }
  if (capabilities?.kind === 'loading')
    return {
      canWrite: false,
      reason: 'Đang kiểm tra quyền và capability của Backend…',
    }
  if (capabilities?.kind !== 'ready')
    return {
      canWrite: false,
      reason: 'Không xác định được capability; thao tác ghi đang bị khóa.',
    }
  const policy = policies[action]
  if (capabilities.capabilities[policy.capability] !== true)
    return {
      canWrite: false,
      reason: 'Máy chủ đang ở chế độ chỉ đọc hoặc chưa bật chức năng này.',
    }
  if (auth.kind !== 'authenticated')
    return {
      canWrite: false,
      reason:
        'Cần phiên đăng nhập Backend hợp lệ; danh tính Demo không cấp quyền ghi.',
    }
  if (!policy.gate)
    return {
      canWrite: false,
      reason: action.startsWith('eir')
        ? 'EIR vẫn chỉ đọc: luồng review có xác minh chưa mở cho trình duyệt; cần gate nghiệp vụ và uploader hợp lệ.'
        : 'Chức năng ghi này chưa được cấp quyền theo hợp đồng M3.',
    }
  if (
    capabilities.capabilities.authentication !== 'session' ||
    !hasSessionPermission(policy.permission, auth)
  )
    return {
      canWrite: false,
      reason:
        'Phiên chưa được xác nhận hoặc không có quyền thực hiện thao tác này.',
    }
  return { canWrite: true, reason: null }
}
