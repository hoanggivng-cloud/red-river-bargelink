export const PLAN_STATUSES = [
  'queued',
  'running',
  'succeeded',
  'feasible',
  'infeasible',
  'timed_out',
  'failed',
] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

export const OBJECTIVE_MODES = ['cheapest', 'balanced', 'green'] as const
export type ObjectiveMode = (typeof OBJECTIVE_MODES)[number]

export const ASSIGNMENT_MODES = ['truck', 'barge'] as const
export type AssignmentMode = (typeof ASSIGNMENT_MODES)[number]

/** Matches NestJS PlanSummaryDto (apps/backend/src/plans/dto/plan-response.dto.ts). */
export type PlanSummaryRecord = {
  id: string
  basedOnPlanId: string | null
  status: PlanStatus
  objectiveMode: ObjectiveMode
  riskBeta: string
  emissionLimitKg: string | null
  windowStart: string
  windowEnd: string
  randomSeed: string | null
  solverVersion: string | null
  totalCostVnd: string | null
  totalCo2eKg: string | null
  createdAt: string
  updatedAt: string
}

/** Matches NestJS PlanAssignmentDto. */
export type PlanAssignmentRecord = {
  id: string
  shipmentId: string
  mode: AssignmentMode
  bargeTripId: string | null
  costVnd: string | null
  co2eKg: string | null
  missProbability: string | null
  createdAt: string
}

/** Matches NestJS PlanDetailDto. */
export type PlanDetailRecord = PlanSummaryRecord & {
  inputSnapshot: Record<string, unknown>
  outputSnapshot: Record<string, unknown> | null
  assignments: PlanAssignmentRecord[]
}

export const SOLVER_STATUSES = [
  'OPTIMAL',
  'FEASIBLE',
  'INFEASIBLE',
  'TIMEOUT',
] as const
export type SolverStatus = (typeof SOLVER_STATUSES)[number]

export type F6PlanDataOrigin =
  | 'real_read_api'
  | 'mock_ui_shape_only'
  | 'research_base_control'

export type DomainDataStatus =
  | 'real'
  | 'estimated'
  | 'synthetic'
  | 'mixed'
  | 'unknown'

export const DOMAIN_DATA_STATUS_LABELS: Record<DomainDataStatus, string> = {
  real: 'Dữ liệu: real (chứng từ thật)',
  estimated: 'Dữ liệu: estimated (ước lượng)',
  synthetic: 'Dữ liệu: synthetic (giả lập)',
  mixed: 'Dữ liệu: nhiều nguồn lẫn',
  unknown: 'Dữ liệu: chưa gắn nhãn',
}

export type ResearchTripUsage = {
  tripId: string
  icd: string
  terminal: string
  departureAt: string
  arrivalAt: string
  usedTeu: number
  capacityTeu: number
  grossKg: number | null
  shipmentCount: number
  fixedVnd: number
  openedFixedCostVnd: string | null
  chartered: boolean
}

export type ResearchArtifactProvenance = {
  fileName: string
  sourcePath: string
  expectedSha256: string | null
}

export type ResearchBaseControlSummary = {
  scenarioId: string
  decisionId: string
  approvalScope: string
  logisticsReady: boolean
  shipmentCount: number
  containerCount: number
  teuTotal: number
  roadCount: number
  multimodalCount: number
  totalCostVnd: string
  totalCo2eKg: string
  validatorViolationsCount: number
  validationStatus: string
  httpPlanId: string
  httpContractVersion: string
  inputSchemaVersion: string
  milpContractVersion: string
  solverElapsedSeconds: number
  seed: number
  betaBps: number
  emissionCapKgCo2e: number
  maxCharteredTrips: number
  tripUsages: ResearchTripUsage[]
  mismatches: string[]
  artifacts: ResearchArtifactProvenance[]
}

export type F6ShipmentMatchSource =
  | 'plan_input_snapshot'
  | 'f2_shipments_lookup'
  | 'research_f5_input'
  | 'unmatched_null'

