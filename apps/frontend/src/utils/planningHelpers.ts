import { ApiClientError, type PaginatedResponse } from '../api/client'
import {
  SOLVER_STATUSES,
  type DomainDataStatus,
  type F6AllocationViewRecord,
  type F6NodeReference,
  type F6PlanDataOrigin,
  type F6PlanResultBundle,
  type F6ShipmentMatchSource,
  type ObjectiveMode,
  type PlanAssignmentRecord,
  type PlanDetailRecord,
  type SolverStatus,
} from '../types/planning'
import type { ShipmentRecord } from '../types/shipments'
import { formatShortEntityId } from './formatters'
import { transportPlanView } from '../components/planning/f5PlanPresentation'

export type ShipmentF5Eligibility = {
  eligible: boolean
  isMixedSize: boolean
  reasons: string[]
}

export type SelectedShipmentsAggregate = {
  selectedCount: number
  eligibleCount: number
  mixedSizeCount: number
  total20ft: number
  total40ft: number
  totalContainers: number
  totalTeu: number
  windowStartUtc: string | null
  windowEndUtc: string | null
}

/**
 * Checks whether a shipment satisfies current F5 input boundary rules observed in
 * apps/backend/src/plans/f5-input-boundary.ts and docs/api/planning-write-api-v1.md §6.1.
 */
export function evaluateShipmentF5Eligibility(
  shipment: ShipmentRecord,
): ShipmentF5Eligibility {
  const reasons: string[] = []
  const isMixedSize =
    shipment.containers20ft > 0 && shipment.containers40ft > 0

  if (isMixedSize) {
    reasons.push(
      'Lô trộn cả 20 ft và 40 ft (tạm bị từ chối ở ranh giới F5 v1 cho tới khi TV1 chốt D5).',
    )
  }
  if (shipment.containerCount <= 0) {
    reasons.push('Tổng số container phải lớn hơn 0.')
  }
  const readyMs = Date.parse(shipment.readyAt)
  const cutoffMs = Date.parse(shipment.cutoffAt)
  if (!Number.isFinite(readyMs) || !Number.isFinite(cutoffMs)) {
    reasons.push('Thiếu hoặc sai định dạng thời gian sẵn sàng / cut-off.')
  } else if (readyMs >= cutoffMs) {
    reasons.push('Thời gian sẵn sàng phải sớm hơn cut-off.')
  }

  return {
    eligible: reasons.length === 0,
    isMixedSize,
    reasons,
  }
}

export function summarizeSelectedShipments(
  shipments: ShipmentRecord[],
): SelectedShipmentsAggregate {
  if (shipments.length === 0) {
    return {
      selectedCount: 0,
      eligibleCount: 0,
      mixedSizeCount: 0,
      total20ft: 0,
      total40ft: 0,
      totalContainers: 0,
      totalTeu: 0,
      windowStartUtc: null,
      windowEndUtc: null,
    }
  }

  let eligibleCount = 0
  let mixedSizeCount = 0
  let total20ft = 0
  let total40ft = 0
  let totalContainers = 0
  let totalTeu = 0
  let minReadyMs = Infinity
  let maxCutoffMs = -Infinity

  for (const s of shipments) {
    const check = evaluateShipmentF5Eligibility(s)
    if (check.eligible) eligibleCount += 1
    if (check.isMixedSize) mixedSizeCount += 1

    total20ft += s.containers20ft
    total40ft += s.containers40ft
    totalContainers += s.containerCount
    totalTeu += s.teuTotal

    const r = Date.parse(s.readyAt)
    const c = Date.parse(s.cutoffAt)
    if (Number.isFinite(r) && r < minReadyMs) minReadyMs = r
    if (Number.isFinite(c) && c > maxCutoffMs) maxCutoffMs = c
  }

  return {
    selectedCount: shipments.length,
    eligibleCount,
    mixedSizeCount,
    total20ft,
    total40ft,
    totalContainers,
    totalTeu,
    windowStartUtc: Number.isFinite(minReadyMs)
      ? new Date(minReadyMs).toISOString()
      : null,
    windowEndUtc: Number.isFinite(maxCutoffMs)
      ? new Date(maxCutoffMs).toISOString()
      : null,
  }
}

