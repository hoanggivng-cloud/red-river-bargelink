import {
  HYBRID_MODES,
  type HybridDemandTier,
  type HybridEvidenceCounts,
  type HybridMode,
  type HybridResearchPreview,
  type HybridScenarioPreview,
  type HybridSeason,
} from '../data/hybridResearchPreview'
import type { ReportCell, ReportTable } from './planReport'
import { formatVndString } from './formatters'
import { formatKgCo2eValue } from './numberFormat'

/**
 * Pure helpers for the Hybrid research views (F5 explorer, F7 mode
 * comparison, research report, F6 availability). Every value comes from the
 * verified offline preview; nothing here calls an API or builds a plan.
 */

export const HYBRID_RESEARCH_LABEL = 'OFFLINE VERIFIED RESEARCH'
export const HYBRID_RESEARCH_LABEL_VI = 'Nghiên cứu offline đã kiểm chứng'

export const HYBRID_TIER_LABELS: Record<HybridDemandTier, string> = {
  LOW: 'Thấp (LOW)',
  MEDIUM: 'Trung bình (MEDIUM)',
  HIGH: 'Cao (HIGH)',
}

export const HYBRID_SEASON_LABELS: Record<HybridSeason, string> = {
  dry: 'Mùa khô (dry)',
  wet: 'Mùa lũ (wet)',
}

export const HYBRID_MODE_META: Record<HybridMode, { label: string; definition: string }> = {
  cheapest: {
    label: 'Chi phí thấp nhất',
    definition: 'min C (không giới hạn phát thải); hòa thì chọn E nhỏ nhất.',
  },
  balanced: {
    label: 'Cân bằng',
    definition: 'min C với E ≤ ε; hòa thì chọn E nhỏ nhất.',
  },
  green: {
    label: 'Xanh nhất',
    definition: 'min E với C ≤ C_min + Δ; hòa thì chọn C nhỏ nhất.',
  },
}

export type HybridFilters = {
  tier: 'ALL' | HybridDemandTier
  season: 'ALL' | HybridSeason
  admission: 'ALL' | 'ADMITTED' | 'REJECTED'
}

export const DEFAULT_HYBRID_FILTERS: HybridFilters = { tier: 'ALL', season: 'ALL', admission: 'ALL' }

export function filterHybridScenarios(
  scenarios: readonly HybridScenarioPreview[],
  filters: HybridFilters,
): HybridScenarioPreview[] {
  return scenarios.filter(
    (row) =>
      (filters.tier === 'ALL' || row.demandTier === filters.tier) &&
      (filters.season === 'ALL' || row.season === filters.season) &&
      (filters.admission === 'ALL' || row.admission.status === filters.admission),
  )
}

/** Only an identifier present in the verified preview can be selected. */
export function resolveHybridScenario(
  preview: HybridResearchPreview,
  requested: string | null | undefined,
): HybridScenarioPreview | null {
  if (!requested) return null
  return preview.scenarios.find((row) => row.scenarioId === requested) ?? null
}

export function getHybridPlanningHash(scenarioId?: string | null): string {
  return scenarioId
    ? `#/planning?tab=hybrid&scenario=${encodeURIComponent(scenarioId)}`
    : '#/planning?tab=hybrid'
}

export function getHybridComparisonHash(scenarioId?: string | null): string {
  return scenarioId
    ? `#/comparison?view=hybrid&scenario=${encodeURIComponent(scenarioId)}`
    : '#/comparison?view=hybrid'
}

/** F6 Hybrid allocation view inside Kết quả vận chuyển. */
export function getHybridResultsHash(scenarioId?: string | null, mode?: HybridMode | null): string {
  const params = new URLSearchParams({ view: 'hybrid' })
  if (scenarioId) params.set('scenario', scenarioId)
  if (scenarioId && mode) params.set('mode', mode)
  return `#/results?${params.toString()}`
}

/**
 * F12 research comparison (What-if) with scenario A — and optionally its mode —
 * preselected, so the reader keeps the scenario they were looking at.
 */
export function getWhatIfResearchHash(scenarioId?: string | null, mode?: HybridMode | null): string {
  const params = new URLSearchParams()
  if (scenarioId) params.set('a', scenarioId)
  if (scenarioId && mode) params.set('modeA', mode)
  const query = params.toString()
  return query ? `#/what-if?${query}` : '#/what-if'
}

export function parseHybridMode(value: string | null): HybridMode | null {
  return (HYBRID_MODES as readonly string[]).includes(value ?? '') ? (value as HybridMode) : null
}

export type HybridModeRow = {
  mode: HybridMode
  label: string
  evidence: HybridEvidenceCounts
  /** Signed integer strings relative to the cheapest mode (candidate − cheapest). */
  costDeltaVnd: string
  co2eDeltaKg: string
  costDeltaPercent: number
  co2eDeltaPercent: number
  identicalToCheapest: boolean
  /** VND paid per kgCO2e avoided versus cheapest; null when nothing is avoided. */
  abatementVndPerKg: string | null
}

