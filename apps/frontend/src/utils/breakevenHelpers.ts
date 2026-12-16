import type {
  BreakevenResponse,
  ContainerProfile,
} from '../types/breakeven'
import type { TariffRecord } from '../types/catalog'

export type TariffContainerTag = '20ft' | '40ft' | 'unspecified'

export const CONTAINER_PROFILE_LABELS: Record<ContainerProfile, string> = {
  '20ft': 'Chỉ container 20 ft',
  '40ft': 'Chỉ container 40 ft',
  mixed: 'Hỗn hợp 20 ft + 40 ft (chờ TV1 chốt D5)',
}

export function resolveContainerProfile(
  n20: number,
  n40: number,
): ContainerProfile | null {
  if (n20 <= 0 && n40 <= 0) return null
  if (n20 > 0 && n40 > 0) return 'mixed'
  return n40 > 0 ? '40ft' : '20ft'
}

/**
 * Reads explicit 20ft/40ft metadata from tariff code/name for compatibility hints only.
 * Never extrapolates, converts, or multiplies prices between container sizes.
 */
export function detectTariffContainerTag(
  tariff: Pick<TariffRecord, 'code' | 'name' | 'basis'>,
): TariffContainerTag {
  if (tariff.basis !== 'per_container') return 'unspecified'
  const haystack = `${tariff.code} ${tariff.name}`.toLowerCase()
  const has20 = /\b20\s*ft\b|20ft|_20\b/.test(haystack)
  const has40 = /\b40\s*ft\b|40ft|_40\b/.test(haystack)
  if (has20 && !has40) return '20ft'
  if (has40 && !has20) return '40ft'
  return 'unspecified'
}

export function isIcdOrFirstMileTariff(
  tariff: Pick<TariffRecord, 'code' | 'name' | 'feeKind'>,
): boolean {
  if (tariff.feeKind === 'first_mile') return true
  const haystack = `${tariff.code} ${tariff.name}`.toLowerCase()
  return haystack.includes('icd')
}

export function buildInsufficientInputResponse(args: {
  containerProfile: ContainerProfile
  selectedTariffs: TariffRecord[]
  hasPenalty: boolean
  isMockMode: boolean
}): BreakevenResponse {
  const missing: string[] = []
  const { containerProfile, selectedTariffs, hasPenalty } = args

  if (selectedTariffs.length === 0) {
    missing.push(
      'Chưa chọn khoản phí nào cho phương án Đường bộ thẳng và Đa phương thức (D11).',
    )
  } else {
    const hasDirectRoad = selectedTariffs.some(
      (t) => t.mode === 'road' && !isIcdOrFirstMileTariff(t),
    )
    const hasWaterway = selectedTariffs.some((t) => t.mode === 'waterway')

    if (!hasDirectRoad) {
      missing.push(
        'Thiếu biểu phí đường bộ trực tiếp KCN → Cảng (không gộp phí đầu kéo KCN → ICD hay nâng hạ ICD vào phương án xe tải thẳng).',
      )
    }
    if (!hasWaterway) {
      missing.push(
        'Thiếu biểu phí đường thủy / sà lan cho phương án Đa phương thức.',
      )
    }
  }

  if (containerProfile === '40ft' || containerProfile === 'mixed') {
    const has40ftTariff = selectedTariffs.some(
      (t) =>
        t.basis !== 'per_container' || detectTariffContainerTag(t) === '40ft',
    )
    if (!has40ftTariff) {
      missing.push(
        'Thiếu biểu phí đơn vị cho container 40 ft (hệ thống không tự nhân đôi đơn giá 20 ft để suy ra giá 40 ft).',
      )
    }
  }

  if (containerProfile === 'mixed') {
    missing.push(
      'Lô hàng trộn 20 ft + 40 ft đang chờ TV1 chốt quy cách xử lý trong schema và bộ giải (D5).',
    )
  }

  if (!hasPenalty) {
    missing.push(
      'Chưa nhập tiền phạt lỡ tàu π theo lô (để trống sẽ trả INSUFFICIENT_DATA theo D14, không tự điền 0).',
    )
  }

  return {
    contract_version: 'f4-proposed.d1-d11',
    data_status: args.isMockMode ? 'synthetic' : 'real',
    status: 'INSUFFICIENT_DATA',
    fixture_container_scope: containerProfile,
    fixture_container_label: `Kiểm tra đầu vào cho lô: ${CONTAINER_PROFILE_LABELS[containerProfile]}`,
    cost_scope_label:
      'Chưa tính tổng chi phí do thiếu dữ liệu đầu vào bắt buộc (theo đề xuất D3/D14).',
    road_total_vnd: null,
    multimodal_total_vnd: null,
    breakeven_point: null,
    breakeven_p_star: null,
    p_star_confirmed: false,
    interpretation:
      'Đầu vào hiện chưa đủ dữ liệu bắt buộc theo hợp đồng đề xuất D3/D11/D14. Hệ thống giữ null cho các chỉ số chi phí và điểm hòa vốn, không tự tính hoặc tự điền giá trị mặc định.',
    breakdown: [],
    missing_items: missing,
  }
}
