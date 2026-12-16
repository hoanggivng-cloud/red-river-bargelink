import provenance from '../data/research/base-control/PROVENANCE.md?raw'
import type { F7BaselineResponse } from '../types/comparison'
import { OBJECTIVE_MODE_META, PLAN_LIFECYCLE_META, type F6PlanResultBundle } from '../types/planning'
import { buildF7ComparisonBundle } from './comparisonHelpers'
import { formatDateTimeVn, isoToDatetimeLocalVn } from './formatters'
import { readGreenPlan } from './greenDashboard'
import { buildF6TripCapacitySummaries, computeF6PlanKpis } from './resultsViewHelpers'

export const REPORT_SECTIONS = {
  overview: 'Tổng quan',
  allocations: 'Phân bổ lô hàng',
  trips: 'Chuyến sà lan',
  comparison: 'So sánh phương án',
  green: 'Logistics xanh',
} as const

export type ReportSection = keyof typeof REPORT_SECTIONS
export type ReportCell = string | number | { decimal: string } | null
export type ReportTable = {
  id: ReportSection | 'sources' | `hybrid-${string}`
  name: string
  headings: string[]
  rows: ReportCell[][]
  filter?: boolean
}

export type PlanReport = {
  planId: string
  source: string
  exportedAt: string
  filename: string
  warning: string
  tables: ReportTable[]
}

const archivedHashes = new Map(
  [...provenance.matchAll(/^\| `([^`]+)` \| `[^`]+` \| [^|]+ \| `([0-9a-f]{64})` \|$/gm)]
    .map(([, name, hash]) => [name, hash]),
)

export function reportBlockReason(bundle: F6PlanResultBundle | null, allocationWarning: string | null = null) {
  if (!bundle) return 'Chọn một kế hoạch có kết quả để xuất báo cáo.'
  if (bundle.dataOrigin === 'real_read_api') return 'Chờ TV5 xác nhận quyền xuất dữ liệu và contract báo cáo của NestJS.'
  if (bundle.domainDataStatus !== 'synthetic') return 'Chưa xác nhận được nhãn synthetic của nguồn được phép xuất.'
  if ((bundle.planStatus !== 'succeeded' && bundle.planStatus !== 'feasible') ||
      bundle.solverStatus === 'INFEASIBLE' || bundle.solverStatus === 'TIMEOUT' || bundle.allocations.length === 0) {
    return 'Kế hoạch chưa có kết quả phân bổ khả thi để xuất.'
  }
  if (allocationWarning || bundle.allocations.some((row) => row.planId !== bundle.planId) ||
      new Set(bundle.allocations.map((row) => row.allocationId)).size !== bundle.allocations.length ||
      new Set(bundle.allocations.map((row) => row.shipmentId)).size !== bundle.allocations.length) {
    return 'Chưa đối chiếu đầy đủ các phân bổ của kế hoạch hiện tại.'
  }
  if (bundle.dataOrigin === 'research_base_control') {
    const research = bundle.researchSummary
    if (research?.httpPlanId !== bundle.planId || research.mismatches.length > 0 ||
        research.validatorViolationsCount !== 0 || research.shipmentCount !== bundle.allocations.length) {
      return 'Evidence nghiên cứu chưa khớp với phương án phân bổ.'
    }
  }
  return null
}

function metric(value: string | null): ReportCell {
  return value !== null && /^\d+(?:\.\d+)?$/.test(value) ? { decimal: value } : null
}

function timestamp(value: string | null): string | null {
  if (!value || !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) return null
  return formatDateTimeVn(value)
}

export function reportFileName(bundle: Pick<F6PlanResultBundle, 'planId' | 'dataOrigin'>, exportedAt: Date): string {
  const source = bundle.dataOrigin === 'research_base_control' ? 'RESEARCH_BASE_CONTROL'
    : bundle.dataOrigin === 'mock_ui_shape_only' ? 'MOCK' : 'API'
  // Only a UUID fragment may enter the filename. Shipment references and customer data stay out.
  const planCode = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(bundle.planId)
    ? `${bundle.planId.slice(0, 8)}-${bundle.planId.slice(-6)}` : 'PLAN'
  const date = isoToDatetimeLocalVn(exportedAt.toISOString()).slice(0, 10)
  return `RedRiverBargeLink_${source}_${planCode}_${date}`
}

