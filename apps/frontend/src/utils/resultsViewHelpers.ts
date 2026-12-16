import { TV2_RESEARCH_NODES, type F6MapNodeRole } from '../data/researchNodes'
import { NODE_TYPE_LABELS, type DataLabel, type LocationRecord } from '../types/catalog'
import type {
  F6AllocationViewRecord,
  F6NodeReference,
  F6PlanResultBundle,
} from '../types/planning'

export type F6ComputedKpis = {
  shipmentCount: number
  roadCount: number
  bargeCount: number
  bargeSharePercent: number | null
  containers20ft: number | null
  containers40ft: number | null
  containerCount: number | null
  teuTotal: number | null
  hasPartialContainerMetadata: boolean
  totalCostVnd: string | null
  totalCo2eKg: string | null
}

export type F6TripCapacitySummary = {
  planId: string
  dataOrigin: F6PlanResultBundle['dataOrigin']
  tripId: string
  code: string
  icdName: string | null
  terminalName: string | null
  departureAt: string | null
  arrivalAt: string | null
  capacityTeu: number | null
  usedTeu: number | null
  utilizationPercent: number | null
  shipmentCount: number
  containers20ft: number | null
  containers40ft: number | null
  shipmentIds: string[]
  scheduleSource: 'f5_input_trips' | 'plan_snapshot' | 'missing_null'
}

export type F6MapNode = {
  id: string
  code: string
  name: string
  role: F6MapNodeRole
  latitude: number
  longitude: number
  dataLabel: DataLabel
  sourceName: string
  verificationStatus: string
  logisticsReady: boolean
  coordinateRole: string | null
  linkedShipmentIds: string[]
  /** Present only for F1 catalogue markers shown without a plan (Backend Mode). */
  catalog?: F6MapNodeCatalogDetails
}

export type F6MapNodeCatalogDetails = {
  nodeTypeLabel: string
  verificationLabel: string
  approvalLabel: string
  operationallyVerified: boolean
  warning: string | null
}

export type F6SchematicLeg = {
  id: string
  allocationId: string
  shipmentId: string
  shipmentLabel: string
  legOrder: 1 | 2
  mode: 'road' | 'barge'
  fromCode: string
  fromName: string
  toCode: string
  toName: string
  tripId: string | null
  positions: [[number, number], [number, number]]
}

export type F6MapModel = {
  nodes: F6MapNode[]
  schematicLegs: F6SchematicLeg[]
  endpointsByAllocationId: Map<string, ResolvedAllocationEndpoints>
  geometryAvailable: false
  geometryNotice: string
}

export type F6GanttScheduledBar = {
  trip: F6TripCapacitySummary
  startMs: number
  endMs: number
  leftPercent: number
  widthPercent: number
}

export type F6GanttShipmentWindow = {
  shipmentId: string
  label: string
  mode: 'truck' | 'barge'
  tripId: string | null
  readyAt: string
  cutoffAt: string
  leftPercent: number | null
  widthPercent: number | null
}

export type F6GanttModel = {
  hasScheduledTrips: boolean
  axisStartIso: string | null
  axisEndIso: string | null
  scheduledBars: F6GanttScheduledBar[]
  unscheduledTrips: F6TripCapacitySummary[]
  shipmentWindows: F6GanttShipmentWindow[]
}

export type F6AllocationFilters = {
  search: string
  originCode: string
  mode: 'all' | 'truck' | 'barge'
  tripId: string
}

export const MAP_NODE_ROLE_META: Record<
  F6MapNodeRole,
  { label: string; shortTag: string; color: string; bg: string }
> = {
  kcn: {
    label: 'KCN Bắc Ninh',
    shortTag: 'KCN',
    color: '#1e3a8a',
    bg: '#dbeafe',
  },
  icd_gate: {
    label: 'Cổng ICD Quế Võ',
    shortTag: 'ICD-G',
    color: '#b45309',
    bg: '#fef3c7',
  },
  icd_berth: {
    label: 'Bến thủy ICD Quế Võ',
    shortTag: 'ICD-B',
    color: '#0f766e',
    bg: '#ccfbf1',
  },
  port_gate: {
    label: 'Cổng cảng TC-HICT',
    shortTag: 'P-G',
    color: '#6d28d9',
    bg: '#ede9fe',
  },
  port_berth: {
    label: 'Bến sà lan TC-HICT',
    shortTag: 'P-B',
    color: '#0369a1',
    bg: '#e0f2fe',
  },
  other: {
    label: 'Điểm vận tải khác',
    shortTag: 'NODE',
    color: '#475569',
    bg: '#f1f5f9',
  },
}

