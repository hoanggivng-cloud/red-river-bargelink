import { getAuthSnapshot, expireSession, clearCsrf } from '../context/authSession'
const baseUrl =
  import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1'

export function getApiBaseUrl(): string {
  return baseUrl.replace(/\/$/, '')
}

export type PaginationMeta = {
  page: number
  limit: number
  total: number
  totalPages: number
  /** Shipments only: sums over every row matching the filter (all pages). */
  filteredTotals?: {
    containers20ft: number
    containers40ft: number
    containerCount: number
    teuTotal: number
  }
}

export type PaginatedResponse<T> = {
  data: T[]
  meta: PaginationMeta
}

export type ImportIssue = {
  sheet: string
  row: number
  field: string
  message: string
}

export type ImportRowCounts = {
  Locations: number
  Routes: number
  Tariffs: number
  Shipments: number
}

export type BackendErrorPayload = {
  statusCode?: number
  error?: string
  message?: string | string[]
  path?: string
  timestamp?: string
  code?: string
  status?: string
  totalRows?: number
  rowCounts?: ImportRowCounts
  errors?: ImportIssue[]
}

export type ApiErrorKind = 'network' | 'timeout' | 'http' | 'response'

export class ApiClientError extends Error {
  readonly kind: ApiErrorKind
  readonly statusCode: number | null
  readonly code: string | null
  readonly details: string[]
  readonly payload: BackendErrorPayload | null

  constructor(options: {
    kind: ApiErrorKind
    message: string
    statusCode?: number | null
    code?: string | null
    details?: string[]
    payload?: BackendErrorPayload | null
  }) {
    super(options.message)
    this.name = 'ApiClientError'
    this.kind = options.kind
    this.statusCode = options.statusCode ?? null
    this.code = options.code ?? null
    this.details = options.details ?? []
    this.payload = options.payload ?? null
  }
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }
  const serialized = search.toString()
  return serialized ? `?${serialized}` : ''
}

function summarizeHttpError(
  statusCode: number,
  payload: BackendErrorPayload | null,
): { message: string; details: string[] } {
  const rawMessages = payload?.message
  const details = Array.isArray(rawMessages)
    ? rawMessages.filter((item): item is string => typeof item === 'string')
    : typeof rawMessages === 'string' && rawMessages.trim()
      ? [rawMessages]
      : []

  if (statusCode === 400) {
    return {
      message:
        details[0] ?? 'Dữ liệu gửi lên chưa hợp lệ theo kiểm tra của Backend.',
      details,
    }
  }
  if (statusCode === 401) return { message: 'Phiên truy cập không hợp lệ hoặc chưa được xác thực. Thao tác chưa hoàn tất.', details: [] }
  if (statusCode === 403) {
    if (
      payload?.code === 'CATALOG_WRITES_DISABLED' ||
      payload?.code === 'CATALOG_WRITES_LOOPBACK_ONLY'
    ) {
      return {
        message:
          'Máy chủ đang ở chế độ chỉ đọc: quyền ghi chưa được cấp nên thêm, sửa, xóa và nhập dữ liệu bị khóa. Dữ liệu không bị thay đổi.',
        details: [],
      }
    }
    return {
      message: 'Máy chủ từ chối thao tác này. Dữ liệu không bị thay đổi.',
      details: [],
    }
  }
  if (statusCode === 404) {
    return {
      message: details[0] ?? 'Không tìm thấy bản ghi được yêu cầu.',
      details,
    }
  }
  if (statusCode === 409) {
    return {
      message:
        details[0] ?? 'Xung đột dữ liệu với bản ghi hiện có trong hệ thống.',
      details,
    }
  }
  if (statusCode === 413) {
    return {
      message:
        details[0] ?? 'Dung lượng tệp tải lên vượt quá giới hạn 5 MiB.',
      details,
    }
  }
  if (statusCode >= 500) {
    return {
      message: details[0] ?? 'Lỗi máy chủ Backend khi xử lý yêu cầu.',
      details,
    }
  }
  return {
    message: details[0] ?? `API trả HTTP ${statusCode}`,
    details,
  }
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  let payload: BackendErrorPayload | null = null
  try {
    const text = await response.text()
    if (text) {
      payload = JSON.parse(text) as BackendErrorPayload
    }
  } catch {
    payload = null
  }
  const { message, details } = summarizeHttpError(response.status, payload)
  return new ApiClientError({
    kind: 'http',
    message,
    statusCode: response.status,
    code: payload?.code ?? null,
    details,
    payload,
  })
}