export type F5ParameterValidationResult = {
  formErrors: string[]
  missingGroupDependencies: string[]
  contractWarnings: string[]
  normalizedRiskBeta: string | null
  normalizedEmissionLimitKg: string | null
  normalizedMaxCharteredTrips: number | null
  normalizedRandomSeed: string | null
}

const DECIMAL_4_RE = /^\d+(?:\.\d{1,4})?$/
const DECIMAL_3_RE = /^\d+(?:\.\d{1,3})?$/
const NON_NEG_INT_RE = /^\d+$/

/**
 * Validates user-supplied F5 configuration WITHOUT inserting unapproved defaults
 * for riskBeta, emissionLimitKg, maxCharteredTrips, randomSeed, or objective weights.
 */
export function validateF5Configuration(args: {
  selectedShipments: ShipmentRecord[]
  objectiveMode: ObjectiveMode
  riskBetaText: string
  emissionLimitText: string
  maxCharteredText: string
  randomSeedText: string
}): F5ParameterValidationResult {
  const formErrors: string[] = []
  const missingGroupDependencies: string[] = []
  const contractWarnings: string[] = []

  if (args.selectedShipments.length === 0) {
    formErrors.push('Vui lòng chọn ít nhất một lô hàng từ danh sách F2.')
  } else {
    const ineligible = args.selectedShipments.filter(
      (s) => !evaluateShipmentF5Eligibility(s).eligible,
    )
    if (ineligible.length > 0) {
      formErrors.push(
        `Có ${ineligible.length} lô hàng đã chọn chưa đủ điều kiện lập kế hoạch (ví dụ lô trộn cả 20 ft và 40 ft, hoặc thời điểm sẵn sàng sau cut-off). Hãy bỏ chọn các lô này.`,
      )
    }
  }

  if (args.objectiveMode !== 'cheapest') {
    formErrors.push(
      'Hiện chỉ hỗ trợ mục tiêu "Chi phí kỳ vọng thấp nhất". Mục tiêu cân bằng và xanh nhất đang chờ nhóm mô hình chốt công thức.',
    )
  }

  let normalizedRiskBeta: string | null = null
  const betaRaw = args.riskBetaText.trim()
  if (!betaRaw) {
    formErrors.push(
      'Ngưỡng rủi ro β là bắt buộc: nhập giá trị từ 0 đến 1, tối đa 4 chữ số thập phân (ví dụ 0.1000).',
    )
  } else if (!DECIMAL_4_RE.test(betaRaw)) {
    formErrors.push(
      'Ngưỡng rủi ro β phải là số không âm, tối đa 4 chữ số thập phân (ví dụ 0.1000).',
    )
  } else {
    const betaNum = Number(betaRaw)
    if (!Number.isFinite(betaNum) || betaNum < 0 || betaNum > 1) {
      formErrors.push('Ngưỡng rủi ro β phải nằm trong khoảng [0, 1].')
    } else {
      normalizedRiskBeta = betaRaw
    }
  }

  let normalizedEmissionLimitKg: string | null = null
  const emissionRaw = args.emissionLimitText.trim()
  if (emissionRaw) {
    if (!DECIMAL_3_RE.test(emissionRaw)) {
      formErrors.push(
        'Giới hạn phát thải ε phải là số kgCO₂e không âm, tối đa 3 chữ số thập phân.',
      )
    } else {
      normalizedEmissionLimitKg = emissionRaw
    }
  } else {
    contractWarnings.push(
      'Giới hạn phát thải ε để trống được hiểu là không giới hạn; cách xử lý này còn chờ nhóm mô hình xác nhận.',
    )
  }

  let normalizedMaxCharteredTrips: number | null = null
  const charterRaw = args.maxCharteredText.trim()
  if (charterRaw) {
    if (!NON_NEG_INT_RE.test(charterRaw)) {
      formErrors.push(
        'Số chuyến thuê nguyên tối đa K phải là số nguyên không âm (hoặc để trống).',
      )
    } else {
      const parsed = Number(charterRaw)
      if (!Number.isSafeInteger(parsed) || parsed > 2_147_483_647) {
        formErrors.push('Số chuyến thuê nguyên tối đa K vượt giới hạn số nguyên.')
      } else {
        normalizedMaxCharteredTrips = parsed
      }
    }
  } else {
    contractWarnings.push(
      'Số chuyến thuê nguyên tối đa K để trống: hệ thống không tự đổi thành 0; cách xử lý còn chờ nhóm mô hình xác nhận.',
    )
  }

  let normalizedRandomSeed: string | null = null
  const seedRaw = args.randomSeedText.trim()
  if (seedRaw) {
    if (!NON_NEG_INT_RE.test(seedRaw)) {
      formErrors.push('Seed mô phỏng rủi ro phải là số nguyên từ 0 đến 2.147.483.647.')
    } else {
      const parsedSeed = Number(seedRaw)
      if (!Number.isSafeInteger(parsedSeed) || parsedSeed > 2_147_483_647) {
        formErrors.push('Seed mô phỏng rủi ro vượt giới hạn 2.147.483.647.')
      } else {
        normalizedRandomSeed = seedRaw
      }
    }
  }

  if (args.selectedShipments.some((s) => s.dataLabel === 'real')) {
    contractWarnings.push(
      'Tập lô hàng có bản ghi nhãn "real", nhưng bộ tối ưu nghiên cứu hiện chỉ nhận dữ liệu synthetic và dữ liệu nguồn TV2 chưa được duyệt cho vận hành.',
    )
  }

  // Group-level blockers / missing inputs verified in workspace vs latest group ZIP:
  missingGroupDependencies.push(
    'Máy chủ chưa có chức năng tạo và lưu kế hoạch tuần, nên chưa thể chạy tối ưu vận hành từ trình duyệt.',
    'Chưa có danh mục chuyến sà lan vận hành; lịch chuyến nghiên cứu của TV2 chưa được duyệt cho vận hành.',
    'Dữ liệu nguồn TV2 chưa được duyệt cho vận hành: thiếu cước đường bộ thực, cước sà lan thực, sức chứa thực và xác suất vận hành thực.',
    'Bộ tối ưu MILP chỉ chạy được trên dữ liệu nghiên cứu (BASE CONTROL, Hybrid offline), không chạy trên lô hàng vận hành.',
  )

  return {
    formErrors,
    missingGroupDependencies,
    contractWarnings,
    normalizedRiskBeta,
    normalizedEmissionLimitKg,
    normalizedMaxCharteredTrips,
    normalizedRandomSeed,
  }
}

