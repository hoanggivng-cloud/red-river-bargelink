import { ApiClientError, formatApiError } from '../../api/client'

/**
 * F4 error categories shown to the coordinator. Only the presentation changes:
 * the Backend status/message is kept, no value is replaced or recalculated.
 */
export type F4ErrorKind = 'SERVICE_UNAVAILABLE' | 'INSUFFICIENT_DATA' | 'TRIP_INELIGIBLE' | 'OTHER'

export type F4ErrorView = {
  kind: F4ErrorKind
  title: string
  message: string
  details: string[]
}

const INELIGIBLE_PATTERN = /không đáp ứng điều kiện/i

function backendReasons(error: ApiClientError): string[] {
  const reasons = (error.payload as { reasons?: unknown } | null)?.reasons
  return Array.isArray(reasons) ? reasons.filter((r): r is string => typeof r === 'string') : []
}

export function classifyF4Error(error: unknown): F4ErrorView {
  if (!(error instanceof ApiClientError)) {
    const fallback = formatApiError(error)
    return { kind: 'OTHER', title: fallback.title, message: fallback.message, details: [] }
  }
  if (error.kind === 'network' || error.kind === 'timeout') {
    return {
      kind: 'SERVICE_UNAVAILABLE',
      title: 'Không kết nối được dịch vụ tính toán',
      message: error.kind === 'timeout'
        ? 'Backend không phản hồi trong thời gian chờ. Chưa có kết quả; không dùng số liệu thay thế.'
        : 'Trình duyệt không kết nối được Backend. Kiểm tra Backend đang chạy rồi thử lại.',
      details: [error.message],
    }
  }
  const status = error.statusCode
  if (status === 502 || status === 503 || status === 504) {
    return {
      kind: 'SERVICE_UNAVAILABLE',
      title: 'Không kết nối được dịch vụ tính toán',
      message: 'Backend không nhận được kết quả hợp lệ từ dịch vụ tính toán (Optimizer). Chưa có kết quả; không dùng số liệu thay thế. Thử lại khi dịch vụ hoạt động.',
      details: [error.message],
    }
  }
  const reasons = backendReasons(error)
  if ((status === 400 || status === 422) && (reasons.length > 0 || INELIGIBLE_PATTERN.test(error.message))) {
    return {
      kind: 'TRIP_INELIGIBLE',
      title: 'Chuyến không đáp ứng điều kiện',
      message: 'Backend từ chối ghép tập lô với chuyến đã chọn. Chọn chuyến khác hoặc điều chỉnh tập lô/mức rủi ro.',
      details: reasons.length > 0 ? reasons : [error.message],
    }
  }
  if (status === 400 || status === 422) {
    return {
      kind: 'INSUFFICIENT_DATA',
      title: 'Dữ liệu không đủ để tính',
      message: 'Backend không thể tính với lựa chọn hoặc dữ liệu hiện có. Không có kết luận chi phí.',
      details: error.details.length > 0 ? error.details : [error.message],
    }
  }
  const fallback = formatApiError(error)
  return { kind: 'OTHER', title: fallback.title, message: fallback.message, details: fallback.details }
}
