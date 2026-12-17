import { apiGet, apiPost, ApiClientError } from './client'
import {
  AUTH_ROLES,
  AUTH_PERMISSIONS,
  type AuthRole,
  type AuthPermission,
  type VerifiedSession,
} from '../context/authSession'
export type AuthResponse = { session: VerifiedSession; csrfToken: string }
export function parseAuthResponse(raw: unknown): AuthResponse {
  const x = raw as {
    user?: { id?: unknown; displayName?: unknown }
    roles?: unknown
    permissions?: unknown
    csrfToken?: unknown
    expiresAt?: unknown
    idleExpiresAt?: unknown
  }
  if (
    !x ||
    typeof x !== 'object' ||
    typeof x.user?.id !== 'string' ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
      x.user.id,
    ) ||
    typeof x.user.displayName !== 'string' ||
    !x.user.displayName.trim() ||
    !Array.isArray(x.roles) ||
    x.roles.length !== 1 ||
    x.roles.some((r) => !AUTH_ROLES.includes(r as AuthRole)) ||
    !Array.isArray(x.permissions) ||
    x.permissions.some(
      (p) => !AUTH_PERMISSIONS.includes(p as AuthPermission),
    ) ||
    typeof x.csrfToken !== 'string' ||
    !/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/.test(x.csrfToken) ||
    typeof x.expiresAt !== 'string' ||
    !Number.isFinite(Date.parse(x.expiresAt)) ||
    typeof x.idleExpiresAt !== 'string' ||
    !Number.isFinite(Date.parse(x.idleExpiresAt)) ||
    Date.parse(x.idleExpiresAt) > Date.parse(x.expiresAt)
  )
    throw new ApiClientError({
      kind: 'response',
      message:
        'Phản hồi phiên đăng nhập không hợp lệ; quyền truy cập chưa được cấp.',
    })
  return {
    session: {
      kind: 'authenticated',
      userId: x.user.id,
      displayName: x.user.displayName,
      roles: [...x.roles] as AuthRole[],
      permissions: [...x.permissions] as AuthPermission[],
      expiresAt: x.expiresAt,
      idleExpiresAt: x.idleExpiresAt,
    },
    csrfToken: x.csrfToken,
  }
}
export const loginSession = async (username: string, password: string) =>
  parseAuthResponse(await apiPost('/auth/login', { username, password }))
export const readSession = async () =>
  parseAuthResponse(await apiGet('/auth/session'))
export const readCurrentUser = async () =>
  parseAuthResponse(await apiGet('/auth/me'))
export const readCsrf = () => apiGet<{ csrfToken: string }>('/auth/csrf')
export const logoutSession = () => apiPost<void>('/auth/logout', {})
export function authErrorMessage(error: unknown) {
  if (error instanceof ApiClientError) {
    if (error.statusCode === 401)
      return 'Tên đăng nhập hoặc mật khẩu không đúng, tài khoản bị khóa hoặc phiên không còn hiệu lực.'
    if (error.statusCode === 429)
      return 'Quá nhiều lần đăng nhập. Vui lòng chờ trước khi thử lại.'
    if (error.statusCode === 403)
      return 'Yêu cầu bị từ chối bởi chính sách Origin hoặc CSRF. Hãy kiểm tra lại phiên và cấu hình kết nối.'
    if (error.statusCode === 404)
      return 'Backend chưa cung cấp xác thực F14 trong môi trường này.'
    if (error.statusCode === 400)
      return 'Thông tin đăng nhập không đúng định dạng.'
  }
  return 'Không thể xác nhận phiên với Backend. Vui lòng thử lại; quyền ghi vẫn bị khóa.'
}