export type F6NodeReference = { id: string; code: string; name: string }

/**
 * F6-ready normalized allocation record combining Read API / PlanDetailDto
 * or research adapter metadata without inventing geometry or unprovided fields.
 */
export type F6AllocationViewRecord = {
  allocationId: string
  planId: string
  shipmentId: string
  shipmentReferenceCode: string | null
  mode: AssignmentMode
  containers20ft: number | null
  containers40ft: number | null
  containerCount: number | null
  teuTotal: number | null
  originNode: F6NodeReference | null
  intermediateNode: F6NodeReference | null
  destinationNode: F6NodeReference | null
  routeId: string | null
  routeSummary: { id: string; code: string } | null
  readyAt: string | null
  cutoffAt: string | null
  costVnd: string | null
  co2eKg: string | null
  missProbability: string | null
  bargeTripId: string | null
  bargeTripSummary: {
    id: string
    code: string | null
    departureAt: string | null
    arrivalAt: string | null
    capacityTeu: number | null
    originNode?: F6NodeReference | null
    destinationNode?: F6NodeReference | null
  } | null
  shipmentMatchSource: F6ShipmentMatchSource
}

/** Reusable F6 output bundle prepared by F5 without Leaflet/Gantt rendering yet. */
export type F6PlanResultBundle = {
  planId: string
  scenarioId: string | null
  planStatus: PlanStatus
  solverStatus: SolverStatus | null
  terminationReason: string | null
  diagnosticSummary: string | null
  objectiveMode: ObjectiveMode
  riskBeta: string
  emissionLimitKg: string | null
  windowStart: string
  windowEnd: string
  solverVersion: string | null
  totalCostVnd: string | null
  totalCo2eKg: string | null
  dataOrigin: F6PlanDataOrigin
  domainDataStatus: DomainDataStatus
  researchSummary: ResearchBaseControlSummary | null
  /** Validator result reconciled with the saved research input and allocations. */
  validatorViolationsCount?: number | null
  /** Untrusted Mock scope declaration, verified against F6 allocations before F7 use. */
  comparisonScope?: unknown
  allocations: F6AllocationViewRecord[]
}

// These types describe only the local Mock draft. They are not HTTP DTOs.
export type MockAllocationLockDraft = {
  planId: string
  lockedAllocationIds: readonly string[]
}

export type MockAllocationLockChange = {
  draft: MockAllocationLockDraft
  allocation: Pick<F6AllocationViewRecord, 'planId' | 'allocationId' | 'shipmentId' | 'mode' | 'bargeTripId'>
  locked: boolean
}

export function hasLockableMockPlanStatus(status: PlanStatus): boolean {
  return status === 'succeeded' || status === 'feasible'
}

export function hasCompleteAllocationChoice({ mode, bargeTripId }: Pick<PlanAssignmentRecord, 'mode' | 'bargeTripId'>): boolean {
  return (mode === 'truck' && bargeTripId === null) ||
    (mode === 'barge' && typeof bargeTripId === 'string' && bargeTripId.trim().length > 0)
}

export type F5ExecutionMode =
  | 'input_check'
  | 'fixture_preview'
  | 'research_base_control'

export type MockPlanScenarioKey =
  | 'queued_to_running'
  | 'succeeded_shape'
  | 'feasible_time_limit_shape'
  | 'infeasible_shape'
  | 'timed_out_shape'
  | 'failed_shape'

/** Proposed POST /api/v1/plans payload (docs/api/planning-write-api-v1.md, NOT YET IMPLEMENTED). */
export type CreatePlanDraftPayload = {
  shipmentIds: string[]
  bargeTripIds: string[]
  objectiveMode: ObjectiveMode
  riskBeta: string
  emissionLimitKg: string | null
  maxCharteredTrips: number | null
  randomSeed: string | null
  basedOnPlanId: string | null
}