/**
 * Formats an entity UUID without `00000000` collisions while preserving full ID in state/URLs.
 */
export const formatPlanShortId = formatShortEntityId

export type PaginatedAggregateResult<T> = {
  items: T[]
  totalAvailable: number
  totalPagesFetched: number
  truncated: boolean
}

/**
 * Fetches all pages up to `maxPages` so Frontend never silently treats page 1
 * (e.g. first 100 shipments or 20 plans) as the entire dataset.
 */
export async function fetchAllPaginated<T>(
  fetchPage: (page: number, signal?: AbortSignal) => Promise<PaginatedResponse<T>>,
  signal?: AbortSignal,
  maxPages = 20,
): Promise<PaginatedAggregateResult<T>> {
  const first = await fetchPage(1, signal)
  const items = [...first.data]
  const totalPages = Math.max(1, first.meta.totalPages)
  const cap = Math.min(totalPages, maxPages)

  for (let page = 2; page <= cap; page += 1) {
    if (signal?.aborted) break
    const next = await fetchPage(page, signal)
    items.push(...next.data)
  }

  const totalAvailable = Math.max(first.meta.total, items.length)
  return {
    items,
    totalAvailable,
    totalPagesFetched: cap,
    truncated: totalPages > cap || items.length < totalAvailable,
  }
}