function sumKnown(values: Array<number | null>): number | null {
  if (values.length === 0) return null
  let total = 0
  for (const value of values) {
    if (value === null || !Number.isSafeInteger(value) || value < 0) return null
    total += value
  }
  return Number.isSafeInteger(total) ? total : null
}

export function computeF6PlanKpis(bundle: F6PlanResultBundle): F6ComputedKpis {
  const rows = bundle.allocations
  const shipmentCount = rows.length
  const roadCount = rows.filter((row) => row.mode === 'truck').length
  const bargeCount = shipmentCount - roadCount
  const containers20ft = sumKnown(rows.map((row) => row.containers20ft))
  const containers40ft = sumKnown(rows.map((row) => row.containers40ft))
  const containerCount = sumKnown(rows.map((row) => row.containerCount))
  const teuTotal = sumKnown(rows.map((row) => row.teuTotal))

  return {
    shipmentCount,
    roadCount,
    bargeCount,
    bargeSharePercent: shipmentCount ? Math.round((bargeCount / shipmentCount) * 100) : null,
    containers20ft,
    containers40ft,
    containerCount,
    teuTotal,
    hasPartialContainerMetadata: shipmentCount > 0 &&
      [containers20ft, containers40ft, containerCount, teuTotal].includes(null),
    totalCostVnd: bundle.totalCostVnd,
    totalCo2eKg: bundle.totalCo2eKg,
  }
}

export function buildF6TripCapacitySummaries(
  bundle: F6PlanResultBundle,
): F6TripCapacitySummary[] {
  const byTrip = new Map<string, F6AllocationViewRecord[]>()
  const researchTrips = bundle.dataOrigin === 'research_base_control'
    ? bundle.researchSummary?.tripUsages ?? []
    : []
  const researchById = new Map(researchTrips.map((trip) => [trip.tripId, trip]))
  for (const trip of researchTrips) byTrip.set(trip.tripId, [])
  for (const row of bundle.allocations) {
    if (row.mode !== 'barge' || !row.bargeTripId) continue
    const group = byTrip.get(row.bargeTripId) ?? []
    group.push(row)
    byTrip.set(row.bargeTripId, group)
  }

  return Array.from(byTrip, ([tripId, rows]) => {
    const research = researchById.get(tripId)
    const first = rows[0]
    const metadata = first?.bargeTripSummary
    const departureAt = research?.departureAt ?? metadata?.departureAt ?? null
    const arrivalAt = research?.arrivalAt ?? metadata?.arrivalAt ?? null
    const capacityTeu = research?.capacityTeu ?? metadata?.capacityTeu ?? null
    const usedTeu = rows.length === 0 && research?.shipmentCount === 0
      ? research.usedTeu
      : sumKnown(rows.map((row) => row.teuTotal))

    return {
      planId: bundle.planId,
      dataOrigin: bundle.dataOrigin,
      tripId,
      code: research?.tripId ?? metadata?.code ?? tripId,
      icdName: research?.icd ?? metadata?.originNode?.code ?? first?.intermediateNode?.code ?? null,
      terminalName: research?.terminal ?? metadata?.destinationNode?.code ?? first?.destinationNode?.code ?? null,
      departureAt,
      arrivalAt,
      capacityTeu,
      usedTeu,
      utilizationPercent: usedTeu !== null && capacityTeu !== null && capacityTeu > 0
        ? Number(((usedTeu / capacityTeu) * 100).toFixed(1))
        : null,
      shipmentCount: rows.length,
      containers20ft: sumKnown(rows.map((row) => row.containers20ft)),
      containers40ft: sumKnown(rows.map((row) => row.containers40ft)),
      shipmentIds: rows.map((row) => row.shipmentId),
      scheduleSource: research
        ? 'f5_input_trips'
        : departureAt && arrivalAt ? 'plan_snapshot' : 'missing_null',
    }
  })
}