export type HybridModeComparison = {
  rows: HybridModeRow[]
  lowestCostModes: HybridMode[]
  lowestCo2eModes: HybridMode[]
  allModesIdentical: boolean
}

function percentOf(delta: bigint, base: bigint): number {
  return base === 0n ? 0 : (Number(delta) / Number(base)) * 100
}

function roundedDivision(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n)
}

function sameCounts(a: HybridEvidenceCounts, b: HybridEvidenceCounts): boolean {
  return (
    a.totalCostVnd === b.totalCostVnd &&
    a.totalCo2eKg === b.totalCo2eKg &&
    a.roadLots === b.roadLots &&
    a.bargeLots === b.bargeLots &&
    a.tripsOpened === b.tripsOpened &&
    a.charteredOpened === b.charteredOpened
  )
}

/** Null for a rejected scenario: it has no solver result to compare. */
export function compareHybridModes(scenario: HybridScenarioPreview): HybridModeComparison | null {
  if (scenario.admission.status !== 'ADMITTED') return null
  const cheapest = scenario.evidence.cheapest
  if (!cheapest) return null
  const baseCost = BigInt(cheapest.totalCostVnd)
  const baseCo2e = BigInt(cheapest.totalCo2eKg)
  const rows: HybridModeRow[] = HYBRID_MODES.map((mode) => {
    const evidence = scenario.evidence[mode]
    if (!evidence) throw new Error(`Missing ${mode} evidence for ${scenario.scenarioId}`)
    const costDelta = BigInt(evidence.totalCostVnd) - baseCost
    const co2eDelta = BigInt(evidence.totalCo2eKg) - baseCo2e
    return {
      mode,
      label: HYBRID_MODE_META[mode].label,
      evidence,
      costDeltaVnd: costDelta.toString(),
      co2eDeltaKg: co2eDelta.toString(),
      costDeltaPercent: percentOf(costDelta, baseCost),
      co2eDeltaPercent: percentOf(co2eDelta, baseCo2e),
      identicalToCheapest: sameCounts(evidence, cheapest),
      abatementVndPerKg: co2eDelta < 0n ? roundedDivision(costDelta, -co2eDelta).toString() : null,
    }
  })
  const minCost = rows.reduce((min, row) => (BigInt(row.evidence.totalCostVnd) < min ? BigInt(row.evidence.totalCostVnd) : min), BigInt(rows[0].evidence.totalCostVnd))
  const minCo2e = rows.reduce((min, row) => (BigInt(row.evidence.totalCo2eKg) < min ? BigInt(row.evidence.totalCo2eKg) : min), BigInt(rows[0].evidence.totalCo2eKg))
  return {
    rows,
    lowestCostModes: rows.filter((row) => BigInt(row.evidence.totalCostVnd) === minCost).map((row) => row.mode),
    lowestCo2eModes: rows.filter((row) => BigInt(row.evidence.totalCo2eKg) === minCo2e).map((row) => row.mode),
    allModesIdentical: rows.every((row) => row.identicalToCheapest),
  }
}

const viPercent = new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function formatKgCo2e(value: string): string {
  return formatKgCo2eValue(value, value)
}

function signed(value: string, format: (absolute: string) => string): string {
  if (value === '0') return '0'
  return (value.startsWith('-') ? '−' : '+') + format(value.replace(/^-/, ''))
}

export function formatSignedVnd(value: string): string {
  return signed(value, formatVndString)
}

export function formatSignedKgCo2e(value: string): string {
  return signed(value, formatKgCo2e)
}

export function formatSignedPercent(value: number): string {
  if (value === 0) return '0,00%'
  return `${value > 0 ? '+' : '−'}${viPercent.format(Math.abs(value))}%`
}

export function describeHybridTradeOff(comparison: HybridModeComparison): string {
  if (comparison.allModesIdentical) {
    return 'Cả ba mode cho cùng một lời giải trong bằng chứng: không có đánh đổi chi phí – phát thải ở kịch bản này.'
  }
  const green = comparison.rows.find((row) => row.mode === 'green')
  const balanced = comparison.rows.find((row) => row.mode === 'balanced')
  const parts: string[] = []
  if (balanced?.identicalToCheapest) {
    parts.push('Cân bằng trùng Chi phí thấp nhất (ε hiện tại không ràng buộc).')
  }
  if (green && !green.identicalToCheapest) {
    parts.push(
      `Xanh nhất: chi phí ${formatSignedVnd(green.costDeltaVnd)} (${formatSignedPercent(green.costDeltaPercent)}), ` +
        `phát thải ${formatSignedKgCo2e(green.co2eDeltaKg)} (${formatSignedPercent(green.co2eDeltaPercent)}) so với Chi phí thấp nhất` +
        (green.abatementVndPerKg ? `; tương đương ${formatVndString(green.abatementVndPerKg)}/kgCO₂e giảm được.` : '.'),
    )
  }
  return parts.join(' ')
}