export function verifyPlanAllocations(
  detail: PlanDetailRecord,
  page: PaginatedAggregateResult<PlanAssignmentRecord>,
): void {
  const byId = new Map(detail.assignments.map((row) => [row.id, row]))
  const returnedIds = new Set(page.items.map((row) => row.id))
  const allMatch = page.items.every((row) => {
    const detailRow = byId.get(row.id)
    return detailRow !== undefined &&
      detailRow.shipmentId === row.shipmentId &&
      detailRow.mode === row.mode &&
      detailRow.bargeTripId === row.bargeTripId &&
      detailRow.costVnd === row.costVnd &&
      detailRow.co2eKg === row.co2eKg &&
      detailRow.missProbability === row.missProbability &&
      detailRow.createdAt === row.createdAt
  })
  if (
    byId.size !== detail.assignments.length ||
    returnedIds.size !== page.items.length ||
    page.totalAvailable !== byId.size ||
    (!page.truncated && returnedIds.size !== byId.size) ||
    !allMatch
  ) {
    throw new ApiClientError({
      kind: 'response',
      message: 'Danh sách phân bổ không khớp với chi tiết kế hoạch. Hãy tải lại để đối chiếu.',
    })
  }
}

export type ExtractedSolverOutcome = {
  solverStatus: SolverStatus | null
  terminationReason: string | null
  diagnosticSummary: string | null
}

/**
 * Reads solver outcome fields explicitly recorded inside PlanDetail.outputSnapshot.
 * Returns null values whenever outputSnapshot is absent or lacks verified solver fields.
 */
export function extractSolverOutcome(
  outputSnapshot: Record<string, unknown> | null,
): ExtractedSolverOutcome {
  if (!outputSnapshot) {
    return {
      solverStatus: null,
      terminationReason: null,
      diagnosticSummary: null,
    }
  }

  const rawSolveStatus = outputSnapshot.solve_status
  const solverStatus =
    typeof rawSolveStatus === 'string' &&
    (SOLVER_STATUSES as readonly string[]).includes(rawSolveStatus)
      ? (rawSolveStatus as SolverStatus)
      : null

  const terminationReason =
    typeof outputSnapshot.termination_reason === 'string' &&
    outputSnapshot.termination_reason.trim()
      ? outputSnapshot.termination_reason.trim()
      : null

  let diagnosticSummary: string | null = null
  const diagnostics = outputSnapshot.diagnostics
  if (Array.isArray(diagnostics) && diagnostics.length > 0) {
    const first = diagnostics[0]
    if (
      first &&
      typeof first === 'object' &&
      'message' in first &&
      typeof first.message === 'string' &&
      first.message.trim()
    ) {
      diagnosticSummary = first.message.trim()
    }
  }
  if (!diagnosticSummary) {
    const errObj = outputSnapshot.error
    if (
      errObj &&
      typeof errObj === 'object' &&
      'message' in errObj &&
      typeof errObj.message === 'string' &&
      errObj.message.trim()
    ) {
      diagnosticSummary = errObj.message.trim()
    }
  }

  return {
    solverStatus,
    terminationReason,
    diagnosticSummary,
  }
}

type SnapshotShipmentMeta = {
  id: string
  referenceCode: string | null
  containers20ft: number | null
  containers40ft: number | null
  containerCount: number | null
  teuTotal: number | null
  originNode: F6NodeReference | null
  intermediateNode: F6NodeReference | null
  destinationNode: F6NodeReference | null
  readyAt: string | null
  cutoffAt: string | null
  dataStatus: DomainDataStatus | null
}

type SnapshotTripMeta = {
  code: string | null
  departureAt: string | null
  arrivalAt: string | null
  capacityTeu: number | null
  originNode: F6NodeReference | null
  destinationNode: F6NodeReference | null
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null
}

function readCount(obj: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    if (!Object.hasOwn(obj, key)) continue
    const value = obj[key]
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
      ? value
      : null
  }
  return null
}

function readStr(obj: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const v = obj[key]
    if (typeof v === 'string' && v.trim()) return v.trim()
  }
  return null
}

function toNodeSummary(val: unknown): F6NodeReference | null {
  if (typeof val === 'string' && val.trim()) {
    const code = val.trim()
    return { id: code, code, name: code }
  }
  const obj = asRecord(val)
  if (!obj) return null
  const id = readStr(obj, 'id', 'code')
  const code = readStr(obj, 'code', 'id')
  const name = readStr(obj, 'name', 'code', 'id')
  if (!id || !code || !name) return null
  return { id, code, name }
}