function classifyLocationRecordRole(loc: LocationRecord): F6MapNodeRole {
  if (loc.nodeType === 'industrial_cluster') return 'kcn'
  const code = loc.code.toUpperCase()
  if (loc.nodeType === 'icd') {
    if (code.endsWith('_GATE')) return 'icd_gate'
    if (code.endsWith('_BERTH')) return 'icd_berth'
  }
  if (loc.nodeType === 'seaport') {
    if (code.endsWith('_GATE')) return 'port_gate'
    if (code.endsWith('_BERTH')) return 'port_berth'
  }
  // F1 stores TV2 barge berths as inland ports; the facility comes from the stable node code.
  if (loc.nodeType === 'inland_port') {
    if (/^ICD\d+_BERTH$/.test(code)) return 'icd_berth'
    if (/^PORT\d+_BERTH$/.test(code)) return 'port_berth'
  }
  return 'other'
}

export type ResolvedAllocationEndpoints = {
  originCode: string | null
  truckDestCode: string | null
  icdGateCode: string | null
  icdBerthCode: string | null
  bargeDestCode: string | null
}

function createEndpointResolver(nodes: F6MapNode[]) {
  const byId = new Map(nodes.map((node) => [node.id.toLowerCase(), node]))
  const byCode = new Map(nodes.map((node) => [node.code, node]))
  return (
    reference: F6NodeReference | null,
    role?: F6MapNodeRole,
  ): F6MapNode | null => {
    if (!reference) return null
    const byReferenceId = byId.get(reference.id.toLowerCase())
    if (byReferenceId) {
      const sameIdentity = reference.code === reference.id || reference.code === byReferenceId.code
      return sameIdentity && (!role || byReferenceId.role === role) ? byReferenceId : null
    }
    if (reference.id !== reference.code) return null

    const direct = byCode.get(reference.code)
    if (direct && (!role || direct.role === role)) return direct
    if (!role || /_(GATE|BERTH)$/i.test(reference.code)) return null

    // F5 facility codes can name a facility as a whole. A role-specific child
    // must exist explicitly in the same catalogue.
    const suffix = role.endsWith('_gate') ? '_GATE' : '_BERTH'
    const child = byCode.get(`${reference.code}${suffix}`)
    return child?.role === role ? child : null
  }
}

export function buildF6MapModel(
  bundle: F6PlanResultBundle,
  sourceLocations: LocationRecord[],
): F6MapModel {
  const nodes: F6MapNode[] = bundle.dataOrigin === 'research_base_control'
    ? TV2_RESEARCH_NODES.map((node) => ({
        ...node,
        id: node.code,
        verificationStatus: `${node.verificationStatus} (Chưa xác minh thực địa)`,
        linkedShipmentIds: [],
      }))
    : sourceLocations
        .filter((node) =>
          Number.isFinite(node.latitude) && Math.abs(node.latitude) <= 90 &&
          Number.isFinite(node.longitude) && Math.abs(node.longitude) <= 180,
        )
        .map((node) => ({
          id: node.id,
          code: node.code,
          name: node.name,
          role: classifyLocationRecordRole(node),
          latitude: node.latitude,
          longitude: node.longitude,
          dataLabel: node.dataLabel,
          sourceName: node.sourceName,
          verificationStatus: node.dataLabel === 'real'
            ? 'Theo danh mục Backend hiện hành'
            : 'PENDING / Chưa xác minh vận hành thực địa',
          logisticsReady: false,
          coordinateRole: null,
          linkedShipmentIds: [],
        }))

  const resolve = createEndpointResolver(nodes)
  const schematicLegs: F6SchematicLeg[] = []
  const endpointsByAllocationId = new Map<string, ResolvedAllocationEndpoints>()

  for (const row of bundle.allocations) {
    const origin = resolve(row.originNode)
    const direct = row.mode === 'truck'
    const truckDestination = direct ? resolve(row.destinationNode, 'port_gate') : null
    const icdGate = direct ? null : resolve(row.intermediateNode, 'icd_gate')
    const icdBerth = direct ? null : resolve(
      row.bargeTripSummary?.originNode ?? row.intermediateNode, 'icd_berth',
    )
    const bargeDestination = direct ? null : resolve(
      row.bargeTripSummary?.destinationNode ?? row.destinationNode, 'port_berth',
    )

    endpointsByAllocationId.set(row.allocationId, {
      originCode: origin?.code ?? null,
      truckDestCode: truckDestination?.code ?? null,
      icdGateCode: icdGate?.code ?? null,
      icdBerthCode: icdBerth?.code ?? null,
      bargeDestCode: bargeDestination?.code ?? null,
    })
    for (const node of [origin, truckDestination, icdGate, icdBerth, bargeDestination]) {
      if (node && !node.linkedShipmentIds.includes(row.shipmentId)) {
        node.linkedShipmentIds.push(row.shipmentId)
      }
    }

    const addLeg = (
      from: F6MapNode | null,
      to: F6MapNode | null,
      mode: F6SchematicLeg['mode'],
      legOrder: F6SchematicLeg['legOrder'],
    ) => {
      if (!from || !to || from.id === to.id) return
      schematicLegs.push({
        id: `${row.allocationId}:${legOrder}`,
        shipmentId: row.shipmentId,
        allocationId: row.allocationId,
        shipmentLabel: row.shipmentReferenceCode ?? row.shipmentId,
        legOrder,
        mode,
        fromCode: from.code,
        fromName: from.name,
        toCode: to.code,
        toName: to.name,
        tripId: row.bargeTripId,
        positions: [[from.latitude, from.longitude], [to.latitude, to.longitude]],
      })
    }
    addLeg(origin, direct ? truckDestination : icdGate, 'road', 1)
    if (!direct && row.bargeTripId) addLeg(icdBerth, bargeDestination, 'barge', 2)
  }

  return {
    nodes,
    schematicLegs,
    endpointsByAllocationId,
    geometryAvailable: false,
    geometryNotice: 'Chưa có hình học GeoJSON/Polyline được xác nhận. Sơ đồ minh họa — không phải tuyến thực tế.',
  }
}