export function createPlanReport(
  bundle: F6PlanResultBundle,
  sections: readonly ReportSection[],
  baselineResponse: F7BaselineResponse | null,
  exportedAt: Date,
  allocationWarning: string | null = null,
): PlanReport {
  const blocker = reportBlockReason(bundle, allocationWarning)
  if (blocker) throw new Error(blocker)
  if (!sections.length || sections.some((id) => !Object.hasOwn(REPORT_SECTIONS, id))) {
    throw new Error('Chọn ít nhất một nội dung báo cáo hợp lệ.')
  }

  const research = bundle.dataOrigin === 'research_base_control' ? bundle.researchSummary : null
  const source = research ? 'RESEARCH · TV1 BASE CONTROL · SYNTHETIC' : 'MOCK · SYNTHETIC'
  const warning = research ? 'Báo cáo nghiên cứu. logistics_ready=false. Không dùng để đặt chỗ vận tải thực tế.'
    : 'Báo cáo dữ liệu Mock dùng để kiểm thử. Chưa xác nhận đặt chỗ vận tải.'
  const kpis = computeF6PlanKpis(bundle)
  const comparison = buildF7ComparisonBundle({ f6Bundle: bundle, baselineResponse })
  const baselines = [comparison.allTruck, comparison.heuristic].filter((row) => row.availability === 'available')
  const green = readGreenPlan(bundle, comparison)
  const trips = buildF6TripCapacitySummaries(bundle).map((trip) => ({
    ...trip, etd: timestamp(trip.departureAt), eta: timestamp(trip.arrivalAt),
  }))
  const utcPlus7 = 'giờ Việt Nam'
  const tables: ReportTable[] = []
  const exported = formatDateTimeVn(exportedAt.toISOString()) + ' (Asia/Ho_Chi_Minh)'

  if (sections.includes('overview')) {
    tables.push({ id: 'overview', name: REPORT_SECTIONS.overview, headings: ['Chỉ tiêu', 'Giá trị'], rows: [
      ['Hệ thống', 'Điều phối Vận tải'], ['Mã kế hoạch', bundle.planId], ['Xuất lúc', exported],
      ['Nguồn', source], ['Từ ngày giờ', timestamp(bundle.windowStart)], ['Đến ngày giờ', timestamp(bundle.windowEnd)],
      ['Mục tiêu', OBJECTIVE_MODE_META[bundle.objectiveMode].shortLabel], ['Ngưỡng rủi ro β', metric(bundle.riskBeta)],
      ['Trạng thái kế hoạch', PLAN_LIFECYCLE_META[bundle.planStatus].label], ['Trạng thái solver', bundle.solverStatus],
      ['Phiên bản solver', bundle.solverVersion], ['Số vi phạm validator', research?.validatorViolationsCount ?? null],
      ['Số lô', kpis.shipmentCount], ['Tổng container', kpis.containerCount], ['Tổng TEU', kpis.teuTotal],
      ['Lô ROAD', kpis.roadCount], ['Lô MULTIMODAL', kpis.bargeCount], ['Tổng chi phí kế hoạch (VND)', metric(kpis.totalCostVnd)],
      ['Tổng phát thải (kgCO₂e)', metric(kpis.totalCo2eKg)],
    ] })
  }

  if (sections.includes('allocations')) {
    tables.push({ id: 'allocations', name: REPORT_SECTIONS.allocations, filter: true, headings: [
      'Mã lô', 'Shipment ID', 'Mã KCN', 'Điểm trung chuyển', 'Cảng đích', 'Phương thức',
      '20 ft', '40 ft', 'Container', 'TEU', 'Barge Trip ID', `Ready time (${utcPlus7})`, `Cut-off (${utcPlus7})`,
      'Chi phí (VND)', 'CO₂e (kgCO₂e)', 'Xác suất lỡ tàu (0–1)', 'Route ID',
    ], rows: bundle.allocations.map((row) => [
      row.shipmentReferenceCode, row.shipmentId, row.originNode?.code ?? null, row.intermediateNode?.code ?? null,
      row.destinationNode?.code ?? null, row.mode === 'truck' ? 'ROAD' : 'MULTIMODAL',
      row.containers20ft, row.containers40ft, row.containerCount, row.teuTotal, row.bargeTripId,
      timestamp(row.readyAt), timestamp(row.cutoffAt), metric(row.costVnd), metric(row.co2eKg), metric(row.missProbability), row.routeId,
    ]) })
  }

  if (sections.includes('trips') && trips.length) {
    const labels = new Map(bundle.allocations.map((row) => [row.shipmentId, row.shipmentReferenceCode ?? row.shipmentId]))
    tables.push({ id: 'trips', name: REPORT_SECTIONS.trips, filter: true, headings: [
      'Barge Trip ID', 'Mã chuyến', 'Điểm đi từ nguồn', 'Điểm đến từ nguồn', `ETD (${utcPlus7})`, `ETA (${utcPlus7})`,
      'Sức chứa (TEU)', 'TEU phân bổ', 'Lấp đầy (%)', 'Số lô', 'Danh sách lô', 'Ghi chú lịch',
    ], rows: trips.map((trip) => [
      trip.tripId, trip.code, trip.icdName, trip.terminalName, trip.etd, trip.eta,
      trip.capacityTeu, trip.usedTeu, trip.utilizationPercent, trip.shipmentCount,
      trip.shipmentIds.map((id) => labels.get(id) ?? id).join(', ') || null,
      !trip.etd && !trip.eta ? 'Chưa có ETD và ETA' : !trip.etd ? 'Chưa có ETD' : !trip.eta ? 'Chưa có ETA' : null,
    ]) })
  }

  if (sections.includes('comparison') && baselines.length) {
    tables.push({ id: 'comparison', name: REPORT_SECTIONS.comparison, headings: ['Phương án', 'Chi phí (VND)', 'CO₂e (kgCO₂e)', 'Tổng TEU', 'Nguồn'],
      rows: [comparison.optimal, ...baselines].map((row) => [row.label, metric(row.totalCostVnd), metric(row.totalCo2eKg), row.teuTotal, row.sourceLabel]) })
  }
  if (sections.includes('green') && green && (green.co2eKg !== null || green.split)) {
    tables.push({ id: 'green', name: REPORT_SECTIONS.green, headings: ['Chỉ tiêu', 'Giá trị'], rows: [
      ['CO₂e (kgCO₂e)', metric(green.co2eKg)], ['Cường độ (kgCO₂e/TEU)', green.intensity === null ? null : Number(green.intensity.toFixed(2))],
      ['TEU ROAD', green.split?.roadTeu ?? null], ['TEU MULTIMODAL', green.split?.multimodalTeu ?? null],
      ['Tỷ lệ TEU đa phương thức (%)', green.split ? Number(green.split.sharePercent.toFixed(2)) : null],
    ] })
  }
  if (!tables.length) throw new Error('Các nội dung đã chọn chưa có dữ liệu để xuất.')

  const provenanceRows: ReportCell[][] = [
    ['Hệ thống', 'Điều phối Vận tải'], ['Mã kế hoạch', bundle.planId], ['Nguồn', source],
    ['Xuất lúc', exported], ['Cảnh báo', warning], ['Phạm vi', `Toàn bộ kế hoạch đang chọn, ${bundle.allocations.length} phân bổ; bộ lọc F6 không áp dụng.`],
    ['Khoảng giờ', 'Asia/Ho_Chi_Minh. Ô trống biểu thị dữ liệu thiếu hoặc không áp dụng.'],
    ['Lịch sà lan', trips.length ? `ETD và ETA lấy từ snapshot nguồn. Số chuyến thiếu ETD hoặc ETA: ${trips.filter((trip) => !trip.etd || !trip.eta).length}/${trips.length}.` : 'Chưa có chuyến sà lan trong kế hoạch.'],
    ['All-Truck', comparison.allTruck.availability === 'available' ? 'Có đối chứng đã xác minh phạm vi' : 'Chưa có đối chứng tương thích'],
    ['Heuristic', comparison.heuristic.availability === 'available' ? 'Có đối chứng đã xác minh phạm vi' : 'Chưa có đối chứng tương thích'],
    ['Chi phí doanh nghiệp F9', 'Chưa có kết quả phân bổ theo doanh nghiệp trong nguồn đã chọn.'],
  ]
  if (research) {
    provenanceRows.push(['Kịch bản', research.scenarioId], ['Quyết định', research.decisionId], ['Phạm vi phê duyệt', research.approvalScope],
      ['Schema snapshot', research.inputSchemaVersion], ['Phiên bản HTTP', research.httpContractVersion], ['Phiên bản MILP', research.milpContractVersion])
    for (const artifact of research.artifacts) {
      provenanceRows.push([artifact.fileName, artifact.sourcePath, archivedHashes.get(artifact.fileName) ?? artifact.expectedSha256])
    }
  } else if (bundle.comparisonScope && typeof bundle.comparisonScope === 'object') {
    const scope = bundle.comparisonScope as { inputSnapshotId?: unknown; dataVersion?: unknown }
    if (typeof scope.inputSnapshotId === 'string') provenanceRows.push(['Snapshot Mock', scope.inputSnapshotId])
    if (typeof scope.dataVersion === 'string') provenanceRows.push(['Phiên bản fixture', scope.dataVersion])
  }
  tables.push({ id: 'sources', name: 'Nguồn và giả định', headings: ['Mục', 'Thông tin / đường dẫn nguồn', 'SHA-256'], rows: provenanceRows })
  return { planId: bundle.planId, filename: reportFileName(bundle, exportedAt), source, exportedAt: exported, warning, tables }
}
