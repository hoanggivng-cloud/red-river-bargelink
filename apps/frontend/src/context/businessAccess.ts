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
  if (mode === 'mock' && auth.kind !== 'authenticated')
    return { canWrite: true, reason: null }
  const policy = policies[action]
  if (auth.kind === 'loading' || auth.busy)
    return {
      canWrite: false,
      reason: 'Đang xác nhận phiên đăng nhập. Vui lòng chờ.',
      blockedBy: 'session' as const,
    }
  if (auth.kind !== 'authenticated' || auth.session?.kind !== 'authenticated')
    return {
      canWrite: false,
      reason:
        auth.kind === 'expired'
          ? 'Phiên đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.'
          : 'Chưa xác nhận được phiên đăng nhập Backend. Vui lòng đăng nhập hoặc kiểm tra lại kết nối.',
      blockedBy: 'session' as const,
    }
  if (
    Date.parse(auth.session.expiresAt) <= Date.now() ||
    Date.parse(auth.session.idleExpiresAt) <= Date.now()
  )
    return {
      canWrite: false,
      reason: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
      blockedBy: 'session' as const,
    }
  if (
    !policy.permission ||
    !auth.session.permissions.some((p) => p === policy.permission)
  )
    return {
      canWrite: false,
      reason:
        'Chế độ chỉ xem. Vai trò hiện tại được phép tra cứu nhưng không được thay đổi dữ liệu tại chức năng này.',
      blockedBy: 'role' as const,
    }
  if (!hasSessionPermission(policy.permission, auth))
    return {
      canWrite: false,
      reason:
        'Phiên cần được xác nhận lại trước khi ghi dữ liệu. Vui lòng kiểm tra lại phiên.',
      blockedBy: 'session' as const,
    }
  if (capabilities?.kind === 'loading')
    return {
      canWrite: false,
      reason: 'Đang kiểm tra khả năng cung cấp chức năng của Backend…',
      blockedBy: 'capability' as const,
    }
  if (capabilities?.kind !== 'ready')
    return {
      canWrite: false,
      reason:
        'Chưa xác định được trạng thái Backend; thao tác ghi đang bị khóa.',
      blockedBy: 'capability' as const,
    }
  if (capabilities.capabilities.authentication !== 'session')
    return {
      canWrite: false,
      reason: 'Backend chưa sẵn sàng xác thực phiên cho chức năng này.',
      blockedBy: 'capability' as const,
    }
  if (capabilities.capabilities[policy.capability] !== true)
    return {
      canWrite: false,
      reason:
        'Vai trò có quyền thao tác, nhưng chức năng đang bị khóa bởi cấu hình hoặc trạng thái sẵn sàng của Backend.',
      blockedBy: 'capability' as const,
    }
  if (!policy.gate)
    return {
      canWrite: false,
      reason:
        'Chức năng chưa sẵn sàng theo gate nghiệp vụ hiện tại; quyền tài khoản không tự mở chức năng.',
      blockedBy: 'readiness' as const,
    }
  return { canWrite: true, reason: null }
}
