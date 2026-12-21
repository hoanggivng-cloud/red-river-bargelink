import type { F7ComparisonBundle } from '../../types/comparison'
import { OBJECTIVE_MODE_META } from '../../types/planning'
import { getModalSplitSlice } from '../../utils/comparisonHelpers'

export type SplitUnit = 'shipments' | 'containers' | 'teu'
export type ComparisonRow = {
  key: string; label: string; cost: string | null; co2: string | null
  validation: string; violations: string[]; referenceInvalid: boolean
  hasValidationEvidence?: boolean; validationNotes?: string[]
  splits: Record<SplitUnit, { road: number | null; multimodal: number | null }>
  scheduled: number | null; charter: number | null; constraints: string
}
export type ComparisonView = {
  scenario: string; planId: string; mode: string; source: string; verification: string
  counts: { lots: number | null; containers: number | null; teu: number | null }
  rows: ComparisonRow[]; delta: { vnd: string | null; percent: number | string | null }
  costLabel: string; costNote: string; heuristicNote: string | null
}
export const displayMetric = (value: string | number | null | undefined) =>
  value == null || value === '' || !Number.isFinite(Number(value)) ? 'Chưa có dữ liệu'
    : /^-?\d+$/.test(String(value)) ? BigInt(value).toLocaleString('vi-VN')
      : Number(value).toLocaleString('vi-VN', { maximumFractionDigits: 4 })

export function comparisonBundleView(bundle: F7ComparisonBundle): ComparisonView {
  const rows = [bundle.allTruck, bundle.optimal, bundle.heuristic]
    .filter(a => a.key !== 'heuristic' || a.availability === 'available')
    .map((a): ComparisonRow => {
      const supplied = a.availability === 'available' || a.availability === 'infeasible'
      const splits = Object.fromEntries((['shipments', 'containers', 'teu'] as const).map(unit => {
        const slice = getModalSplitSlice(a, unit)
        return [unit, { road: slice.roadValue, multimodal: slice.multimodalValue }]
      })) as ComparisonRow['splits']
      return {
        key: a.key === 'optimal' ? 'milp' : a.key === 'all_truck' ? 'all_road' : a.key,
        label: a.key === 'optimal' ? 'Tối ưu (MILP)' : a.key === 'all_truck' ? 'Toàn bộ xe tải (ALL_ROAD)' : 'Luật kinh nghiệm',
        cost: supplied ? a.totalCostVnd : null, co2: supplied ? a.totalCo2eKg : null,
        validation: a.validatorViolationsCount === null ? 'Chưa đủ dữ liệu xác nhận kiểm định.' : a.validatorViolationsCount === 0 ? 'Validator không ghi nhận vi phạm trong phạm vi đang áp dụng.' : `${a.validatorViolationsCount} vi phạm`,
        violations: [], referenceInvalid: a.key === 'all_truck' && a.isFeasible === false,
        splits, scheduled: null, charter: null,
        constraints: a.availabilityReason ?? (a.isFeasible === true ? 'Đáp ứng theo dữ liệu nguồn' : 'Chưa có xác nhận'),
      }
    })
  return {
    scenario: bundle.scenarioId ?? 'Chưa có mã kịch bản', planId: bundle.planId,
    mode: OBJECTIVE_MODE_META[bundle.objectiveMode].label,
    source: bundle.dataOrigin === 'mock_ui_shape_only' ? 'DEMO / MÔ PHỎNG' : bundle.dataOrigin === 'real_read_api' ? 'Backend · kế hoạch đã lưu' : 'Nghiên cứu BASE CONTROL · chỉ đọc',
    verification: bundle.dataOrigin === 'mock_ui_shape_only' ? 'Dữ liệu giả lập giao diện; không phải kết quả tính toán thực.' : `Trạng thái dữ liệu: ${bundle.domainDataStatus} · chưa xác minh vận hành`,
    counts: { lots: bundle.shipmentCount, containers: bundle.containerCount, teu: bundle.teuTotal }, rows,
    delta: { vnd: bundle.costVsAllTruck.comparable ? bundle.costVsAllTruck.deltaVnd : null, percent: bundle.costVsAllTruck.comparable ? bundle.costVsAllTruck.percent : null },
    costLabel: 'Tổng chi phí theo nguồn', costNote: 'Nguồn hiện tại chưa xác nhận đủ phạm vi TLC; giữ nguyên định nghĩa chi phí và kết quả được cung cấp.',
    heuristicNote: bundle.heuristic.availability === 'available' ? null : bundle.heuristic.availabilityReason ?? 'Chưa có dữ liệu luật kinh nghiệm.',
  }
}
