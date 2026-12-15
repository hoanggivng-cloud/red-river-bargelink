import { ApiClientError } from '../api/client'
import { fetchServerCapabilities } from '../api/capabilities'
import {
  loginSession,
  logoutSession,
  readSession,
  readCurrentUser,
  readCsrf,
  authErrorMessage,
  type AuthResponse,
} from '../api/auth'
import {
  beginAuthOperation,
  isCurrentAuthOperation,
  getAuthSnapshot,
  setAuthState,
  expireSession,
  clearDemoSession,
  startDemoSession,
  subscribeAuth,
} from './authSession'
let channel: BroadcastChannel | null = null
function accept(result: AuthResponse, id: number) {
  if (!isCurrentAuthOperation(id)) return
  if (
    Math.min(
      Date.parse(result.session.expiresAt),
      Date.parse(result.session.idleExpiresAt),
    ) <= Date.now()
  ) {
    expireSession()
    return
  }
  setAuthState({ kind: 'authenticated', ...result, busy: false, message: null })
}
export async function restoreAuthentication(
  checkDetails = false,
  silent = false,
) {
  if (getAuthSnapshot().busy) return
  const id = beginAuthOperation(),
    previous = getAuthSnapshot()
  if (!silent || previous.kind !== 'authenticated')
    setAuthState({
      ...previous,
      kind: previous.kind === 'authenticated' ? 'authenticated' : 'loading',
      busy: true,
      message: null,
    })
  try {
    const capabilities = await fetchServerCapabilities()
    if (!isCurrentAuthOperation(id)) return
    if (capabilities.authentication !== 'session') {
      setAuthState({
        kind: 'unavailable',
        session: null,
        csrfToken: null,
        busy: false,
        message:
          'Backend chưa bật xác thực F14. Chế độ xem trước không cấp quyền ghi.',
      })
      return
    }
    const result = checkDetails ? await readCurrentUser() : await readSession()
    if (checkDetails) {
      const csrf = await readCsrf()
      if (csrf.csrfToken !== result.csrfToken)
        throw new Error('Session changed during verification')
    }
    accept(result, id)
  } catch (error) {
    if (!isCurrentAuthOperation(id)) return
    const anonymous =
      error instanceof ApiClientError && error.statusCode === 401
    setAuthState({
      kind: anonymous ? 'anonymous' : 'error',
      session: null,
      csrfToken: null,
      busy: false,
      message: anonymous ? null : authErrorMessage(error),
    })
  }
}
export async function signIn(username: string, password: string) {
  const id = beginAuthOperation()
  setAuthState({ ...getAuthSnapshot(), busy: true, message: null })
  try {
    const result = await loginSession(username, password)
    if (!isCurrentAuthOperation(id)) return
    clearDemoSession()
    accept(result, id)
    channel?.postMessage('session-changed')
  } catch (error) {
    if (isCurrentAuthOperation(id))
      setAuthState({
        kind: 'anonymous',
        session: null,
        csrfToken: null,
        busy: false,
        message: authErrorMessage(error),
      })
    throw error
  }
}
export function enterDemoPreview() {
  beginAuthOperation()
  setAuthState({
    kind: 'demo_preview',
    session: startDemoSession(),
    csrfToken: null,
    busy: false,
    message: 'Mô phỏng · Danh tính chưa xác minh; không có quyền Backend.',
  })
}
export async function signOut() {
  const snapshot = getAuthSnapshot(),
    id = beginAuthOperation()
  if (snapshot.kind === 'demo_preview') {
    clearDemoSession()
    setAuthState({
      kind: 'anonymous',
      session: null,
      csrfToken: null,
      busy: false,
      message: null,
    })
    return
  }
  setAuthState({ ...snapshot, busy: true, message: null })
  try {
    await logoutSession()
    if (!isCurrentAuthOperation(id)) return
    clearDemoSession()
    setAuthState({
      kind: 'anonymous',
      session: null,
      csrfToken: null,
      busy: false,
      message: null,
    })
    channel?.postMessage('session-changed')
  } catch (error) {
    if (isCurrentAuthOperation(id))
      setAuthState({
        kind: 'error',
        session: null,
        csrfToken: null,
        busy: false,
        message:
          'Backend chưa xác nhận đăng xuất; phiên có thể vẫn còn hiệu lực. Kiểm tra lại kết nối và phiên.',
      })
    throw error
  }
}
export function startAuthentication() {
  // Only session-change/activity events, never a background keep-alive heartbeat.
  let timer: ReturnType<typeof setTimeout> | undefined
  let pendingChange = false,
    pendingSilent = true,
    stopped = false
  const updateTimer = () => {
    clearTimeout(timer)
    const s = getAuthSnapshot()
    if (s.kind === 'authenticated' && s.session?.kind === 'authenticated') {
      const ms =
        Math.min(
          Date.parse(s.session.expiresAt),
          Date.parse(s.session.idleExpiresAt),
        ) - Date.now()
      timer = setTimeout(() => expireSession(), Math.max(0, ms))
    }
  }
  const unsubscribe = subscribeAuth(() => {
    updateTimer()
    if (pendingChange && !getAuthSnapshot().busy) {
      const silent = pendingSilent
      pendingChange = false
      pendingSilent = true
      queueMicrotask(() => {
        if (!stopped) void restoreAuthentication(false, silent)
      })
    }
  })
  const recheck = (silent: boolean) => {
    if (getAuthSnapshot().busy) {
      pendingChange = true
      pendingSilent = pendingSilent && silent
    } else void restoreAuthentication(false, silent)
  }
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('bargelink.f14.session.v1')
    channel.onmessage = (event) => {
      if (event.data === 'session-changed') recheck(false)
      if (event.data === 'session-activity') recheck(true)
    }
  }
  const focus = () => {
    if (getAuthSnapshot().kind === 'authenticated') recheck(true)
  }
  const activity = () => {
    if (getAuthSnapshot().kind === 'authenticated') {
      // A metadata refresh must not toggle canCalculate and re-run POST effects.
      recheck(true)
      channel?.postMessage('session-activity')
    }
  }
  window.addEventListener('focus', focus)
  window.addEventListener('bargelink:session-activity', activity)
  void restoreAuthentication()
  return () => {
    stopped = true
    pendingChange = false
    beginAuthOperation()
    const s = getAuthSnapshot()
    if (s.busy) setAuthState({ ...s, busy: false })
    clearTimeout(timer)
    unsubscribe()
    channel?.close()
    channel = null
    window.removeEventListener('focus', focus)
    window.removeEventListener('bargelink:session-activity', activity)
  }
}
