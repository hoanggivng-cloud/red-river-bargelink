import type { CapabilitiesState } from '../context/writeAccess'

export type EirBrowserUploadAvailability = {
  /** Always false until an approved browser identity/actor contract exists. */
  available: false
  reason: string
}

/**
 * Explains why the browser cannot send an EIR document to OCR.
 *
 * The only upload routes (`POST /eirs/extract`, `POST /eirs/workflow`) are
 * guarded by an operator-held development token that the API contract forbids
 * sending from browser code (docs/api/tv5-eir-workflow-api-v1.md, "TV6
 * integration blocker"). There is therefore no browser upload path, whatever
 * the server reports; the reason shown depends on what the server reports.
 */
export function resolveEirBrowserUpload(
  capabilities: CapabilitiesState | undefined,
): EirBrowserUploadAvailability {
  // A missing capability state (e.g. a partial context) is treated like "still loading": closed.
  if (!capabilities || capabilities.kind === 'loading') {
    return { available: false, reason: 'Đang kiểm tra khả năng của máy chủ…' }
  }
  if (capabilities.kind === 'error') {
    return {
      available: false,
      reason: 'Không đọc được khả năng của máy chủ, nên giữ khóa việc gửi tệp.',
    }
  }
  if (!capabilities.capabilities.eirBrowserMutations) {
    return {
      available: false,
      reason:
        'Máy chủ chưa cho phép trình duyệt gửi chứng từ: đăng nhập người vận hành không tự cấp quyền tải lên; M5 về danh tính audit và quyền trên hồ sơ chưa được mở. Theo hợp đồng API hiện tại, chỉ người vận hành gửi được chứng từ qua công cụ tin cậy trên máy chủ.',
    }
  }
  return {
    available: false,
    reason:
      'Máy chủ báo có quyền ghi EIR, nhưng giao diện chưa có luồng gửi chứng từ theo hợp đồng xác thực đã duyệt.',
  }
}
