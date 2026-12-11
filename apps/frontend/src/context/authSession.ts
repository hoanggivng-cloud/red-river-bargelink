export type UiSession = {
  kind: 'demo_preview'
  username: string
  displayName: string
  remembered: boolean
  startedAt: string
}

/**
 * Simulated Demo-only test credentials requested for frontend preview.
 * Not real authentication, does not grant real API permissions, and never issues a JWT.
 */
export const DEMO_ACCOUNT = {
  username: 'admin',
  password: 'BargeLink123',
  displayName: 'Điều phối viên',
} as const

const DEMO_SESSION_KEY = 'bargelink.ui_demo_session.v1'

export function readDemoSession(): UiSession | null {
  if (typeof window === 'undefined') return null
  try {
    const raw =
      window.sessionStorage?.getItem(DEMO_SESSION_KEY) ??
      window.localStorage?.getItem(DEMO_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<UiSession>
    if (
      parsed.kind !== 'demo_preview' ||
      typeof parsed.displayName !== 'string'
    ) {
      return null
    }
    return {
      kind: 'demo_preview',
      username: typeof parsed.username === 'string' ? parsed.username : DEMO_ACCOUNT.username,
      displayName: parsed.displayName,
      remembered: Boolean(parsed.remembered),
      startedAt:
        typeof parsed.startedAt === 'string'
          ? parsed.startedAt
          : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function startDemoSession(remembered: boolean): UiSession {
  // Never store any password in localStorage or sessionStorage.
  const session: UiSession = {
    kind: 'demo_preview',
    username: DEMO_ACCOUNT.username,
    displayName: DEMO_ACCOUNT.displayName,
    remembered,
    startedAt: new Date().toISOString(),
  }
  if (typeof window !== 'undefined') {
    try {
      const serialized = JSON.stringify(session)
      window.sessionStorage?.setItem(DEMO_SESSION_KEY, serialized)
      window.localStorage?.setItem(DEMO_SESSION_KEY, serialized)
    } catch {
      // Ignore storage quota / private mode failures gracefully.
    }
  }
  return session
}

export function clearDemoSession(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage?.removeItem(DEMO_SESSION_KEY)
    window.localStorage?.removeItem(DEMO_SESSION_KEY)
  } catch {
    // Ignore storage failures.
  }
}

export function validateLoginInputs(username: string, password: string): {
  usernameError: string | null
  passwordError: string | null
} {
  const trimmedUser = username.trim()
  const usernameError = !trimmedUser
    ? 'Vui lòng nhập tên đăng nhập.'
    : trimmedUser.length < 3
      ? 'Tên đăng nhập cần ít nhất 3 ký tự.'
      : null

  const passwordError = !password
    ? 'Vui lòng nhập mật khẩu.'
    : password.length < 6
      ? 'Mật khẩu cần ít nhất 6 ký tự.'
      : null

  return { usernameError, passwordError }
}

export function authenticateDemoAccount(
  username: string,
  password: string,
): { ok: true } | { ok: false; error: string } {
  if (
    username.trim() === DEMO_ACCOUNT.username &&
    password === DEMO_ACCOUNT.password
  ) {
    return { ok: true }
  }
  return {
    ok: false,
    error:
      'Tên đăng nhập hoặc mật khẩu Demo chưa đúng. Vui lòng kiểm tra thông tin tài khoản Demo bên dưới.',
  }
}