/** Builds structured timeline bars strictly from barge trip ETD/ETA, keeping shipment windows separate. */
export function buildF6GanttModel(
  bundle: F6PlanResultBundle,
  tripSummaries: F6TripCapacitySummary[],
): F6GanttModel {
  const scheduledRaw: Array<{
    trip: F6TripCapacitySummary
    startMs: number
    endMs: number
  }> = []
  const unscheduledTrips: F6TripCapacitySummary[] = []

  const parseTripTime = (value: string | null) =>
    value && /T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? Date.parse(value) : NaN

  for (const trip of tripSummaries) {
    const startMs = parseTripTime(trip.departureAt)
    const endMs = parseTripTime(trip.arrivalAt)
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      scheduledRaw.push({ trip, startMs, endMs })
    } else {
      unscheduledTrips.push(trip)
    }
  }

  let axisMinMs = Infinity
  let axisMaxMs = -Infinity

  for (const item of scheduledRaw) {
    if (item.startMs < axisMinMs) axisMinMs = item.startMs
    if (item.endMs > axisMaxMs) axisMaxMs = item.endMs
  }

  for (const row of bundle.allocations) {
    const r = row.readyAt ? Date.parse(row.readyAt) : NaN
    const c = row.cutoffAt ? Date.parse(row.cutoffAt) : NaN
    if (Number.isFinite(r) && r < axisMinMs) axisMinMs = r
    if (Number.isFinite(c) && c > axisMaxMs) axisMaxMs = c
  }

  const wStart = Date.parse(bundle.windowStart)
  const wEnd = Date.parse(bundle.windowEnd)
  if (!Number.isFinite(axisMinMs) && Number.isFinite(wStart)) axisMinMs = wStart
  if (!Number.isFinite(axisMaxMs) && Number.isFinite(wEnd)) axisMaxMs = wEnd

  const span =
    Number.isFinite(axisMinMs) &&
    Number.isFinite(axisMaxMs) &&
    axisMaxMs > axisMinMs
      ? axisMaxMs - axisMinMs
      : 0

  const toPct = (ms: number) =>
    span > 0 ? Math.max(0, Math.min(100, ((ms - axisMinMs) / span) * 100)) : 0

  const scheduledBars: F6GanttScheduledBar[] = scheduledRaw.map((item) => {
    const leftPercent = toPct(item.startMs)
    const rightPercent = toPct(item.endMs)
    return {
      trip: item.trip,
      startMs: item.startMs,
      endMs: item.endMs,
      leftPercent,
      widthPercent: Math.max(2, rightPercent - leftPercent),
    }
  })

  const shipmentWindows: F6GanttShipmentWindow[] = bundle.allocations
    .filter((row) => row.readyAt && row.cutoffAt)
    .map((row) => {
      const r = Date.parse(row.readyAt!)
      const c = Date.parse(row.cutoffAt!)
      const valid = span > 0 && Number.isFinite(r) && Number.isFinite(c) && c > r
      const left = valid ? toPct(r) : null
      const width =
        valid && left !== null ? Math.max(2, toPct(c) - left) : null
      return {
        shipmentId: row.shipmentId,
        label: row.shipmentReferenceCode ?? row.shipmentId,
        mode: row.mode,
        tripId: row.bargeTripId,
        readyAt: row.readyAt!,
        cutoffAt: row.cutoffAt!,
        leftPercent: left,
        widthPercent: width,
      }
    })

  return {
    hasScheduledTrips: scheduledBars.length > 0,
    axisStartIso: Number.isFinite(axisMinMs)
      ? new Date(axisMinMs).toISOString()
      : null,
    axisEndIso: Number.isFinite(axisMaxMs)
      ? new Date(axisMaxMs).toISOString()
      : null,
    scheduledBars,
    unscheduledTrips,
    shipmentWindows,
  }
}

