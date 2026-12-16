import type { PlanDetailRecord } from '../../types/planning'

type Lot = { id: string; park: string; terminal: string; n20: number; n40: number }
type Trip = { id: string; icd: string; terminal: string; departure_at: string; arrival_at: string; capacity_teu: number; chartered: boolean }
type Choice = { shipment_id: string; option: 'ROAD' | 'MULTIMODAL'; trip_id: string | null }
type SolverPlan = { assignments: Choice[]; metrics: { total_cost_vnd: string; total_co2e_kg: string }; verification?: { violations?: string[]; trip_loads?: Record<string, { teu: number }> } }
export type PlanningRow = Lot & { uuid: string; method: 'ROAD' | 'MULTIMODAL'; trip: Trip | null; probability: string | null }
export const allocationTotals = (rows: PlanningRow[]) => rows.reduce((a, r) => ({ lots: a.lots + 1, containers: a.containers + r.n20 + r.n40, teu: a.teu + r.n20 + 2 * r.n40 }), { lots: 0, containers: 0, teu: 0 })

/** Presentation joins only. Never selects an option, reroutes a lot or recalculates costs. */
export function transportPlanView(detail: PlanDetailRecord) {
  const snap = detail.inputSnapshot
  const input = snap.f5Input as { scenario_id: string; model: { shipments: Lot[]; trips: Trip[] } } | undefined
  const bindings = snap.uuidBindings as { shipments: Record<string, string>; trips: Record<string, string> } | undefined
  const result = detail.outputSnapshot?.result as { status?: string; plan?: SolverPlan | null } | undefined
  if (!input?.model || !bindings || snap.scenarioId !== input.scenario_id) throw Error('Kế hoạch thiếu đầu vào nghiên cứu hoặc không khớp kịch bản. Không hiển thị dữ liệu thay thế.')
  const plan = result?.plan
  if (!plan) return { scenarioId: input.scenario_id, rows: [] as PlanningRow[], trips: [] as Trip[], totals: null, road: null, multimodal: null, validation: null, violations: [] as string[], cost: null, co2: null, baseline: null, delta: null }
  if (!Array.isArray(input.model.shipments) || !Array.isArray(input.model.trips) || !Array.isArray(plan.assignments) || !plan.metrics) throw Error('Máy chủ chưa cung cấp đầy đủ cấu trúc kế hoạch.')
  if (!['succeeded', 'feasible'].includes(detail.status) || !['OPTIMAL', 'FEASIBLE'].includes(result?.status ?? '')) throw Error('Trạng thái kế hoạch và kết quả phân bổ không khớp.')
  const model = input.model
  if (new Set(model.shipments.map(s => s.id)).size !== model.shipments.length || new Set(Object.values(bindings.shipments)).size !== model.shipments.length || detail.assignments.length !== model.shipments.length || plan.assignments.length !== model.shipments.length) throw Error('Danh sách phân bổ không khớp số lô trong đầu vào đã lưu.')
  const seen = new Set<string>()
  const solverSeen = new Set(plan.assignments.map(a => a.shipment_id))
  if (solverSeen.size !== model.shipments.length) throw Error('Kết quả có lô trùng hoặc thiếu phân bổ.')
  const rows: PlanningRow[] = detail.assignments.map(a => {
    const s = model.shipments.find(s => bindings.shipments[s.id] === a.shipmentId)
    const choice = s && plan.assignments.find(c => c.shipment_id === s.id)
    if (!s || !choice || seen.has(s.id) || ![s.n20, s.n40].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('Phân bổ có lô lạ, trùng hoặc sai số container.')
    seen.add(s.id)
    const method = a.mode === 'truck' ? 'ROAD' : a.mode === 'barge' ? 'MULTIMODAL' : null
    const trip = method === 'MULTIMODAL' ? model.trips.find(t => bindings.trips[t.id] === a.bargeTripId) : null
    if (!method || choice.option !== method || (method === 'ROAD' ? a.bargeTripId !== null || choice.trip_id !== null : !trip || choice.trip_id !== trip.id)) throw Error('Phương thức hoặc chuyến trong PostgreSQL không khớp kết quả bộ giải.')
    return { ...s, uuid: a.shipmentId, method, trip: trip ?? null, probability: a.missProbability }
  })
  const trips = model.trips.filter(t => rows.some(r => r.trip?.id === t.id))
  for (const t of trips) {
    const supplied = plan.verification?.trip_loads?.[t.id]?.teu
    if (supplied !== undefined && supplied !== allocationTotals(rows.filter(r => r.trip?.id === t.id)).teu) throw Error('Tổng TEU phân bổ không khớp tải chuyến đã kiểm tra.')
  }
  const violations = plan.verification?.violations
  const comparison = detail.outputSnapshot?.cost_comparison as { all_road?: SolverPlan; delta?: { vnd: string; percent: string } | null } | undefined
  return {
    scenarioId: input.scenario_id, rows, trips, totals: allocationTotals(rows),
    road: allocationTotals(rows.filter(r => r.method === 'ROAD')), multimodal: allocationTotals(rows.filter(r => r.method === 'MULTIMODAL')),
    validation: Array.isArray(violations) ? violations.length === 0 : null, violations: violations ?? [],
    cost: plan.metrics.total_cost_vnd, co2: plan.metrics.total_co2e_kg,
    baseline: comparison?.all_road ?? null, delta: comparison?.delta ?? null,
  }
}

export function assertRequestedSelection(detail: PlanDetailRecord, scenarioId: string, shipmentIds: string[]) {
  const view = transportPlanView(detail)
  const input = detail.inputSnapshot.f5Input as { model: { shipments: Lot[] } }
  const bindings = detail.inputSnapshot.uuidBindings as { shipments: Record<string, string> }
  const ids = input.model.shipments.map(s => bindings.shipments[s.id])
  if (view.scenarioId !== scenarioId || ids.length !== shipmentIds.length || new Set(ids).size !== ids.length || ids.some(id => !shipmentIds.includes(id))) throw Error('Kế hoạch trả về không khớp kịch bản hoặc tập lô đã yêu cầu.')
}

export function displayNumber(value: string | null | undefined, digits = 0) {
  if (value === null || value === undefined || value.trim() === '') return 'Chưa có từ máy chủ'
  const parts = value.split('/').map(Number)
  const n = parts.length === 2 ? parts[0] / parts[1] : parts[0]
  return Number.isFinite(n) ? new Intl.NumberFormat('vi-VN', { maximumFractionDigits: digits }).format(n) : 'Chưa có từ máy chủ'
}
export function riskPercentToBps(text: string): number | null {
  if (!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(text)) return null
  const [whole, fraction = ''] = text.replace(',', '.').split('.')
  const bps = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return bps <= 10000 ? bps : null
}

export function probabilityLabel(value: string | null) {
  if (value === null || value.trim() === '') return 'Máy chủ chưa cung cấp'
  const probability = Number(value)
  return Number.isFinite(probability) && probability >= 0 && probability <= 1 ? `${displayNumber(String(probability * 100), 2)}%` : 'Máy chủ chưa cung cấp'
}
