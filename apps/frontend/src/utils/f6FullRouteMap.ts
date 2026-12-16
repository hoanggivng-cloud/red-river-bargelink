import roadGeometriesRaw from '../data/roadRouteGeometries.v1.json'
import type { F6AllocationViewRecord, F6PlanResultBundle } from '../types/planning'
import type { F6MapModel, F6MapNode, ResolvedAllocationEndpoints } from './resultsViewHelpers'

type RoadGeometryEntry = {
  routeId: string
  fromCode: string
  toCode: string
  distanceKm: number
  rawPointCount: number
  pointCount: number
  positions: [number, number][]
}

type RoadGeometryFile = {
  version: string
  source: string
  routes: Record<string, RoadGeometryEntry>
}

const ROAD_GEOMETRIES = (roadGeometriesRaw as unknown as RoadGeometryFile).routes

export type F6RouteSegmentKind =
  | 'road_direct'
  | 'road_feeder'
  | 'icd_transfer'
  | 'barge_waterway'
  | 'port_transfer'

export type F6RouteGeometryKind = 'osm_verified' | 'schematic'

export type F6AggregatedRouteSegment = {
  id: string
  mode: 'road' | 'barge'
  segmentKind: F6RouteSegmentKind
  fromCode: string
  fromName: string
  toCode: string
  toName: string
  geometryKind: F6RouteGeometryKind
  geometryLabel: string
  distanceKm: number | null
  positions: [number, number][]
  tripId: string | null
  tripLabel: string | null
  tripIds: string[]
  tripLabels: string[]
  shipmentIds: string[]
  allocationIds: string[]
  allocations: F6AllocationViewRecord[]
  lotCount: number
  containerCount: number | null
  teuTotal: number | null
  /** Sum of plan-level allocation costs for shipments using this segment; never split across legs without a rule. */
  allocationsTotalCostVnd: bigint | null
  allocationsTotalCo2eKg: number | null
}

export type F6FullRouteNetwork = {
  segments: F6AggregatedRouteSegment[]
  osmRouteCount: number
  schematicSegmentCount: number
  missingGeometryNotes: string[]
  totalLots: number
  totalContainers: number
  totalTeu: number
  roadLots: number
  roadContainers: number
  roadTeu: number
  multimodalLots: number
  multimodalContainers: number
  multimodalTeu: number
  bargeTripCount: number
}

export function formatNodeDisplayName(code: string, name: string): string {
  const upper = code.trim().toUpperCase()
  if (upper.startsWith('ICD001')) return 'ICD Quế Võ'
  if (upper.startsWith('PORT001')) return 'TC-HICT'
  const cleaned = name.trim()
  if (cleaned) return cleaned
  return code
}

export function formatSegmentTitle(
  segment: Pick<F6AggregatedRouteSegment, 'segmentKind' | 'fromCode' | 'fromName' | 'toCode' | 'toName'>,
): string {
  const from = formatNodeDisplayName(segment.fromCode, segment.fromName)
  const to = formatNodeDisplayName(segment.toCode, segment.toName)
  switch (segment.segmentKind) {
    case 'road_direct':
      return `Xe tải trực tiếp: ${from} → ${to}`
    case 'road_feeder':
      return `Xe tải trung chuyển: ${from} → ${to}`
    case 'barge_waterway':
      return `Sà lan: ${from} → ${to}`
    case 'icd_transfer':
      return 'Trung chuyển nội bộ ICD: Cổng ICD Quế Võ → Bến sà lan ICD'
    case 'port_transfer':
      return 'Trung chuyển nội bộ cảng: Bến sà lan TC-HICT → Cổng TC-HICT'
  }
}

export type F6MapFilterState =
  | { kind: 'all' }
  | { kind: 'truck' }
  | { kind: 'barge' }
  | { kind: 'trip'; tripId: string }

function findRoadGeometry(fromCode: string, toCode: string): RoadGeometryEntry | null {
  const directKey = `ROAD_${fromCode}_${toCode}`
  if (ROAD_GEOMETRIES[directKey]) return ROAD_GEOMETRIES[directKey]
  for (const entry of Object.values(ROAD_GEOMETRIES)) {
    if (entry.fromCode === fromCode && entry.toCode === toCode) return entry
  }
  return null
}

function sumBigInt(values: Array<string | null>): bigint | null {
  let acc = 0n
  let hasAny = false
  for (const v of values) {
    if (v === null || !/^-?\d+$/.test(v.trim())) continue
    acc += BigInt(v.trim())
    hasAny = true
  }
  return hasAny ? acc : null
}

function sumNullableNumber(values: Array<number | string | null>): number | null {
  let acc = 0
  let hasAny = false
  for (const v of values) {
    if (v === null) continue
    const num = typeof v === 'number' ? v : Number(v)
    if (!Number.isFinite(num)) continue
    acc += num
    hasAny = true
  }
  return hasAny ? acc : null
}