export function filterF6Allocations(
  allocations: F6AllocationViewRecord[],
  filters: F6AllocationFilters,
): F6AllocationViewRecord[] {
  const q = filters.search.trim().toLowerCase()
  return allocations.filter((row) => {
    if (filters.mode !== 'all' && row.mode !== filters.mode) return false
    if (filters.originCode !== 'all') {
      const code = row.originNode?.code ?? ''
      if (code !== filters.originCode) return false
    }
    if (filters.tripId !== 'all') {
      if (filters.tripId === 'none') {
        if (row.bargeTripId !== null) return false
      } else if (row.bargeTripId !== filters.tripId) {
        return false
      }
    }
    if (q) {
      const text = [
        row.shipmentId,
        row.shipmentReferenceCode ?? '',
        row.originNode?.code ?? '',
        row.originNode?.name ?? '',
        row.bargeTripId ?? '',
      ]
        .join(' ')
        .toLowerCase()
      if (!text.includes(q)) return false
    }
    return true
  })
}

export type FocusMapSelectionResult = {
  isFocusActive: boolean
  visibleLegs: F6SchematicLeg[]
  visibleNodes: F6MapNode[]
  journeyNodeCodes: Set<string>
}

/**
 * Pure TV6-07A rule enforcer:
 * - Never renders any polyline/arrow when `selectedAllocation` is null or `showSchematicLayer` is false.
 * - When Focus Mode is active (`showSchematicLayer && selectedAllocation`), keeps ONLY the selected shipment's legs
 *   and hides all unrelated markers completely.
 */
export function selectFocusMapElements(
  mapModel: F6MapModel,
  selectedAllocation: F6AllocationViewRecord | null,
  showSchematicLayer: boolean,
): FocusMapSelectionResult {
  if (!selectedAllocation) {
    return {
      isFocusActive: false,
      visibleLegs: [],
      visibleNodes: mapModel.nodes,
      journeyNodeCodes: new Set<string>(),
    }
  }

  const endpoints = mapModel.endpointsByAllocationId.get(selectedAllocation.allocationId)
  const journeyNodeCodes = new Set(
    Object.values(endpoints ?? {}).filter((code): code is string => code !== null),
  )

  if (!showSchematicLayer || journeyNodeCodes.size === 0) {
    return {
      isFocusActive: false,
      visibleLegs: [],
      visibleNodes: mapModel.nodes,
      journeyNodeCodes,
    }
  }

  const visibleLegs = mapModel.schematicLegs.filter(
    (leg) => leg.allocationId === selectedAllocation.allocationId,
  )
  const visibleNodes = mapModel.nodes.filter((n) => journeyNodeCodes.has(n.code))

  return {
    isFocusActive: true,
    visibleLegs,
    visibleNodes,
    journeyNodeCodes,
  }
}

export type F6ViewportState = {
  initialized: boolean
  selectionKey: string | null
  fittedSelection: boolean
}