/**
 * F6 Gantt eligibility. The allocation evidence carries solver decisions, but
 * trip times are TV2 ASSUMED schedule inputs (H06), not approved scheduling
 * evidence, so no Gantt is drawn.
 */
export const HYBRID_SCHEDULE_AVAILABILITY = {
  ganttEligible: false,
  title: 'Chưa có dữ liệu lịch trình được xác minh',
  reason:
    'Solver chỉ quyết định lô đi ROAD hay chuyến sà lan nào; nó không quyết định thời gian. Giờ khởi hành/đến của chuyến là lịch giả định TV2 (H06: J1 thứ Ba, J2 thứ Sáu 03:00Z, C1 thứ Năm), không phải lịch ICD thật; ánh xạ mùa còn chờ TV5 và độ trễ khởi hành DATA-19 T03 còn thiếu. Vì vậy không vẽ Gantt.',
  requiredContract: [
    'trips[]: trip_id kèm departure/arrival thực tế hoặc lịch đã được duyệt, ghi rõ múi giờ (UTC) và mô hình thời gian',
    'Nguồn lịch: lịch ICD/hãng tàu hoặc lịch nội bộ đã duyệt, có dòng trong source_registry (URL, ngày truy cập, trích dẫn)',
    'Bằng chứng ghim SHA-256, gắn với scenario_id và bản phân bổ (decision_sha256) tương ứng',
    'TV5 duyệt ánh xạ mùa và mô hình thời gian; kiểm tra không có chuyến chồng lấn hay thời gian bất khả thi',
  ],
} as const

/** Labels for the reconciliation checks recorded in the allocation evidence. */
export const HYBRID_CHECK_LABELS: Record<string, string> = {
  coverage_each_shipment_once: 'Mỗi lô được phân bổ đúng một lần',
  assignment_option_trip_valid: 'Phương án và chuyến hợp lệ',
  assignment_coefficients_match_input: 'Chi phí, CO₂e, xác suất lỡ tàu khớp hệ số đầu vào',
  trip_capacity_teu: 'Không vượt sức chở TEU và slot 40 ft',
  trip_gross_weight_budget: 'Không vượt ngân sách tải trọng chuyến',
  teu_total_allocated: 'Tổng TEU phân bổ bằng TEU kịch bản',
  teu_road_barge: 'TEU ROAD/sà lan khớp bằng chứng TV1',
  road_barge_lots: 'Số lô ROAD/sà lan khớp bằng chứng TV1',
  opened_trips: 'Chuyến mở khớp bằng chứng TV1',
  opened_trips_match_used_trips: 'Chuyến mở đúng bằng chuyến có hàng',
  total_cost_vnd: 'Tổng chi phí khớp bằng chứng TV1',
  total_co2e_kg: 'Tổng CO₂e khớp bằng chứng TV1',
  barge_trip_loads: 'TEU và CO₂e theo chuyến khớp bằng chứng TV1',
  expected_penalty_and_max_risk: 'Phạt kỳ vọng và rủi ro lớn nhất khớp bằng chứng TV1',
  solver_verification_violations: 'Validator của solver: 0 vi phạm',
}

export const HYBRID_OPTION_LABELS = {
  ROAD: 'ROAD (xe tải)',
  MULTIMODAL: 'Sà lan (đa phương thức)',
} as const

/** Origin/destination identifiers only; the evidence holds no route geometry. */
export function describeHybridLeg(park: string, terminal: string, tripOrigin: string | null): string {
  return tripOrigin ? `${park} → ${tripOrigin} → ${terminal}` : `${park} → ${terminal}`
}

export type HybridResearchReport = {
  scenarioId: string
  title: string
  filename: string
  exportedAt: string
  warning: string
  tables: ReportTable[]
}

const cell = (value: string | number | null): ReportCell => value

export const HYBRID_REPORT_WARNING =
  'Báo cáo nghiên cứu, không phải kế hoạch vận hành. Kết quả lấy từ lần chạy solver offline đã đối chiếu bằng chứng TV1; không gọi API và không ghi cơ sở dữ liệu.'

