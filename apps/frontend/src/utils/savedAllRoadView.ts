import type { SavedAllRoadResponse } from '../api/savedAllRoad'
import type { PlanDetailRecord } from '../types/planning'
import type { TlcComparisonResponse } from '../components/comparison/ExperimentalCostComparison'
import { tlcComparisonView } from '../components/comparison/tlcComparisonView'

export function savedAllRoadView(response: SavedAllRoadResponse, detail: PlanDetailRecord) {
  const result = response.result
  const expectedModel = (detail.inputSnapshot.costAlignment as { modelId?: string } | null)?.modelId ?? 'LEGACY'
  if (response.status !== 'AVAILABLE' || !result || response.planId !== detail.id || result.plan_id !== detail.id ||
    result.input_sha256 !== detail.inputSnapshot.inputHash || result.snapshot_sha256 !== response.snapshotSha256 ||
    result.calculator_version !== response.calculatorVersion || response.calculatorVersion !== 'saved-all-road.v1' ||
    result.comparison.cost_model_id !== expectedModel)
    throw Error('Đối chứng không khớp kế hoạch, snapshot hoặc phiên bản bộ tính.')
  const model = (detail.inputSnapshot.f5Input as { model: { shipments: { n20: number; n40: number }[] } }).model
  const counts = model.shipments.reduce((a, s) => ({ lots: a.lots + 1, containers: a.containers + s.n20 + s.n40, teu: a.teu + s.n20 + 2 * s.n40 }), { lots: 0, containers: 0, teu: 0 })
  const milp = detail.outputSnapshot?.result as TlcComparisonResponse['milp']
  if (!milp || (milp.plan && (milp.plan.metrics.total_cost_vnd !== detail.totalCostVnd || milp.plan.metrics.total_co2e_kg !== detail.totalCo2eKg)))
    throw Error('Tổng MILP không khớp kế hoạch đã lưu.')
  const view = tlcComparisonView({ planId: detail.id, scenarioId: String(detail.inputSnapshot.scenarioId), inputHash: result.input_sha256, counts,
    comparison: result.comparison, milp }, detail)
  const legacy = result.comparison.cost_model_id === 'LEGACY'
  return { ...view, costLabel: legacy ? 'Tổng chi phí Hybrid gốc' : 'Tổng chi phí TLC',
    costNote: 'ALL_ROAD và MILP dùng cùng tập lô, đơn giá, thời gian và ràng buộc từ snapshot đã lưu. CO₂e theo phạm vi vận chuyển của nguồn; kết quả nghiên cứu chưa được xác minh vận hành.' }
}