export function buildF6FullRouteNetwork(
  bundle: F6PlanResultBundle,
  mapModel: F6MapModel,
): F6FullRouteNetwork {
  const nodeByCode = new Map<string, F6MapNode>()
  for (const node of mapModel.nodes) {
    nodeByCode.set(node.code, node)
  }

  const tripCodeById = new Map<string, string>()
  for (const row of bundle.allocations) {
    if (row.bargeTripId && row.bargeTripSummary?.code) {
      tripCodeById.set(row.bargeTripId, row.bargeTripSummary.code)
    }
  }

  const segmentBuckets = new Map<
    string,
    {
      id: string
      mode: 'road' | 'barge'
      segmentKind: F6RouteSegmentKind
      fromNode: F6MapNode
      toNode: F6MapNode
      tripIds: string[]
      tripLabels: string[]
      allocations: F6AllocationViewRecord[]
    }
  >()

  const addToBucket = (
    key: string,
    mode: 'road' | 'barge',
    segmentKind: F6RouteSegmentKind,
    fromNode: F6MapNode | null | undefined,
    toNode: F6MapNode | null | undefined,
    tripId: string | null,
    allocation: F6AllocationViewRecord,
  ) => {
    if (!fromNode || !toNode || fromNode.code === toNode.code) return
    const tripLabel = tripId ? (tripCodeById.get(tripId) ?? allocation.bargeTripSummary?.code ?? tripId) : null
    const existing = segmentBuckets.get(key)
    if (existing) {
      if (!existing.allocations.some((a) => a.allocationId === allocation.allocationId)) {
        existing.allocations.push(allocation)
      }
      if (tripId && !existing.tripIds.includes(tripId)) {
        existing.tripIds.push(tripId)
      }
      if (tripLabel && !existing.tripLabels.includes(tripLabel)) {
        existing.tripLabels.push(tripLabel)
      }
      return
    }
    segmentBuckets.set(key, {
      id: key,
      mode,
      segmentKind,
      fromNode,
      toNode,
      tripIds: tripId ? [tripId] : [],
      tripLabels: tripLabel ? [tripLabel] : [],
      allocations: [allocation],
    })
  }

  let roadLots = 0
  let roadContainers = 0
  let roadTeu = 0
  let multimodalLots = 0
  let multimodalContainers = 0
  let multimodalTeu = 0
  const usedTripIds = new Set<string>()

  for (const row of bundle.allocations) {
    const ep: ResolvedAllocationEndpoints | undefined = mapModel.endpointsByAllocationId.get(row.allocationId)
    if (!ep) continue

    const rowContainers = typeof row.containerCount === 'number' && Number.isFinite(row.containerCount) ? row.containerCount : 0
    const rowTeu = typeof row.teuTotal === 'number' && Number.isFinite(row.teuTotal) ? row.teuTotal : 0
    const origin = ep.originCode ? nodeByCode.get(ep.originCode) : null
    if (row.mode === 'truck') {
      roadLots += 1
      roadContainers += rowContainers
      roadTeu += rowTeu
      const dest = ep.truckDestCode ? nodeByCode.get(ep.truckDestCode) : null
      addToBucket(
        `road_direct:${ep.originCode}->${ep.truckDestCode}`,
        'road',
        'road_direct',
        origin,
        dest,
        null,
        row,
      )
    } else {
      multimodalLots += 1
      multimodalContainers += rowContainers
      multimodalTeu += rowTeu
      if (row.bargeTripId) usedTripIds.add(row.bargeTripId)
      const icdGate = ep.icdGateCode ? nodeByCode.get(ep.icdGateCode) : null
      const icdBerth = ep.icdBerthCode ? nodeByCode.get(ep.icdBerthCode) : null
      const bargeDest = ep.bargeDestCode ? nodeByCode.get(ep.bargeDestCode) : null
      const portGate = nodeByCode.get('PORT001_GATE') ?? null

      // Leg 1: KCN -> ICD001_GATE (road feeder)
      addToBucket(
        `road_feeder:${ep.originCode}->${ep.icdGateCode}`,
        'road',
        'road_feeder',
        origin,
        icdGate,
        null,
        row,
      )
      // Leg 2: ICD001_GATE -> ICD001_BERTH (internal transfer)
      addToBucket(
        `icd_transfer:${ep.icdGateCode}->${ep.icdBerthCode}`,
        'barge',
        'icd_transfer',
        icdGate,
        icdBerth,
        null,
        row,
      )
      // Leg 3: ICD001_BERTH -> PORT001_BERTH (single shared waterway corridor across barge trips)
      if (row.bargeTripId) {
        addToBucket(
          `barge_waterway:${ep.icdBerthCode}->${ep.bargeDestCode}`,
          'barge',
          'barge_waterway',
          icdBerth,
          bargeDest,
          row.bargeTripId,
          row,
        )
      }
      // Leg 4: PORT001_BERTH -> PORT001_GATE (terminal handover)
      addToBucket(
        `port_transfer:${ep.bargeDestCode}->PORT001_GATE`,
        'barge',
        'port_transfer',
        bargeDest,
        portGate,
        null,
        row,
      )
    }
  }

  const segments: F6AggregatedRouteSegment[] = []
  let osmRouteCount = 0
  let schematicSegmentCount = 0
  const missingSet = new Set<string>()

  for (const bucket of segmentBuckets.values()) {
    const isRoad = bucket.segmentKind === 'road_direct' || bucket.segmentKind === 'road_feeder'
    const osmGeom = isRoad ? findRoadGeometry(bucket.fromNode.code, bucket.toNode.code) : null

    let geometryKind: F6RouteGeometryKind = 'schematic'
    let geometryLabel =
      bucket.segmentKind === 'barge_waterway'
        ? 'Tuyến sà lan minh họa – chưa xác minh hình học đường thủy'
        : 'Tuyến minh họa – chưa có hình học thực tế'
    let distanceKm: number | null = null
    let positions: [number, number][] = [
      [bucket.fromNode.latitude, bucket.fromNode.longitude],
      [bucket.toNode.latitude, bucket.toNode.longitude],
    ]

    if (osmGeom && osmGeom.positions.length >= 2) {
      geometryKind = 'osm_verified'
      geometryLabel = 'Hình học đường bộ OSM – chưa xác minh thực địa'
      distanceKm = osmGeom.distanceKm
      positions = osmGeom.positions
      osmRouteCount += 1
    } else {
      schematicSegmentCount += 1
      if (bucket.segmentKind === 'barge_waterway') {
        missingSet.add('Chưa có dữ liệu hình học tuyến đường thủy (GeoJSON/Polyline sông) cho chặng ICD001_BERTH → PORT001_BERTH.')
      } else if (bucket.segmentKind === 'icd_transfer' || bucket.segmentKind === 'port_transfer') {
        missingSet.add('Chưa có hình học đường nối nội bộ giữa cổng (GATE) và bến sà lan (BERTH) tại ICD Quế Võ / TC-HICT.')
      } else {
        missingSet.add(`Chưa có hình học OSM cho tuyến đường bộ ${bucket.fromNode.code} → ${bucket.toNode.code}.`)
      }
    }

    const containerCount = sumNullableNumber(bucket.allocations.map((a) => a.containerCount))
    const teuTotal = sumNullableNumber(bucket.allocations.map((a) => a.teuTotal))
    const allocationsTotalCostVnd = sumBigInt(bucket.allocations.map((a) => a.costVnd))
    const allocationsTotalCo2eKg = sumNullableNumber(bucket.allocations.map((a) => a.co2eKg))

    segments.push({
      id: bucket.id,
      mode: bucket.mode,
      segmentKind: bucket.segmentKind,
      fromCode: bucket.fromNode.code,
      fromName: bucket.fromNode.name,
      toCode: bucket.toNode.code,
      toName: bucket.toNode.name,
      geometryKind,
      geometryLabel,
      distanceKm,
      positions,
      tripId: bucket.tripIds[0] ?? null,
      tripLabel: bucket.tripLabels.length > 0 ? bucket.tripLabels.join(', ') : null,
      tripIds: bucket.tripIds,
      tripLabels: bucket.tripLabels,
      shipmentIds: bucket.allocations.map((a) => a.shipmentId),
      allocationIds: bucket.allocations.map((a) => a.allocationId),
      allocations: bucket.allocations,
      lotCount: bucket.allocations.length,
      containerCount,
      teuTotal,
      allocationsTotalCostVnd,
      allocationsTotalCo2eKg,
    })
  }

  return {
    segments,
    osmRouteCount,
    schematicSegmentCount,
    missingGeometryNotes: Array.from(missingSet),
    totalLots: bundle.allocations.length,
    totalContainers: roadContainers + multimodalContainers,
    totalTeu: roadTeu + multimodalTeu,
    roadLots,
    roadContainers,
    roadTeu,
    multimodalLots,
    multimodalContainers,
    multimodalTeu,
    bargeTripCount: usedTripIds.size,
  }
}

export function isSegmentHighlighted(
  segment: F6AggregatedRouteSegment,
  filter: F6MapFilterState,
  selectedShipmentId: string | null,
  selectedSegmentId: string | null,
): boolean {
  if (selectedSegmentId) {
    return segment.id === selectedSegmentId
  }
  if (selectedShipmentId) {
    return segment.shipmentIds.includes(selectedShipmentId)
  }
  if (filter.kind === 'truck') {
    return segment.segmentKind === 'road_direct'
  }
  if (filter.kind === 'barge') {
    return segment.segmentKind !== 'road_direct'
  }
  if (filter.kind === 'trip') {
    return segment.allocations.some((a) => a.bargeTripId === filter.tripId)
  }
  return true
}
