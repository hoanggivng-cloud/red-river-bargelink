import type { PlanDetailRecord } from '../../types/planning'
import { OBJECTIVE_MODE_META } from '../../types/planning'
import type { TlcComparisonResponse } from './ExperimentalCostComparison'
import type { ComparisonRow, ComparisonView } from './comparisonPresentation'

type Model = {
  shipments: { id: string; n20: number; n40: number }[]
  trips: { id: string; chartered: boolean }[]
  locks?: unknown
}
export function tlcComparisonView(data: Pick<TlcComparisonResponse, 'planId' | 'scenarioId' | 'inputHash' | 'counts' | 'comparison' | 'milp'>, detail: PlanDetailRecord | null): ComparisonView {
  const f5Input = detail?.inputSnapshot.f5Input as { model?: Model } | undefined
  const model = f5Input?.model
  const sameScope = detail?.id === data.planId && detail.inputSnapshot.scenarioId === data.scenarioId && detail.inputSnapshot.inputHash === data.inputHash
  const hasSavedContext = sameScope && detail?.inputSnapshot.snapshotVersion === 'research-planning.v1'
  const request = detail?.inputSnapshot.request as { mode?: unknown; epsilonKgco2e?: unknown } | undefined
  const result = detail?.outputSnapshot?.result as { mode?: unknown; parameters?: { epsilon_kgco2e?: unknown } } | undefined
  const row = (key: 'all_road' | 'milp', plan: TlcComparisonResponse['milp']['plan']): ComparisonRow => {
    const assignments = plan?.assignments
    const rawViolations: unknown = plan?.verification?.violations
    const hasValidationEvidence = Array.isArray(rawViolations) && rawViolations.every(v => typeof v === 'string' && v.trim().length > 0)
    const violations: string[] = Array.isArray(rawViolations) ? rawViolations.filter((v): v is string => typeof v === 'string' && v.trim().length > 0) : []
    const validation = !plan ? 'Chưa có nghiệm' : violations.length ? `${violations.length} vi phạm` : !hasValidationEvidence ? 'Chưa đủ dữ liệu xác nhận kiểm định.' : 'Validator không ghi nhận vi phạm trong phạm vi đang áp dụng.'
    const validationNotes: string[] = []
    if (plan && hasSavedContext) {
      if (Array.isArray(model?.locks) && model.locks.length === 0 && !violations.some(v => /^R6\b/.test(v))) {
        validationNotes.push('R6: Không áp dụng (không có lô khóa).')
      }
      // Effective parameters, not the legacy model cap or measured emissions,
      // define R7 for the saved research mode. Missing/conflicting context stays unknown.
      if (request?.mode === detail?.objectiveMode && result?.mode === detail?.objectiveMode) {
        const epsilon = result?.parameters?.epsilon_kgco2e
        if (['cheapest', 'green'].includes(detail.objectiveMode) && epsilon === null && request.epsilonKgco2e == null && detail.emissionLimitKg === null && !violations.some(v => /^R7\b/.test(v))) {
          validationNotes.push('R7: Chưa đánh giá (giới hạn CO2e không được bật).')
        } else if (detail.objectiveMode === 'balanced' && typeof epsilon === 'number' && Number.isSafeInteger(epsilon) && epsilon >= 0 && request.epsilonKgco2e === epsilon && typeof detail.emissionLimitKg === 'string' && detail.emissionLimitKg.trim() !== '' && Number(detail.emissionLimitKg) === epsilon) {
          validationNotes.push('R7: Giới hạn CO2e đang được bật trong kết quả đã lưu.')
        }
      }
    }
    const split = (unit: 'shipments' | 'containers' | 'teu') => {
      if (!assignments || !sameScope || !model || assignments.length !== model.shipments.length || new Set(assignments.map(a => a.shipment_id)).size !== assignments.length) return { road: null, multimodal: null }
      let road = 0, multimodal = 0
      for (const a of assignments) {
        const s = model.shipments.find(s => s.id === a.shipment_id)
        if (!s || !Number.isInteger(s.n20) || !Number.isInteger(s.n40) || s.n20 < 0 || s.n40 < 0) return { road: null, multimodal: null }
        const count = unit === 'shipments' ? 1 : unit === 'containers' ? s.n20 + s.n40 : s.n20 + 2 * s.n40
        if (a.option === 'ROAD') road += count
        else if (a.option === 'MULTIMODAL') multimodal += count
        else return { road: null, multimodal: null }
      }
      return { road, multimodal }
    }
    let scheduled: number | null = null, charter: number | null = null
    if (assignments && sameScope && model) {
      const trips = [...new Set(assignments.filter(a => a.option === 'MULTIMODAL').map(a => a.trip_id))].map(id => model.trips.find(t => t.id === id))
      if (trips.every(t => typeof t?.chartered === 'boolean')) {
        charter = trips.filter(t => t!.chartered).length
        scheduled = trips.length - charter
      }
    }
    return {
      key, label: key === 'milp' ? 'Tối ưu (MILP)' : 'Toàn bộ xe tải (ALL_ROAD)',
      cost: plan?.metrics.total_cost_vnd ?? null, co2: plan?.metrics.total_co2e_kg ?? null,
      validation, violations, hasValidationEvidence, validationNotes,
      referenceInvalid: key === 'all_road' && violations.length > 0,
      constraints: violations.some(v => /^R7\b/.test(v)) ? 'Không đáp ứng giới hạn phát thải (R7)' : violations.length ? 'Có vi phạm ràng buộc' : validation,
      splits: { shipments: split('shipments'), containers: split('containers'), teu: split('teu') }, scheduled, charter,
    }
  }
  return {
    scenario: data.scenarioId, planId: data.planId,
    mode: detail ? OBJECTIVE_MODE_META[detail.objectiveMode].label : 'Chưa có thông tin chế độ',
    source: 'Backend – Nghiên cứu Hybrid', verification: 'synthetic · PENDING · logistics_ready=false · Giả định nghiên cứu, chưa phê duyệt nghiệp vụ hoặc xác minh vận hành.',
    counts: data.counts, rows: [row('all_road', data.comparison.all_road), row('milp', data.milp.plan)],
    delta: { vnd: data.comparison.delta?.vnd ?? null, percent: data.comparison.delta?.percent ?? null },
    costLabel: 'Tổng chi phí TLC', costNote: 'TLC theo phạm vi và giả định đã lưu; CO₂e chỉ gồm vận chuyển. Kết quả nghiên cứu chưa được xác minh vận hành.',
    heuristicNote: 'Chưa có kết quả từ Backend; không vẽ cột thay thế.',
  }
}