/** Lifecycle status of KeHoach record on Backend DB (distinct from solver solve_status). */
export const PLAN_LIFECYCLE_META: Record<
  PlanStatus,
  { label: string; description: string }
> = {
  queued: {
    label: 'Đang chờ hàng đợi',
    description: 'Yêu cầu đã tiếp nhận, đang chờ worker tối ưu xử lý.',
  },
  running: {
    label: 'Đang giải tối ưu',
    description: 'Worker đang gọi bộ giải MILP/Monte Carlo.',
  },
  succeeded: {
    label: 'Hoàn tất tối ưu',
    description: 'Kế hoạch hoàn tất và đã lưu kết quả đạt chuẩn tối ưu.',
  },
  feasible: {
    label: 'Hoàn tất khả thi',
    description: 'Kế hoạch đã lưu phương án khả thi hợp lệ trong giới hạn thời gian.',
  },
  infeasible: {
    label: 'Không có phương án',
    description: 'Không tìm được phương án thỏa đồng thời các ràng buộc đã chọn.',
  },
  timed_out: {
    label: 'Hết thời gian giải',
    description: 'Quá giới hạn thời gian mà chưa tìm được phương án khả thi.',
  },
  failed: {
    label: 'Lỗi thực thi',
    description: 'Worker hoặc hợp đồng dữ liệu gặp lỗi không thể hoàn tất.',
  },
}

/** Solver outcome reported inside outputSnapshot.solve_status (null while queued/running or failed before solve). */
export const SOLVER_STATUS_META: Record<
  SolverStatus,
  { label: string; description: string }
> = {
  OPTIMAL: {
    label: 'Tối ưu toàn cục (OPTIMAL)',
    description: 'Solver chứng minh nghiệm tối ưu trong tập ràng buộc R1–R7.',
  },
  FEASIBLE: {
    label: 'Khả thi theo giới hạn (FEASIBLE)',
    description: 'Solver trả nghiệm khả thi tốt nhất trước khi chạm giới hạn.',
  },
  INFEASIBLE: {
    label: 'Vô nghiệm (INFEASIBLE)',
    description: 'Không tồn tại phân bổ thỏa đồng thời β, R2, R3 và ε.',
  },
  TIMEOUT: {
    label: 'Quá thời gian không có nghiệm (TIMEOUT)',
    description: 'Solver dừng vì chạm time limit trước khi có incumbent.',
  },
}

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  queued: PLAN_LIFECYCLE_META.queued.label,
  running: PLAN_LIFECYCLE_META.running.label,
  succeeded: PLAN_LIFECYCLE_META.succeeded.label,
  feasible: PLAN_LIFECYCLE_META.feasible.label,
  infeasible: PLAN_LIFECYCLE_META.infeasible.label,
  timed_out: PLAN_LIFECYCLE_META.timed_out.label,
  failed: PLAN_LIFECYCLE_META.failed.label,
}

export const OBJECTIVE_MODE_META: Record<
  ObjectiveMode,
  { label: string; shortLabel: string; supportedInV1: boolean; note: string }
> = {
  cheapest: {
    label: 'Chi phí kỳ vọng thấp nhất',
    shortLabel: 'Tối ưu chi phí',
    supportedInV1: true,
    note: 'Tối thiểu hóa tổng chi phí kỳ vọng (cước, phạt lỡ tàu) theo mô hình MILP đã chốt.',
  },
  balanced: {
    label: 'Cân bằng chi phí – phát thải',
    shortLabel: 'Cân bằng chi phí & CO₂e',
    supportedInV1: false,
    note: 'Chưa dùng được: nhóm mô hình chưa chốt trọng số chi phí – phát thải.',
  },
  green: {
    label: 'Giảm phát thải xanh nhất',
    shortLabel: 'Ưu tiên giảm phát thải',
    supportedInV1: false,
    note: 'Chưa dùng được: nhóm mô hình chưa chốt công thức mục tiêu phát thải.',
  },
}
