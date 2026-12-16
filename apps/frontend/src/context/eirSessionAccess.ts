import type { CapabilitiesState } from './writeAccess'
import { hasSessionPermission, type AuthState } from './authSession'
export function sessionEirAccess(
  capabilities: CapabilitiesState,
  auth: AuthState,
) {
  const enabled =
    capabilities.kind === 'ready' &&
    capabilities.capabilities.eirSessionWorkflow === true &&
    capabilities.capabilities.authentication === 'session'
  return {
    canRead: enabled && hasSessionPermission('eir:read', auth),
    canUpload: enabled && hasSessionPermission('eir:upload', auth),
    hasReview: enabled && hasSessionPermission('eir:review', auth),
  }
}