function normalizeDomainStatus(raw: unknown): DomainDataStatus | null {
  if (raw === 'real' || raw === 'estimated' || raw === 'synthetic') return raw
  return null
}

function reconcileSnapshotTotal(
  row: Record<string, unknown>,
  field: string,
  derived: number | null,
): number | null {
  if (!Object.hasOwn(row, field)) return Number.isSafeInteger(derived) ? derived : null
  const source = readCount(row, field)
  return derived === null || source === derived ? source : null
}

const UUID_PATTERN = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

function identityKey(id: string): string {
  return UUID_PATTERN.test(id) ? id.toLowerCase() : id
}

function boundId(id: string, table: Record<string, unknown> | null): string | null {
  const uuid = table && Object.hasOwn(table, id) ? table[id] : null
  return typeof uuid === 'string' && UUID_PATTERN.test(uuid) ? identityKey(uuid) : null
}

function extractSnapshotMetadata(
  inputSnapshot: Record<string, unknown>,
  dataOrigin: F6PlanDataOrigin,
) {
  const shipmentMap = new Map<string, SnapshotShipmentMeta | null>()
  const tripMap = new Map<string, SnapshotTripMeta | null>()

  const f5InputObj = asRecord(inputSnapshot.f5Input) ?? asRecord(inputSnapshot.f5_input)
  const f5ModelObj = asRecord(f5InputObj?.model)
  const bindings = asRecord(inputSnapshot.uuidBindings)
  const shipmentBindings = asRecord(bindings?.shipments)
  const tripBindings = asRecord(bindings?.trips)
  const needsBindings = f5ModelObj !== null && dataOrigin === 'real_read_api'

  const rawShipments = f5ModelObj
    ? Array.isArray(f5ModelObj.shipments) ? f5ModelObj.shipments : []
    : Array.isArray(inputSnapshot.shipments)
      ? inputSnapshot.shipments
      : Array.isArray(inputSnapshot.shipmentSnapshots)
        ? inputSnapshot.shipmentSnapshots
        : []

  for (const item of rawShipments) {
    const obj = asRecord(item)
    if (!obj) continue
    const id = readStr(obj, 'shipmentId', 'id')
    if (!id) continue
    const key = needsBindings ? boundId(id, shipmentBindings) : identityKey(id)
    if (key === null) continue
    if (shipmentMap.has(key)) {
      shipmentMap.set(key, null)
      continue
    }
    const n20 = readCount(obj, 'containers20ft', 'n20')
    const n40 = readCount(obj, 'containers40ft', 'n40')
    const complete = n20 !== null && n40 !== null
    const cnt = reconcileSnapshotTotal(obj, 'containerCount', complete ? n20 + n40 : null)
    const teu = reconcileSnapshotTotal(obj, 'teuTotal', complete ? n20 + n40 * 2 : null)

    shipmentMap.set(key, {
      id,
      referenceCode: readStr(obj, 'referenceCode', 'code'),
      containers20ft: n20,
      containers40ft: n40,
      containerCount: cnt,
      teuTotal: teu,
      originNode:
        toNodeSummary(obj.originNode ?? obj.originNodeId ?? obj.park),
      intermediateNode:
        toNodeSummary(obj.intermediateNode ?? obj.intermediateNodeId),
      destinationNode:
        toNodeSummary(obj.destinationNode ?? obj.destinationNodeId ?? obj.terminal),
      readyAt: readStr(obj, 'readyAt', 'ready_at'),
      cutoffAt: readStr(obj, 'cutoffAt', 'cutoff_at'),
      dataStatus: normalizeDomainStatus(obj.dataLabel ?? obj.data_status),
    })
  }

  const rawTrips = f5ModelObj
    ? Array.isArray(f5ModelObj.trips) ? f5ModelObj.trips : []
    : Array.isArray(inputSnapshot.trips)
      ? inputSnapshot.trips
      : []

  for (const item of rawTrips) {
    const obj = asRecord(item)
    if (!obj) continue
    const id = readStr(obj, 'tripId', 'id')
    if (!id) continue
    const key = needsBindings ? boundId(id, tripBindings) : identityKey(id)
    if (key === null) continue
    if (tripMap.has(key)) {
      tripMap.set(key, null)
      continue
    }
    tripMap.set(key, {
      code: readStr(obj, 'code', 'id'),
      departureAt: readStr(obj, 'departureAt', 'departure_at'),
      arrivalAt: readStr(obj, 'arrivalAt', 'arrival_at'),
      capacityTeu: readCount(obj, 'capacityTeu', 'capacity_teu'),
      originNode: toNodeSummary(obj.originNode ?? obj.originNodeId ?? obj.icd),
      destinationNode: toNodeSummary(obj.destinationNode ?? obj.destinationNodeId ?? obj.terminal),
    })
  }

  return { shipmentMap, tripMap, f5Input: f5InputObj }
}