export function decideF6ViewportFit(
  previous: F6ViewportState,
  selectionKey: string | null,
  hasNodes: boolean,
  hasJourneyNodes: boolean,
): { fit: 'corridor' | 'journey' | null; state: F6ViewportState } {
  const alreadyFittedSelection = previous.selectionKey === selectionKey &&
    previous.fittedSelection
  const fitJourney = selectionKey !== null && hasJourneyNodes && !alreadyFittedSelection
  const fit = fitJourney ? 'journey' : hasNodes && !previous.initialized ? 'corridor' : null
  return {
    fit,
    state: {
      initialized: previous.initialized || fit !== null,
      selectionKey,
      fittedSelection: fitJourney || alreadyFittedSelection,
    },
  }
}

export type F1CatalogExcludedLocation = {
  code: string
  name: string
  reason: string
}

export type F1CatalogMapResult = {
  model: F6MapModel
  excluded: F1CatalogExcludedLocation[]
  unverifiedCount: number
}

function hasValidWgs84(loc: LocationRecord): boolean {
  return Number.isFinite(loc.latitude) && Math.abs(loc.latitude) <= 90 &&
    Number.isFinite(loc.longitude) && Math.abs(loc.longitude) <= 180
}

/**
 * Builds markers for the F1 location catalogue returned by NestJS, without any plan or route.
 * Status comes from the record and its TV2 provenance only; nothing is promoted or inferred.
 * Synthetic records without provenance are test fixtures whose coordinates are placeholders,
 * so they are listed as not drawn instead of being shown as places on the corridor.
 */
export function buildF1CatalogMapModel(locations: LocationRecord[]): F1CatalogMapResult {
  const nodes: F6MapNode[] = []
  const excluded: F1CatalogExcludedLocation[] = []
  for (const loc of locations) {
    const provenance = loc.tv2Provenance ?? null
    if (!provenance && loc.dataLabel === 'synthetic') {
      excluded.push({
        code: loc.code,
        name: loc.name,
        reason: 'Địa điểm kiểm thử synthetic; tọa độ chỉ là giá trị giữ chỗ, không phải vị trí thực.',
      })
      continue
    }
    if (!hasValidWgs84(loc)) {
      excluded.push({ code: loc.code, name: loc.name, reason: 'Thiếu hoặc sai tọa độ WGS84.' })
      continue
    }
    const operationallyVerified = provenance
      ? provenance.verificationStatus === 'VERIFIED' && provenance.fieldVerified && provenance.logisticsReady && loc.isActive
      : loc.dataLabel === 'real' && loc.isActive
    const verificationLabel = provenance
      ? `${provenance.verificationStatus === 'PENDING' ? 'Chờ xác minh (PENDING)' : provenance.verificationStatus} · ${provenance.fieldVerified ? 'đã khảo sát thực địa' : 'chưa khảo sát thực địa'}`
      : loc.dataLabel === 'real' ? 'Theo danh mục Backend' : 'Chưa xác minh'
    const approvalLabel = provenance
      ? provenance.researchApprovalStatus === 'RESEARCH_APPROVED'
        ? 'Chỉ được duyệt cho nghiên cứu'
        : provenance.researchApprovalStatus
      : 'Chưa có thông tin phê duyệt'
    const warning = operationallyVerified
      ? null
      : provenance
        ? 'Địa điểm nghiên cứu TV2, chưa xác minh; không dùng cho kế hoạch vận hành.'
        : 'Chưa xác minh vận hành; không dùng cho kế hoạch vận hành.'
    nodes.push({
      id: loc.id,
      code: loc.code,
      name: loc.name,
      role: classifyLocationRecordRole(loc),
      latitude: loc.latitude,
      longitude: loc.longitude,
      dataLabel: loc.dataLabel,
      sourceName: loc.sourceName,
      verificationStatus: verificationLabel,
      logisticsReady: provenance?.logisticsReady === true,
      coordinateRole: provenance?.coordinateRole ?? null,
      linkedShipmentIds: [],
      catalog: {
        nodeTypeLabel: `${NODE_TYPE_LABELS[loc.nodeType] ?? loc.nodeType}${loc.isActive ? '' : ' · không hoạt động'}`,
        verificationLabel,
        approvalLabel,
        operationallyVerified,
        warning,
      },
    })
  }
  return {
    model: {
      nodes,
      schematicLegs: [],
      endpointsByAllocationId: new Map(),
      geometryAvailable: false,
      geometryNotice: 'Backend chưa cung cấp hình học tuyến (GeoJSON/Polyline); bản đồ không vẽ tuyến.',
    },
    excluded,
    unverifiedCount: nodes.filter((node) => !node.catalog?.operationallyVerified).length,
  }
}