/** Report tables for one scenario; independent of the export time. */
export function buildHybridReportTables(
  preview: HybridResearchPreview,
  scenario: HybridScenarioPreview,
): ReportTable[] {
  const comparison = compareHybridModes(scenario)
  const summary: ReportCell[][] = [
    ['Nhãn', `${HYBRID_RESEARCH_LABEL} · ${HYBRID_RESEARCH_LABEL_VI}`],
    ['Kịch bản', scenario.scenarioId],
    ['Mức nhu cầu', HYBRID_TIER_LABELS[scenario.demandTier]],
    ['Mùa / điều kiện', `${HYBRID_SEASON_LABELS[scenario.season]} · ${scenario.conditionId}`],
    ['Trạng thái ánh xạ mùa', scenario.conditionMappingStatus],
    ['Seed', cell(scenario.seed)],
    ['Tuần bắt đầu (UTC)', scenario.weekStartUtc],
    ['Số lô', cell(scenario.shipmentCount)],
    ['Số container', cell(scenario.containerCount)],
    ['TEU', cell(scenario.teu)],
    [
      'Admission TV1',
      scenario.admission.status === 'ADMITTED'
        ? 'ADMITTED'
        : `REJECTED · ${scenario.admission.reason} (${scenario.admission.classification})`,
    ],
  ]
  const tables: ReportTable[] = [{ id: 'hybrid-summary', name: 'Tổng quan kịch bản', headings: ['Mục', 'Giá trị'], rows: summary }]
  if (comparison) {
    tables.push({
      id: 'hybrid-modes',
      name: 'Kết quả theo mode',
      headings: ['Mode', 'Trạng thái solver', 'Chi phí (VND)', 'CO₂e (kg)', 'Lô ROAD', 'Lô sà lan', 'Chuyến mở', 'Chuyến thuê nguyên', 'Vi phạm'],
      rows: comparison.rows.map((row) => [
        row.label,
        row.evidence.solveStatus,
        { decimal: row.evidence.totalCostVnd },
        { decimal: row.evidence.totalCo2eKg },
        row.evidence.roadLots,
        row.evidence.bargeLots,
        row.evidence.tripsOpened,
        row.evidence.charteredOpened,
        row.evidence.violations,
      ]),
    })
    tables.push({
      id: 'hybrid-comparison',
      name: 'So với chi phí thấp nhất',
      headings: ['Mode', 'Δ chi phí (VND)', 'Δ chi phí (%)', 'Δ CO₂e (kg)', 'Δ CO₂e (%)', 'Trùng chi phí thấp nhất'],
      rows: comparison.rows.map((row) => [
        row.label,
        { decimal: row.costDeltaVnd },
        formatSignedPercent(row.costDeltaPercent),
        { decimal: row.co2eDeltaKg },
        formatSignedPercent(row.co2eDeltaPercent),
        row.identicalToCheapest ? 'Có' : 'Không',
      ]),
    })
  } else {
    tables.push({
      id: 'hybrid-modes',
      name: 'Kết quả theo mode',
      headings: ['Mục', 'Giá trị'],
      rows: [
        ['Kết quả solver', 'Không có: kịch bản bị TV1 từ chối ở bước admission, không mode nào được giải.'],
        ['Lý do thật', scenario.admission.status === 'REJECTED' ? scenario.admission.reason : ''],
      ],
    })
  }
  tables.push({
    id: 'hybrid-provenance',
    name: 'Nguồn và giới hạn',
    headings: ['Mục', 'Giá trị'],
    rows: [
      ['Gói dữ liệu', scenario.provenance.packageId],
      ['Trạng thái gói', preview.packageStatus],
      ['Trạng thái dữ liệu', scenario.provenance.dataStatus],
      ['Xác minh', scenario.provenance.verificationStatus],
      ['Sẵn sàng vận hành', 'Không (logistics_ready=false)'],
      ['SHA-256 manifest', scenario.provenance.manifestSha256],
      ['Bằng chứng TV1', preview.evidenceTv1Ref],
      ['Phân bổ chi tiết (F6)', 'Xem tại Kết quả vận chuyển → Nghiên cứu Hybrid (hybrid-allocation-evidence.v1); báo cáo này chỉ chứa số liệu tổng hợp'],
      ['Giới hạn', 'Dữ liệu semi-synthetic, nhiều tham số ASSUMED (mùa, phí thuê nguyên chuyến, FX); ε/Δ là giá trị đề xuất chưa duyệt'],
      ['Phạm vi', preview.scope],
    ],
  })
  return tables
}

export function buildHybridResearchReport(
  preview: HybridResearchPreview,
  scenario: HybridScenarioPreview,
  exportedAt: Date,
): HybridResearchReport {
  const stamp = exportedAt.toISOString()
  return {
    scenarioId: scenario.scenarioId,
    title: 'Báo cáo nghiên cứu Hybrid F5',
    filename: `bao-cao-nghien-cuu-hybrid-${scenario.scenarioId}-${stamp.slice(0, 10)}`,
    exportedAt: stamp,
    warning: HYBRID_REPORT_WARNING,
    tables: buildHybridReportTables(preview, scenario),
  }
}