function resolveDomainDataStatus(
  outputSnapshot: Record<string, unknown> | null,
  inputSnapshot: Record<string, unknown>,
  f5Input: Record<string, unknown> | null,
  matchedF2Shipments: ShipmentRecord[],
  snapshotShipments: SnapshotShipmentMeta[],
): DomainDataStatus {
  const fromOutput = normalizeDomainStatus(outputSnapshot?.data_status)
  if (fromOutput) return fromOutput

  const fromInput = normalizeDomainStatus(
    inputSnapshot.dataStatus ?? inputSnapshot.data_status ?? f5Input?.data_status,
  )
  if (fromInput) return fromInput

  const labels = new Set<DomainDataStatus>()
  for (const s of snapshotShipments) {
    if (s.dataStatus) labels.add(s.dataStatus)
  }
  for (const s of matchedF2Shipments) {
    labels.add(s.dataLabel)
  }
  if (labels.size === 1) return [...labels][0]
  if (labels.size > 1) return 'mixed'
  return 'unknown'
}

/**
 * Prepares reusable F6 allocation view structures from PlanDetailRecord.
 * Enriches API assignments from the same frozen plan snapshot. Only Mock
 * fixtures may use the current Mock F2 store when their snapshot has no row.
 */
export function buildF6PlanBundle(
  plan: PlanDetailRecord,
  knownShipments: ShipmentRecord[],
  dataOrigin: F6PlanDataOrigin,
): F6PlanResultBundle {
  const inputPlanId = readStr(plan.inputSnapshot, 'planId', 'plan_id')
  const inputSnapshot = inputPlanId && identityKey(inputPlanId) !== identityKey(plan.id)
    ? {}
    : plan.inputSnapshot
  const { shipmentMap: snapshotShipments, tripMap: snapshotTrips, f5Input } =
    extractSnapshotMetadata(inputSnapshot, dataOrigin)
  const f2Map = new Map(knownShipments.map((s) => [s.id, s]))
  const outputPlanId = plan.outputSnapshot && readStr(plan.outputSnapshot, 'plan_id', 'planId')
  const outputSnapshot = outputPlanId && identityKey(outputPlanId) !== identityKey(plan.id)
    ? null
    : plan.outputSnapshot
  const solverOutcome = extractSolverOutcome(outputSnapshot)

  const matchedF2: ShipmentRecord[] = []
  const matchedSnap: SnapshotShipmentMeta[] = []

  const allocations: F6AllocationViewRecord[] = plan.assignments.map((a) => {
    const shipmentKey = identityKey(a.shipmentId)
    const snap = snapshotShipments.get(shipmentKey) ?? null
    const f2Shp =
      !snapshotShipments.has(shipmentKey) && dataOrigin === 'mock_ui_shape_only'
        ? (f2Map.get(a.shipmentId) ?? null)
        : null

    let matchSource: F6ShipmentMatchSource = 'unmatched_null'
    if (snap) {
      matchSource =
        dataOrigin === 'research_base_control'
          ? 'research_f5_input'
          : 'plan_input_snapshot'
      matchedSnap.push(snap)
    } else if (f2Shp) {
      matchSource = 'f2_shipments_lookup'
      matchedF2.push(f2Shp)
    }

    const tripMeta = a.mode === 'barge' && a.bargeTripId
      ? snapshotTrips.get(identityKey(a.bargeTripId)) ?? null
      : null

    return {
      allocationId: a.id,
      planId: plan.id,
      shipmentId: a.shipmentId,
      shipmentReferenceCode: snap
        ? (snap.referenceCode ?? snap.id)
        : (f2Shp?.referenceCode ?? null),
      mode: a.mode,
      containers20ft: snap ? snap.containers20ft : (f2Shp ? f2Shp.containers20ft : null),
      containers40ft: snap ? snap.containers40ft : (f2Shp ? f2Shp.containers40ft : null),
      containerCount: snap ? snap.containerCount : (f2Shp ? f2Shp.containerCount : null),
      teuTotal: snap ? snap.teuTotal : (f2Shp ? f2Shp.teuTotal : null),
      originNode: snap ? snap.originNode : (f2Shp ? f2Shp.originNode : null),
      intermediateNode: a.mode === 'barge' ? snap?.intermediateNode ?? tripMeta?.originNode ?? null : null,
      destinationNode: snap
        ? snap.destinationNode
        : (f2Shp ? f2Shp.destinationNode : null),
      routeId: null,
      routeSummary: null,
      readyAt: snap ? snap.readyAt : (f2Shp ? f2Shp.readyAt : null),
      cutoffAt: snap ? snap.cutoffAt : (f2Shp ? f2Shp.cutoffAt : null),
      costVnd: a.costVnd,
      co2eKg: a.co2eKg,
      missProbability: a.missProbability,
      bargeTripId: a.bargeTripId,
      bargeTripSummary: a.bargeTripId
        ? {
            id: a.bargeTripId,
            code: tripMeta?.code ?? null,
            departureAt: tripMeta?.departureAt ?? null,
            arrivalAt: tripMeta?.arrivalAt ?? null,
            capacityTeu: tripMeta?.capacityTeu ?? null,
            originNode: tripMeta?.originNode ?? null,
            destinationNode: tripMeta?.destinationNode ?? null,
          }
        : null,
      shipmentMatchSource: matchSource,
    }
  })

  const scenarioId = readStr(inputSnapshot, 'scenarioId', 'scenario_id')
    ?? (f5Input ? readStr(f5Input, 'scenario_id') : null)

  return {
    planId: plan.id,
    scenarioId,
    planStatus: plan.status,
    solverStatus: solverOutcome.solverStatus,
    terminationReason: solverOutcome.terminationReason,
    diagnosticSummary: solverOutcome.diagnosticSummary,
    objectiveMode: plan.objectiveMode,
    riskBeta: plan.riskBeta,
    emissionLimitKg: plan.emissionLimitKg,
    windowStart: plan.windowStart,
    windowEnd: plan.windowEnd,
    solverVersion: plan.solverVersion,
    totalCostVnd: plan.totalCostVnd,
    totalCo2eKg: plan.totalCo2eKg,
    dataOrigin,
    domainDataStatus: resolveDomainDataStatus(
      outputSnapshot, inputSnapshot, f5Input, matchedF2, matchedSnap,
    ),
    researchSummary: null,
    validatorViolationsCount: savedValidatorCount(plan, inputSnapshot, outputSnapshot, dataOrigin),
    comparisonScope: dataOrigin === 'mock_ui_shape_only' ? inputSnapshot.comparisonScope : null,
    allocations,
  }
}

function savedValidatorCount(
  plan: PlanDetailRecord,
  input: Record<string, unknown>,
  output: Record<string, unknown> | null,
  origin: F6PlanDataOrigin,
): number | null {
  if (origin !== 'real_read_api' || !output || typeof input.inputHash !== 'string' ||
    output.input_sha256 !== input.inputHash || output.scenario_id !== input.scenarioId) return null
  try {
    const view = transportPlanView({ ...plan, inputSnapshot: input, outputSnapshot: output })
    if (view.validation === null || !view.violations.every(v => typeof v === 'string') ||
      view.cost !== plan.totalCostVnd || view.co2 !== plan.totalCo2eKg) return null
    return view.violations.length
  } catch {
    return null
  }
}