async function request<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options?: {
    body?: unknown
    signal?: AbortSignal
    timeoutMs?: number
    headers?: Record<string, string>
    responseType?: 'json' | 'blob'
  },
): Promise<T> {
  const timeoutMs = options?.timeoutMs ?? 10000
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => {
    controller.abort(new DOMException('Request timeout', 'TimeoutError'))
  }, timeoutMs)

  const externalSignal = options?.signal
  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason)
  }
  externalSignal?.addEventListener('abort', onExternalAbort)

  try {
    externalSignal?.throwIfAborted()
    const headers: Record<string, string> = {
      Accept: options?.responseType === 'blob' ? '*/*' : 'application/json',
      ...(options?.headers ?? {}),
    }
    const init: RequestInit = {
      method,
      headers,
      signal: controller.signal,
      credentials: path.startsWith('/auth/') || getAuthSnapshot().kind === 'authenticated' ? 'include' : 'same-origin',
    }
    if (method !== 'GET') {
      if (path === '/auth/login') headers['X-F14-Client'] = 'browser-v1'
      else if (getAuthSnapshot().csrfToken) headers['X-CSRF-Token'] = getAuthSnapshot().csrfToken!
    }
    if (options?.body !== undefined) {
      if (options.body instanceof FormData) {
        // Leave Content-Type unset so the browser adds the multipart boundary.
        init.body = options.body
      } else {
        headers['Content-Type'] = 'application/json'
        init.body = JSON.stringify(options.body)
      }
    }

    const response = await fetch(`${getApiBaseUrl()}${path}`, init)
    if (!response.ok) {
      const error = await parseErrorResponse(response)
      if (path !== '/auth/login' && response.status === 401 && getAuthSnapshot().kind === 'authenticated' && !error.code?.startsWith('EIR_')) expireSession()
      if (response.status === 403 && error.code === 'AUTH_CSRF_INVALID') clearCsrf()
      throw error
    }
    if (method !== 'GET' && !path.startsWith('/auth/') && getAuthSnapshot().kind === 'authenticated' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event('bargelink:session-activity'))
    if (response.status === 204) {
      return undefined as T
    }
    if (options?.responseType === 'blob') {
      return {
        blob: await response.blob(),
        headers: response.headers,
      } as T
    }
    const text = await response.text()
    if (!text) {
      return undefined as T
    }
    try {
      return JSON.parse(text) as T
    } catch {
      throw new ApiClientError({
        kind: 'response',
        message: 'Backend trả nội dung không đúng định dạng JSON.',
      })
    }
  } catch (error: unknown) {
    if (error instanceof ApiClientError) {
      throw error
    }
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ApiClientError({
        kind: 'timeout',
        message: 'Hết thời gian chờ phản hồi từ NestJS Backend.',
      })
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiClientError({
      kind: 'network',
      message:
        'Không thể kết nối tới NestJS Backend. Kiểm tra dịch vụ backend hoặc cấu hình CORS/URL.',
    })
  } finally {
    window.clearTimeout(timeoutId)
    externalSignal?.removeEventListener('abort', onExternalAbort)
  }
}

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>('GET', path, { signal })
}

export async function apiPost<TResponse, TBody = unknown>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
  timeoutMs?: number,
): Promise<TResponse> {
  return request<TResponse>('POST', path, { body, signal, timeoutMs })
}

export async function apiPostFormData<TResponse>(
  path: string,
  formData: FormData,
  signal?: AbortSignal,
  headers?: Record<string, string>,
): Promise<TResponse> {
  return request<TResponse>('POST', path, {
    body: formData,
    signal,
    timeoutMs: 45000,
    headers,
  })
}

/** Authenticated binary GET (same credentials, CSRF-free, error parsing as JSON calls). */
export async function apiGetBlob(
  path: string,
  signal?: AbortSignal,
): Promise<{ blob: Blob; headers: Headers }> {
  return request<{ blob: Blob; headers: Headers }>('GET', path, {
    signal,
    timeoutMs: 30000,
    responseType: 'blob',
  })
}

export async function apiPatch<TResponse, TBody = unknown>(
  path: string,
  body: TBody,
  signal?: AbortSignal,
): Promise<TResponse> {
  return request<TResponse>('PATCH', path, { body, signal })
}

export async function apiDelete(
  path: string,
  signal?: AbortSignal,
): Promise<void> {
  return request<void>('DELETE', path, { signal })
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

export function formatApiError(error: unknown): {
  isOffline: boolean
  title: string
  message: string
  details: string[]
} {
  if (error instanceof ApiClientError) {
    if (error.kind === 'network') {
      return {
        isOffline: true,
        title: 'Backend chưa kết nối',
        message: error.message,
        details: [],
      }
    }
    if (error.kind === 'timeout') {
      return {
        isOffline: true,
        title: 'Backend phản hồi quá thời gian',
        message: error.message,
        details: [],
      }
    }
    if (error.kind === 'response') {
      return {
        isOffline: false,
        title: 'Phản hồi API không hợp lệ',
        message: error.message,
        details: error.details,
      }
    }
    const statusLabel = error.statusCode ? `HTTP ${error.statusCode}` : 'Lỗi API'
    return {
      isOffline: false,
      title: `Yêu cầu không thành công (${statusLabel})`,
      message: error.message,
      details: error.details.length > 1 ? error.details : [],
    }
  }
  return {
    isOffline: false,
    title: 'Đã xảy ra lỗi không xác định',
    message:
      error instanceof Error ? error.message : 'Không thể hoàn tất thao tác.',
    details: [],
  }
}

export type ServiceStatus = 'up' | 'down'

export type Health = {
  status: 'ok' | 'degraded'
  db: ServiceStatus
  optimizer: ServiceStatus
  ocr: ServiceStatus
}

export type HealthState =
  | { kind: 'loading' }
  | { kind: 'error'; message: string; checkedAt: string }
  | { kind: 'ready'; health: Health; checkedAt: string }
