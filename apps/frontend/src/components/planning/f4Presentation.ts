import type { ImportedScenario } from '../../api/researchPlanning'
import { TV2_RESEARCH_NODES } from '../../data/researchNodes'
import { formatDateTimeVn } from '../../utils/formatters'

const KCN_NAME_BY_CODE = new Map(
  TV2_RESEARCH_NODES.filter((n) => n.role === 'kcn').map((n) => [n.code, n.name]),
)

export function kcnDisplayName(code: string): string | null {
  return KCN_NAME_BY_CODE.get(code) ?? null
}

export function formatContainerComposition(c20: number, c40: number): string {
  const parts: string[] = []
  if (c20 > 0) parts.push(`${c20} × 20ft`)
  if (c40 > 0) parts.push(`${c40} × 40ft`)
  return parts.length > 0 ? parts.join(' + ') : '0 container'
}

export function filterScenarioShipments(
  shipments: ImportedScenario['shipments'],
  originFilter: string,
  searchQuery: string,
): ImportedScenario['shipments'] {
  const q = searchQuery.trim().toLowerCase()
  return shipments.filter((s) => {
    if (originFilter !== 'ALL' && s.origin !== originFilter) return false
    if (!q) return true
    const shortCode = lotLabel(s.referenceCode).toLowerCase()
    const fullCode = s.referenceCode.toLowerCase()
    const origin = s.origin.toLowerCase()
    return shortCode.includes(q) || fullCode.includes(q) || origin.includes(q)
  })
}

export function percentToBps(value: string): number | null {
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(value.trim())) return null
  const [whole, fraction = ''] = value.trim().replace(',', '.').split('.')
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return bps >= 0 && bps <= 10000 ? bps : null
}
export const lotLabel = (code: string) => /_(L\d+)$/.exec(code)?.[1] ?? code
export const tripLabel = (code: string) => /_(J\d+|C\d+)$/.exec(code)?.[1] ?? code
export function scenarioLabel(s: ImportedScenario, index: number) {
  const season = s.season === 'wet' ? 'Mùa lũ' : s.season === 'dry' ? 'Mùa khô' : s.season
  return `Kịch bản ${index + 1} · ${season} · ${s.shipments.length} lô`
}
export function scenarioDescription(s: ImportedScenario) {
  return `Tuần bắt đầu ${formatDateTimeVn(s.weekStart)} · Dữ liệu giả lập phục vụ nghiên cứu.`
}
export function selectedLots(scenario: ImportedScenario | undefined, ids: readonly string[]) {
  return scenario?.shipments.filter(s => ids.includes(s.id)) ?? []
}
export function selectionTotals(lots: ImportedScenario['shipments']) {
  return lots.reduce((a, s) => ({ lots: a.lots + 1, containers: a.containers + s.containers20ft + s.containers40ft, teu: a.teu + s.containers20ft + 2 * s.containers40ft }), { lots: 0, containers: 0, teu: 0 })
}
export function reasonLabel(reason: string): string {
  const lot = /_(L\d+):\s*/.exec(reason)?.[1]
  const prefix = lot ? `Lô ${lot}: ` : ''
  if (reason.includes('cut-off')) return prefix + 'Không kịp thời hạn giao cảng.'
  if (reason.includes('vượt β')) return prefix + 'Rủi ro lỡ tàu vượt mức cho phép.'
  if (reason.includes('vượt sức chở') || reason.includes('Tổng TEU')) return prefix + 'Không đủ sức chứa trên chuyến đã chọn.'
  if (reason.includes('gross') || reason.includes('trọng lượng')) return prefix + 'Thiếu thông tin tải trọng hoặc vượt giới hạn tải trọng nghiên cứu.'
  if (reason.includes('cặp tuyến')) return prefix + 'Tuyến hoặc lịch trình không phù hợp.'
  if (reason.includes('cùng KCN/tuyến giá')) return 'Tập lô khác KCN hoặc tuyến giá; mô hình hiện tại chưa hỗ trợ ghép tập này.'
  if (reason.includes('đến chuyến')) return prefix + 'Không kịp đưa hàng đến chuyến sà lan.'
  if (reason.includes('cửa sổ')) return prefix + 'Thiếu thông tin hoặc không đáp ứng thời gian nhận, xếp hàng tại ICD.'
  if (reason.includes('thời hạn đường bộ')) return prefix + 'Thiếu thông tin hoặc không đáp ứng thời hạn vận chuyển đường bộ.'
  return reason
}

export type DisplayTrip = {
  id: string; code: string; departureAt: string; fullCharter: boolean; capacityTeu: number
  selectable: boolean; reasons: string[]
  checks?: Record<string, boolean>
  perLot?: { checks: Record<string, boolean> }[]
}
/** Summarize supplied Backend flags only; no browser routing, risk or payload calculation. */
export function backendCheckLabel(trip: DisplayTrip, keys: string[]) {
  const checks = trip.perLot?.map(l => l.checks) ?? (trip.checks ? [trip.checks] : [])
  if (!checks.length || checks.some(c => keys.some(k => typeof c[k] !== 'boolean'))) return 'Backend chưa cung cấp kết quả riêng'
  return checks.every(c => keys.every(k => c[k])) ? 'Đạt kiểm tra từng lô' : 'Có lô không đáp ứng hoặc thiếu dữ liệu'
}
