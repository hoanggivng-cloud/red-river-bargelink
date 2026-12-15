export const AUTH_ROLES = [
  'ADMIN',
  'PLANNER',
  'OCR_UPLOADER',
  'EIR_REVIEWER',
  'VIEWER',
  // D10: explicit synthetic F1/F2 write roles (never implied by ADMIN).
  'CATALOG_EDITOR',
  'SHIPMENT_EDITOR',
] as const
export type AuthRole = (typeof AUTH_ROLES)[number]
export const AUTH_PERMISSIONS = [
  'auth:session:read',
  'auth:session:logout',
  'auth:sessions:revoke',
  'catalog:read',
  'shipment:read',
  'plan:read',
  'research:read',
  'report:read',
  'eir:read',
  'research:calculate',
  'research:plan:create',
  'eir:upload',
  'eir:validate',
  'eir:review',
  'catalog:write',
  'shipment:write',
  'shipment:import',
] as const
export type AuthPermission = (typeof AUTH_PERMISSIONS)[number]
export type VerifiedSession = {
  kind: 'authenticated'
  userId: string
  displayName: string
  roles: AuthRole[]
  permissions: AuthPermission[]
  expiresAt: string
  idleExpiresAt: string
}
export type UiSession =
  | VerifiedSession
  | {
      kind: 'demo_preview'
      displayName: string
      username: string
      remembered: boolean
      startedAt: string
    }
export type AuthState = {
  kind:
    | 'loading'
    | 'anonymous'
    | 'authenticated'
    | 'demo_preview'
    | 'expired'
    | 'unavailable'
    | 'error'
  session: UiSession | null
  csrfToken: string | null
  busy: boolean
  message: string | null
}
const initial: AuthState = {
  kind: 'loading',
  session: null,
  csrfToken: null,
  busy: false,
  message: null,
}
let state = initial,
  operation = 0
const listeners = new Set<() => void>()
export const getAuthSnapshot = () => state
export const getServerAuthSnapshot = () => initial
export const subscribeAuth = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function setAuthState(next: AuthState) {
  state = next
  for (const listener of listeners) listener()
}
export const beginAuthOperation = () => ++operation
export const isCurrentAuthOperation = (id: number) => id === operation
export function expireSession(
  message = 'Phiên đăng nhập đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.',
) {
  operation++
  setAuthState({
    kind: 'expired',
    session: null,
    csrfToken: null,
    busy: false,
    message,
  })
}
export function clearCsrf() {
  setAuthState({
    ...state,
    csrfToken: null,
    message:
      'Phiên CSRF không hợp lệ. Hãy kiểm tra lại phiên trước khi thao tác.',
  })
}
export function hasSessionPermission(permission: string, auth = state) {
  return (
    auth.kind === 'authenticated' &&
    !auth.busy &&
    auth.session?.kind === 'authenticated' &&
    Boolean(auth.csrfToken) &&
    auth.session.permissions.some((p) => p === permission) &&
    Date.parse(auth.session.expiresAt) > Date.now() &&
    Date.parse(auth.session.idleExpiresAt) > Date.now()
  )
}
export function startDemoSession(remembered = false): UiSession {
  return {
    kind: 'demo_preview',
    displayName: 'Xem trước Demo',
    username: 'demo',
    remembered,
    startedAt: new Date().toISOString(),
  }
}
export function clearDemoSession() {
  if (typeof window === 'undefined') return
  try {
    window.localStorage?.removeItem('bargelink.ui_demo_session.v1')
    window.sessionStorage?.removeItem('bargelink.ui_demo_session.v1')
  } catch {
    /* No persistent credentials. */
  }
}
export function validateLoginInputs(username: string, password: string) {
  return {
    usernameError: !username.trim()
      ? 'Vui lòng nhập tên đăng nhập.'
      : !/^[a-zA-Z0-9._-]{3,64}$/.test(username.trim())
        ? 'Tên đăng nhập cần 3–64 ký tự chữ, số, dấu chấm, gạch dưới hoặc gạch ngang.'
        : null,
    passwordError: !password
      ? 'Vui lòng nhập mật khẩu.'
      : [...password].length > 128 ||
          new TextEncoder().encode(password).length > 1024
        ? 'Mật khẩu vượt quá giới hạn đăng nhập.'
        : null,
  }
}
