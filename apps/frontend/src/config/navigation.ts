export type PageId =
  | 'overview'
  | 'shipments'
  | 'eir'
  | 'planning'
  | 'results'
  | 'comparison'
  | 'what-if'
  | 'catalog'

export type NavGroup = 'operations' | 'analytics'

export type NavPage = {
  id: PageId
  name: string
  group: NavGroup
  subtitle: string
  stageLabel: string
  hidden?: boolean
}

export const NAV_PAGES: readonly NavPage[] = [
  {
    id: 'overview',
    name: 'Tổng quan',
    group: 'operations',
    subtitle:
      'Theo dõi lô hàng và kết nối dịch vụ trên hành lang Bắc Ninh – Hải Phòng.',
    stageLabel: 'Hoạt động',
  },
  {
    id: 'shipments',
    name: 'Lô hàng',
    group: 'operations',
    subtitle:
      'Quản lý danh sách lô hàng xuất khẩu theo tuần, nhập form hoặc tải workbook Excel (.xlsx).',
    stageLabel: 'Đang kết nối',
  },
  {
    id: 'eir',
    name: 'EIR',
    group: 'operations',
    subtitle:
      'Số hóa phiếu giao nhận container, đối soát check digit ISO 6346 và xác nhận thủ công.',
    stageLabel: 'EIR',
  },
  {
    id: 'planning',
    name: 'Lập kế hoạch',
    group: 'operations',
    subtitle:
      'Tính hòa vốn nhanh một lô và cấu hình bài toán tối ưu tuần theo chi phí, rủi ro β và phát thải.',
    stageLabel: 'Lập kế hoạch',
  },
  {
    id: 'results',
    name: 'Kết quả',
    group: 'operations',
    subtitle:
      'Xem kết quả phân bổ, bản đồ hành lang và lịch chuyến sà lan khi có giờ ETD/ETA đã xác minh.',
    stageLabel: 'Bản đồ & phân bổ',
  },
  {
    id: 'comparison',
    name: 'So sánh',
    group: 'analytics',
    subtitle:
      'Đối chiếu phương án tối ưu với toàn bộ xe tải, luật kinh nghiệm và đường cong chi phí – CO₂e.',
    stageLabel: 'So sánh',
  },
  {
    id: 'what-if',
    name: 'What-if',
    hidden: true,
    group: 'analytics',
    subtitle:
      'So sánh hai kịch bản nghiên cứu đã chạy sẵn; chưa chạy được kịch bản mới từ giao diện.',
    stageLabel: 'So sánh kịch bản',
  },
  {
    id: 'catalog',
    name: 'Danh mục',
    group: 'analytics',
    subtitle:
      'Quản lý KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng/Lạch Huyện, tuyến vận tải và biểu phí.',
    stageLabel: 'Dữ liệu vận tải',
  },
] as const

export const NAV_GROUPS: ReadonlyArray<{ id: NavGroup; label: string }> = [
  { id: 'operations', label: 'ĐIỀU PHỐI VẬN TẢI' },
  { id: 'analytics', label: 'PHÂN TÍCH & DANH MỤC' },
]

export function getPageById(id: PageId): NavPage {
  return NAV_PAGES.find((page) => page.id === id) ?? NAV_PAGES[0]
}

export function getPageFromHash(hash: string): PageId {
  const normalized = hash.replace(/^#\/?/, '').split('?')[0].trim()
  return NAV_PAGES.find((page) => page.id === normalized)?.id ?? 'overview'
}

export function getHashForPage(id: PageId): string {
  return `#/${id}`
}

export function getHashQueryParam(hash: string, key: string): string | null {
  const queryIndex = hash.indexOf('?')
  if (queryIndex < 0) return null
  const params = new URLSearchParams(hash.slice(queryIndex + 1))
  const value = params.get(key)?.trim() ?? ''
  return value || null
}

export type ResultsSourceQuery = 'mock' | 'research' | 'api'
export type ComparisonTab = 'comparison' | 'green'

export function getResultsHash(
  planId?: string | null,
  source?: ResultsSourceQuery,
): string {
  const trimmed = planId?.trim() ?? ''
  if (!trimmed && !source) return '#/results'
  const params = new URLSearchParams()
  if (source) params.set('source', source)
  if (trimmed) params.set('planId', trimmed)
  return `#/results?${params.toString()}`
}

export function getComparisonHash(
  planId?: string | null,
  source?: ResultsSourceQuery,
  tab: ComparisonTab = 'comparison',
): string {
  const trimmed = planId?.trim() ?? ''
  if (!trimmed && !source && tab === 'comparison') return '#/comparison'
  const params = new URLSearchParams()
  if (source) params.set('source', source)
  if (trimmed) params.set('planId', trimmed)
  if (tab === 'green') params.set('tab', tab)
  return `#/comparison?${params.toString()}`
}

export function navigateToHash(hash: string): void {
  window.location.hash = hash
}
