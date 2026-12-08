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
  featureCode: string
  group: NavGroup
  subtitle: string
  stageLabel: string
}

export const NAV_PAGES: readonly NavPage[] = [
  {
    id: 'overview',
    name: 'Tổng quan',
    featureCode: 'FOUNDATION',
    group: 'operations',
    subtitle:
      'Theo dõi sức khỏe hệ thống, mức sẵn sàng API và điều phối hành lang Bắc Ninh – Hải Phòng.',
    stageLabel: 'Hoạt động',
  },
  {
    id: 'shipments',
    name: 'Lô hàng',
    featureCode: 'F2',
    group: 'operations',
    subtitle:
      'Quản lý danh sách lô hàng xuất khẩu theo tuần, nhập form hoặc tải workbook Excel (.xlsx).',
    stageLabel: 'Đã tích hợp F2',
  },
  {
    id: 'eir',
    name: 'EIR',
    featureCode: 'F3 · F10',
    group: 'operations',
    subtitle:
      'Số hóa phiếu giao nhận container, đối soát check digit ISO 6346 và xác nhận thủ công.',
    stageLabel: 'F3 UI · Chờ API',
  },
  {
    id: 'planning',
    name: 'Lập kế hoạch',
    featureCode: 'F4 · F5 · F8',
    group: 'operations',
    subtitle:
      'Tính hòa vốn nhanh một lô và cấu hình bài toán tối ưu tuần theo chi phí, rủi ro β và phát thải.',
    stageLabel: 'F4 · F5 UI',
  },
  {
    id: 'results',
    name: 'Kết quả',
    featureCode: 'F6 · F9',
    group: 'operations',
    subtitle:
      'Hiển thị bản đồ tuyến, bảng phân bổ lô hàng, lịch trình Gantt sà lan và xác suất lỡ tàu.',
    stageLabel: 'F6 · Bản đồ & Gantt',
  },
  {
    id: 'comparison',
    name: 'So sánh & xanh',
    featureCode: 'F7 · F11',
    group: 'analytics',
    subtitle:
      'Đối chiếu phương án tối ưu với toàn bộ xe tải, luật kinh nghiệm và đường cong chi phí – CO₂e.',
    stageLabel: 'F7 · F11',
  },
  {
    id: 'what-if',
    name: 'What-if',
    featureCode: 'F12',
    group: 'analytics',
    subtitle:
      'Phân tích độ nhạy theo biến động giá dầu, cước vận tải, phụ phí và tần suất chuyến sà lan.',
    stageLabel: 'F12 · What-if',
  },
  {
    id: 'catalog',
    name: 'Danh mục',
    featureCode: 'F1',
    group: 'analytics',
    subtitle:
      'Quản lý KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng/Lạch Huyện, tuyến vận tải và biểu phí.',
    stageLabel: 'Đã tích hợp F1',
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
